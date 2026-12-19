package kr.co.im010.api.seo;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.springframework.stereotype.Service;

import kr.co.im010.api.config.Im010Properties;
import kr.co.im010.core.mapper.AiMapper;
import kr.co.im010.core.mapper.ContentMapper;
import kr.co.im010.core.mapper.PlanMapper;
import kr.co.im010.core.row.AiCategoryRow;
import kr.co.im010.core.row.AiSitemapRow;
import kr.co.im010.core.row.FaqRow;
import kr.co.im010.core.row.PlanEndedRow;
import kr.co.im010.core.row.PlanRow;

/**
 * sitemap.xml (https://www.sitemaps.org/protocol.html) — 요청할 때마다 DB 기준으로 만든다 (게시 · 판매 종료 즉시 반영).
 * 담는 주소: 메인 · 서비스 랜딩(/postpaid · /prepaid · /internet) · 제휴사별 후불(/postpaid/&lt;코드&gt;) · FAQ · 알뜰AI 목록 · 노출 카테고리 · 고객에게 보이는 글 · 게시 중 요금제(후불 · 선불)
 * + 최근 {@value #ENDED_KEEP_DAYS}일 안에 판매 종료된 요금제(lastmod = 종료일) — 검색엔진이 다시 방문해 410 을 빨리 확인하게.
 * 숨김 · 게시 전 요금제와 게시 전 글은 넣지 않는다. 주소 모양은 프런트 미리 렌더링(frontend/web/scripts/prerender.mjs)의 canonical 과 같다.
 */
@Service
public class SitemapService {

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    /** 판매 종료 요금제를 sitemap 에 남겨 두는 기간 (종료일 포함 오늘까지) */
    static final int ENDED_KEEP_DAYS = 30;

    /** 테스트에서 날짜를 고정할 때만 바꾼다 */
    Clock clock = Clock.system(KST);

    record Url(String path, LocalDate lastmod) {
    }

    private final PlanMapper planMapper;
    private final AiMapper aiMapper;
    private final ContentMapper contentMapper;
    private final String siteUrl;

    public SitemapService(PlanMapper planMapper, AiMapper aiMapper, ContentMapper contentMapper, Im010Properties props) {
        this.planMapper = planMapper;
        this.aiMapper = aiMapper;
        this.contentMapper = contentMapper;
        this.siteUrl = props.frontBaseUrl();
    }

    public String xml() {
        StringBuilder sb = new StringBuilder(8192)
                .append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
                .append("<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");
        for (Url u : urls()) {
            sb.append("  <url><loc>").append(escape(siteUrl + u.path())).append("</loc>");
            if (u.lastmod() != null) {
                sb.append("<lastmod>").append(u.lastmod()).append("</lastmod>");
            }
            sb.append("</url>\n");
        }
        return sb.append("</urlset>\n").toString();
    }

    List<Url> urls() {
        List<PlanRow> postpaid = planMapper.findPublished("POSTPAID", null);
        List<PlanRow> prepaid = planMapper.findPublished("PREPAID", null);
        List<PlanRow> plans = Stream.concat(postpaid.stream(), prepaid.stream()).toList();
        List<AiSitemapRow> posts = aiMapper.findSitemapEntries();
        List<AiCategoryRow> categories = aiMapper.findCategories(true);
        LocalDate latestPlan = plans.stream().map(PlanRow::collectedOn).filter(Objects::nonNull)
                .max(Comparator.naturalOrder()).orElse(null);
        LocalDate latestFaq = contentMapper.findFaqs(true).stream().map(FaqRow::updatedAt).filter(Objects::nonNull)
                .max(Comparator.naturalOrder()).map(SitemapService::day).orElse(null);

        List<Url> urls = new ArrayList<>();
        urls.add(new Url("/", max(latestPlan, posts.isEmpty() ? null : lastmod(posts.getFirst()))));
        // 서비스별 랜딩 (검색 결과에 서비스마다 따로 보이게) — 인터넷은 변경일을 따로 두지 않아 lastmod 없음
        // /weekly 는 후불 · 선불 요금제에서 고르므로 요금제 최신 수집일 (예전 /find 는 /postpaid 로 합쳐 뺐다)
        urls.add(new Url("/weekly", latestPlan));
        urls.add(new Url("/postpaid", latest(postpaid)));
        // 제휴사별 후불 페이지 (/postpaid/<제휴사 코드>, "im010 <제휴사> 요금제") — 게시 중 후불 요금제가 있는 제휴사만, 코드 순
        postpaid.stream().collect(Collectors.groupingBy(PlanRow::partnerCode, TreeMap::new, Collectors.toList()))
                .forEach((code, own) -> urls.add(new Url("/postpaid/" + encode(code), latest(own))));
        urls.add(new Url("/prepaid", latest(prepaid)));
        urls.add(new Url("/internet", null));
        // 막 등장했어요 — 새 요금제 · 가격 인하는 모두 버전 게시로 생기므로 가장 최근 게시일
        urls.add(new Url("/new", plans.stream().map(PlanRow::publishedAt).filter(Objects::nonNull)
                .max(Comparator.naturalOrder()).map(SitemapService::day).orElse(null)));
        urls.add(new Url("/faq", latestFaq));
        urls.add(new Url("/ai", posts.stream().map(SitemapService::lastmod).max(Comparator.naturalOrder()).orElse(null)));
        for (AiCategoryRow c : categories) {
            urls.add(new Url("/ai/" + encode(c.slug()), posts.stream().filter(p -> c.slug().equals(p.categorySlug()))
                    .map(SitemapService::lastmod).max(Comparator.naturalOrder()).orElse(null)));
        }
        for (AiSitemapRow p : posts) {
            urls.add(new Url("/ai/posts/" + p.id() + "/" + encode(p.slug()), lastmod(p)));
        }
        for (PlanRow p : plans) {
            urls.add(new Url("/plans/" + p.id(), p.collectedOn()));
        }
        // 판매 종료(410) — 종료일이 최근 30일 안인 것만, 종료일을 lastmod 로
        LocalDate since = LocalDate.now(clock.withZone(KST)).minusDays(ENDED_KEEP_DAYS - 1L);
        for (PlanEndedRow e : planMapper.findEndedSince(since)) {
            urls.add(new Url("/plans/" + e.id(), e.endedOn()));
        }
        return urls;
    }

    private static LocalDate latest(List<PlanRow> plans) {
        return plans.stream().map(PlanRow::collectedOn).filter(Objects::nonNull).max(Comparator.naturalOrder()).orElse(null);
    }

    private static LocalDate lastmod(AiSitemapRow p) {
        return day(p.contentUpdatedAt() != null ? p.contentUpdatedAt() : p.publishAt());
    }

    private static LocalDate day(OffsetDateTime t) {
        return t == null ? null : t.atZoneSameInstant(KST).toLocalDate();
    }

    private static LocalDate max(LocalDate a, LocalDate b) {
        if (a == null) {
            return b;
        }
        return b == null || a.isAfter(b) ? a : b;
    }

    /** 브라우저 encodeURIComponent 와 같은 규칙 (프런트 canonical 과 글자 하나까지 같게) */
    static String encode(String s) {
        if (s == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (byte b : s.getBytes(StandardCharsets.UTF_8)) {
            int c = b & 0xff;
            if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || "-_.!~*'()".indexOf(c) >= 0) {
                sb.append((char) c);
            } else {
                sb.append('%').append(Character.toUpperCase(Character.forDigit(c >> 4, 16)))
                        .append(Character.toUpperCase(Character.forDigit(c & 0xf, 16)));
            }
        }
        return sb.toString();
    }

    static String escape(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&apos;");
    }
}
