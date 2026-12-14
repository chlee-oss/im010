package kr.co.im010.admin.sns;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import kr.co.im010.admin.ai.UploadService;
import kr.co.im010.admin.audit.AuditService;
import kr.co.im010.admin.auth.CurrentAdmin;
import kr.co.im010.admin.web.ApiException;
import kr.co.im010.admin.web.Texts;
import kr.co.im010.core.mapper.PlanMapper;
import kr.co.im010.core.mapper.SnsMapper;
import kr.co.im010.core.row.PlanRow;
import kr.co.im010.core.row.SnsContentRow;
import kr.co.im010.core.sns.SnsDraftBuilder;
import kr.co.im010.core.sns.SnsDraftBuilder.Excluded;
import kr.co.im010.core.sns.SnsDraftBuilder.Slide;
import kr.co.im010.core.sns.SnsDrafts;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * SNS 콘텐츠관리 (CT-03): 자동으로 만든 초안 보기 · 문구 수정 · 승인(카드 · 쇼츠 파일과 함께) · 반려 · 게시 완료 표시 · 지금 만들기.
 * 상태: PENDING 승인 대기 → APPROVED 승인 | REJECTED 반려. 1단계는 승인된 파일을 내려받아 사람이 게시한다.
 */
@Service
public class SnsAdminService {

    public static final String PROGRAM = "CT-03";
    public static final Set<String> CHANNELS = Set.of("FACEBOOK", "INSTAGRAM", "YOUTUBE");
    private static final Set<String> STATUSES = Set.of("PENDING", "APPROVED", "REJECTED");
    private static final int PAGE_SIZE = 30;
    /** 인스타그램 캡션 2,200자 · 해시태그 30개 제한 안쪽 (채널별 링크 안내 · 해시태그 줄을 붙일 여유) */
    private static final int MAX_CAPTION = 1800;
    private static final int MAX_TAGS = 20;
    private static final Pattern TAG = Pattern.compile("^[\\p{L}\\p{N}_]{1,30}$");
    private static final Pattern ASSET = Pattern.compile("^/uploads/sns/\\d{4}/\\d{2}/[0-9a-f-]{36}\\.(png|mp4)$");
    private static final JsonMapper JSON = JsonMapper.builder().build();

    public record TextRequest(String title, String subtitle, String caption, List<String> hashtags) {
    }

    public record ApproveRequest(List<String> cardUrls, String videoUrl) {
    }

    /** 카드에 넣은 가격과 지금 게시 중인 가격 대조. state: SAME 같음 · CHANGED 달라짐 · ENDED 게시 중 아님 */
    public record PlanCheck(long planId, String label, String cardPrice, String currentPrice, String state) {
    }

    public record ListItem(SnsContentRow content, int slideCount, List<String> postedChannels) {
    }

    public record Page(int total, int page, int pending, List<ListItem> items) {
    }

    public record Detail(SnsContentRow content, List<Slide> slides, List<Excluded> excluded, List<String> hashtags,
                         List<String> cardUrls, List<String> postedChannels, List<PlanCheck> checks, String prepaidChargeText) {
    }

    private final SnsMapper sns;
    private final PlanMapper planMapper;
    private final UploadService uploads;
    private final AuditService audit;

    public SnsAdminService(SnsMapper sns, PlanMapper planMapper, UploadService uploads, AuditService audit) {
        this.sns = sns;
        this.planMapper = planMapper;
        this.uploads = uploads;
        this.audit = audit;
    }

    public Page list(String kind, String status, int page) {
        String k = kind != null && SnsDrafts.KINDS.contains(kind) ? kind : null;
        String s = status != null && STATUSES.contains(status) ? status : null;
        int p = Math.max(page, 1);
        List<ListItem> items = sns.findContents(k, s, PAGE_SIZE, (p - 1) * PAGE_SIZE).stream()
                .map(r -> new ListItem(r, slides(r).size(), Texts.split(r.postedChannels()))).toList();
        return new Page(sns.countContents(k, s), p, sns.countByStatus("PENDING"), items);
    }

    public Detail detail(long id) {
        SnsContentRow r = find(id);
        List<Slide> slides = slides(r);
        return new Detail(r, slides, read(r.excludedJson(), new TypeReference<List<Excluded>>() {
        }), Texts.split(r.hashtags()), Texts.split(r.cardUrls()), Texts.split(r.postedChannels()), checks(slides),
                SnsDraftBuilder.PREPAID_CHARGE_TEXT);
    }

    /** 표지 제목 · 부제 · 캡션 · 해시태그 수정 (승인 대기일 때만). 해시태그 첫 번째는 항상 '광고' */
    public Detail updateText(long id, TextRequest req) {
        SnsContentRow r = find(id);
        requirePending(r);
        String title = Texts.trim(req.title());
        if (title == null || title.length() > 40) {
            throw ApiException.badRequest("표지 제목은 1~40자로 입력해 주세요");
        }
        String subtitle = Texts.trim(req.subtitle());
        if (subtitle != null && subtitle.length() > 40) {
            throw ApiException.badRequest("표지 부제는 40자 이하로 입력해 주세요");
        }
        String caption = Texts.trim(req.caption());
        if (caption == null || caption.length() > MAX_CAPTION) {
            throw ApiException.badRequest("캡션은 1~" + MAX_CAPTION + "자로 입력해 주세요");
        }
        List<String> tags = hashtags(req.hashtags());
        sns.updateText(id, title, subtitle, caption.replace("\r\n", "\n"), String.join("|", tags), by());
        audit.action(PROGRAM, "SNS_TEXT_UPDATE", "sns_content " + id, title);
        return detail(id);
    }

    /** 카드 이미지 · 쇼츠 영상 올리기 (승인 대기일 때만, 승인 직전에 화면이 만든 파일) */
    public String upload(long id, MultipartFile file) {
        requirePending(find(id));
        return uploads.saveSnsAsset(file, PROGRAM, "sns_content " + id);
    }

    /** 승인: 올린 카드 · 영상 주소를 함께 받는다 */
    public Detail approve(long id, ApproveRequest req) {
        SnsContentRow r = find(id);
        requirePending(r);
        if (checks(slides(r)).stream().anyMatch(c -> !"SAME".equals(c.state()))) {
            throw ApiException.badRequest("가격이 바뀌었거나 게시가 끝난 요금제가 있습니다. 반려한 뒤 [지금 만들기]로 다시 만들어 주세요");
        }
        List<String> cards = req.cardUrls() == null ? List.of() : req.cardUrls();
        if (cards.isEmpty() || cards.size() > 10) {
            throw ApiException.badRequest("카드 이미지는 1~10장이어야 합니다");
        }
        for (String u : cards) {
            requireAsset(u, ".png", "카드 이미지");
        }
        requireAsset(req.videoUrl(), ".mp4", "쇼츠 영상");
        if (sns.approve(id, String.join("|", cards), req.videoUrl(), by()) == 0) {
            throw ApiException.conflict("이미 처리된 콘텐츠입니다. 새로 고쳐 주세요");
        }
        audit.action(PROGRAM, "SNS_APPROVE", "sns_content " + id, r.title() + " · 카드 " + cards.size() + "장");
        return detail(id);
    }

    public Detail reject(long id, String reason) {
        SnsContentRow r = find(id);
        requirePending(r);
        String why = Texts.trim(reason);
        if (why == null || why.length() > 300) {
            throw ApiException.badRequest("반려 사유를 300자 이내로 입력해 주세요");
        }
        sns.reject(id, why, by());
        audit.action(PROGRAM, "SNS_REJECT", "sns_content " + id, why);
        return detail(id);
    }

    /** 게시 완료 채널 표시 (승인된 콘텐츠만) */
    public Detail posted(long id, List<String> channels) {
        SnsContentRow r = find(id);
        if (!"APPROVED".equals(r.status())) {
            throw ApiException.badRequest("승인된 콘텐츠만 게시 완료로 표시할 수 있습니다");
        }
        Set<String> set = new LinkedHashSet<>(channels == null ? List.of() : channels);
        if (!CHANNELS.containsAll(set)) {
            throw ApiException.badRequest("모르는 채널입니다");
        }
        String joined = List.of("FACEBOOK", "INSTAGRAM", "YOUTUBE").stream().filter(set::contains).collect(Collectors.joining("|"));
        sns.updatePosted(id, joined, by());
        audit.action(PROGRAM, "SNS_POSTED", "sns_content " + id, joined.isEmpty() ? "(없음)" : joined);
        return detail(id);
    }

    /** 지금 만들기 (요일과 상관없이 한 종류). 시즌은 테마 · 탭을 함께 고른다 */
    public SnsDrafts.Result generate(String kind, String theme, String tab) {
        if (kind == null || !SnsDrafts.KINDS.contains(kind)) {
            throw ApiException.badRequest("만들 종류를 골라 주세요");
        }
        LocalDate today = LocalDate.now(SnsDraftBuilder.KST);
        SnsDrafts.Result r;
        String detail = kind;
        if ("SEASON".equals(kind)) {
            SnsDraftBuilder.SeasonTheme t = parse(SnsDraftBuilder.SeasonTheme.class, theme, "시즌 테마를 골라 주세요");
            SnsDraftBuilder.SeasonTab b = parse(SnsDraftBuilder.SeasonTab.class, tab, "요금제 탭을 골라 주세요");
            r = SnsDrafts.runSeason(t, b, planMapper, sns, today, by());
            detail = kind + " " + t.name() + " " + b.name();
        } else {
            r = SnsDrafts.run(kind, planMapper, sns, today, by());
        }
        if (r.id() != null) {
            audit.action(PROGRAM, "SNS_GENERATE", "sns_content " + r.id(), detail);
        }
        return r;
    }

    private static <E extends Enum<E>> E parse(Class<E> type, String value, String message) {
        try {
            return Enum.valueOf(type, value == null ? "" : value);
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest(message);
        }
    }

    // ---------- 도우미 ----------

    private List<PlanCheck> checks(List<Slide> slides) {
        if (slides.isEmpty()) {
            return List.of();
        }
        Map<Long, PlanRow> now = planMapper.findPublishedByIds(slides.stream().map(Slide::planId).toList()).stream()
                .collect(Collectors.toMap(PlanRow::id, Function.identity(), (a, b) -> a));
        List<PlanCheck> out = new ArrayList<>();
        for (Slide s : slides) {
            String card = price(s.priceMain(), s.priceNote());
            PlanRow p = now.get(s.planId());
            if (p == null) {
                out.add(new PlanCheck(s.planId(), s.partnerName() + " · " + s.planName(), card, null, "ENDED"));
                continue;
            }
            String current = SnsDraftBuilder.excludeReason(p) != null ? SnsDraftBuilder.excludeReason(p)
                    : price(SnsDraftBuilder.priceMain(p), SnsDraftBuilder.priceNote(p));
            out.add(new PlanCheck(s.planId(), s.partnerName() + " · " + s.planName(), card, current,
                    Objects.equals(card, current) ? "SAME" : "CHANGED"));
        }
        return out;
    }

    private static String price(String main, String note) {
        return note == null ? main : main + " (" + note + ")";
    }

    static List<String> hashtags(List<String> raw) {
        List<String> out = new ArrayList<>();
        out.add("광고");
        for (String t : raw == null ? List.<String>of() : raw) {
            String v = Texts.trim(t);
            if (v == null) {
                continue;
            }
            v = v.replaceFirst("^#+", "");
            if (!TAG.matcher(v).matches()) {
                throw ApiException.badRequest("해시태그는 띄어쓰기 · 기호 없이 30자 이내로 입력해 주세요: " + t);
            }
            if (!out.contains(v)) {
                out.add(v);
            }
        }
        if (out.size() > MAX_TAGS) {
            throw ApiException.badRequest("해시태그는 " + MAX_TAGS + "개까지 넣을 수 있습니다");
        }
        return out;
    }

    private void requireAsset(String url, String ext, String label) {
        if (url == null || !ASSET.matcher(url).matches() || !url.endsWith(ext) || !uploads.exists(url)) {
            throw ApiException.badRequest(label + " 파일을 찾을 수 없습니다. 다시 승인해 주세요");
        }
    }

    private static void requirePending(SnsContentRow r) {
        if (!"PENDING".equals(r.status())) {
            throw ApiException.badRequest("승인 대기 중인 콘텐츠만 처리할 수 있습니다");
        }
    }

    private SnsContentRow find(long id) {
        SnsContentRow r = sns.findContent(id);
        if (r == null) {
            throw ApiException.notFound("SNS 콘텐츠");
        }
        return r;
    }

    private static List<Slide> slides(SnsContentRow r) {
        return read(r.slidesJson(), new TypeReference<List<Slide>>() {
        });
    }

    private static <T> List<T> read(String json, TypeReference<List<T>> type) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        return JSON.readValue(json, type);
    }

    private static String by() {
        return CurrentAdmin.get().loginId();
    }
}
