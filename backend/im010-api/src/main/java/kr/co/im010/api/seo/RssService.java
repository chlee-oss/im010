package kr.co.im010.api.seo;

import java.text.NumberFormat;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.springframework.stereotype.Service;

import kr.co.im010.api.config.Im010Properties;
import kr.co.im010.api.plan.Network;
import kr.co.im010.core.mapper.AiMapper;
import kr.co.im010.core.mapper.PlanMapper;
import kr.co.im010.core.row.AiFeedRow;
import kr.co.im010.core.row.PlanRow;

/**
 * rss.xml (RSS 2.0) — sitemap 처럼 요청할 때마다 DB 기준으로 만든다. 항목은 두 가지:
 * <ul>
 *   <li>알뜰AI 글 — 글 1개 = item 1개. 고객에게 보이는 글만 (게시 · 예약 시각 지남 · 카테고리 노출), 본문 대신 요약.</li>
 *   <li>알뜰폰 요금제 변화 — 하루 1개 요약. 하루는 고객 화면과 같은 한국 시간 05:00 기준 (frontend/web/src/lib/partnerOrder.js rotationDay).
 *       새 요금제 = 처음 게시일, 가격 인하 = 지금 게시 버전이 바로 앞 게시 버전보다 월 요금이 내려간 게시일 (PlanSummary 와 같은 계산).
 *       게시 중인 요금제만 보므로 판매 종료 요금제는 문구에 들어가지 않는다. 변화 없는 날은 항목을 만들지 않는다.</li>
 * </ul>
 * 인터넷 상품은 요금 변경 시각을 따로 남기지 않아(internet_product.updated_at 은 순서 · 노출만 바꿔도 바뀐다) 아직 넣지 않는다.
 * 전체 {@value #MAX_ITEMS}개 이내, 알뜰AI 글은 요약 항목에 밀리지 않게 최근 {@value #KEEP_POSTS}개를 항상 넣는다.
 */
@Service
public class RssService {

    static final int MAX_ITEMS = 50;
    static final int KEEP_POSTS = 20;
    /** 요금제 변화 요약을 만드는 기간 (오늘 포함) */
    static final int PLAN_DAYS = 30;
    /** 요약 description 줄 수 */
    static final int SUMMARY_LINES = 3;

    static final String CATEGORY_AI = "알뜰AI";
    static final String CATEGORY_PLAN = "알뜰폰 요금제";

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    /** 하루의 시작 (한국 시간) — 고객 화면 NEW · 가격 인하 · 제휴사 회전과 같은 기준 */
    private static final int DAY_START_HOUR = 5;
    private static final DateTimeFormatter RFC_822 = DateTimeFormatter.ofPattern("EEE, dd MMM yyyy HH:mm:ss Z", Locale.US);

    /** 테스트에서 시각을 고정할 때만 바꾼다 */
    Clock clock = Clock.system(KST);

    record Item(String title, String link, String guid, boolean permaLink, String description, OffsetDateTime pubDate,
                List<Category> categories, String imageUrl) {
    }

    /**
     * 피드 분류(알뜰AI · 알뜰폰 요금제 · 인터넷)는 domain 없이, 알뜰AI 글의 카테고리는 domain = 카테고리 주소로 단다 —
     * 알뜰AI "인터넷" 카테고리와 피드 분류 "인터넷"이 섞이지 않게.
     */
    record Category(String name, String domain) {
        static Category of(String name) {
            return new Category(name, null);
        }
    }

    private final AiMapper aiMapper;
    private final PlanMapper planMapper;
    private final String siteUrl;

    public RssService(AiMapper aiMapper, PlanMapper planMapper, Im010Properties props) {
        this.aiMapper = aiMapper;
        this.planMapper = planMapper;
        this.siteUrl = props.frontBaseUrl();
    }

    public String xml() {
        List<Item> items = items();
        OffsetDateTime built = items.isEmpty() ? OffsetDateTime.now(clock) : items.getFirst().pubDate();
        StringBuilder sb = new StringBuilder(16384)
                .append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
                .append("<rss version=\"2.0\" xmlns:atom=\"http://www.w3.org/2005/Atom\" xmlns:media=\"http://search.yahoo.com/mrss/\">\n")
                .append("<channel>\n")
                .append("  <title>im010 — 알뜰폰 · 인터넷 요금 비교</title>\n")
                .append("  <link>").append(escape(siteUrl + "/")).append("</link>\n")
                .append("  <description>im010 알뜰폰 · 인터넷 요금 비교 — 새 알뜰폰 요금제 · 가격 인하 소식과 알뜰AI 글</description>\n")
                .append("  <language>ko</language>\n")
                .append("  <lastBuildDate>").append(rfc822(built)).append("</lastBuildDate>\n")
                .append("  <atom:link href=\"").append(escape(siteUrl + "/rss.xml")).append("\" rel=\"self\" type=\"application/rss+xml\"/>\n");
        for (Item i : items) {
            sb.append("  <item>\n")
                    .append("    <title>").append(escape(i.title())).append("</title>\n")
                    .append("    <link>").append(escape(i.link())).append("</link>\n")
                    .append("    <guid isPermaLink=\"").append(i.permaLink()).append("\">").append(escape(i.guid())).append("</guid>\n")
                    .append("    <pubDate>").append(rfc822(i.pubDate())).append("</pubDate>\n");
            for (Category c : i.categories()) {
                sb.append("    <category");
                if (c.domain() != null) {
                    sb.append(" domain=\"").append(escape(c.domain())).append('"');
                }
                sb.append('>').append(escape(c.name())).append("</category>\n");
            }
            if (i.description() != null) {
                sb.append("    <description>").append(escape(i.description())).append("</description>\n");
            }
            if (i.imageUrl() != null) {
                sb.append("    <media:content url=\"").append(escape(i.imageUrl())).append("\" medium=\"image\"/>\n");
            }
            sb.append("  </item>\n");
        }
        return sb.append("</channel>\n</rss>\n").toString();
    }

    /** 최신순. 알뜰AI 글 최근 KEEP_POSTS 개는 항상, 나머지는 날짜순으로 MAX_ITEMS 까지 */
    List<Item> items() {
        List<Item> posts = aiMapper.findFeedPosts(MAX_ITEMS).stream().map(this::postItem).toList();
        List<Item> kept = posts.subList(0, Math.min(KEEP_POSTS, posts.size()));
        List<Item> rest = Stream.concat(posts.subList(kept.size(), posts.size()).stream(), planItems().stream())
                .sorted(LATEST).limit(MAX_ITEMS - kept.size()).toList();
        return Stream.concat(kept.stream(), rest.stream()).sorted(LATEST).toList();
    }

    private static final Comparator<Item> LATEST = Comparator.comparing(Item::pubDate).reversed();

    private Item postItem(AiFeedRow p) {
        String link = siteUrl + "/ai/posts/" + p.id() + "/" + SitemapService.encode(p.slug());
        String description = Stream.of(p.cardSummary(), p.seoDescription(), oneLine(p.aiSummary()))
                .filter(s -> s != null && !s.isBlank()).findFirst().orElse(null);
        List<Category> categories = p.categoryName() == null ? List.of(Category.of(CATEGORY_AI))
                : List.of(Category.of(CATEGORY_AI),
                        new Category(p.categoryName(), siteUrl + "/ai/" + SitemapService.encode(p.categorySlug())));
        return new Item(p.title(), link, link, true, description, p.publishAt(), categories, absolute(p.thumbnailUrl()));
    }

    // ---------- 알뜰폰 요금제 변화 (하루 요약) ----------

    record Change(PlanRow plan, OffsetDateTime at) {
    }

    record Day(LocalDate day, List<Change> fresh, List<Change> dropped) {
    }

    List<Item> planItems() {
        List<PlanRow> plans = Stream.concat(planMapper.findPublished("POSTPAID", null).stream(),
                planMapper.findPublished("PREPAID", null).stream()).toList();
        LocalDate today = day(OffsetDateTime.now(clock));
        LocalDate from = today.minusDays(PLAN_DAYS - 1L);
        Map<LocalDate, Day> days = new TreeMap<>(Comparator.reverseOrder());
        for (PlanRow p : plans) {
            if (p.firstPublishedAt() != null) {
                days.computeIfAbsent(day(p.firstPublishedAt()), d -> new Day(d, new ArrayList<>(), new ArrayList<>()))
                        .fresh().add(new Change(p, p.firstPublishedAt()));
            }
            if (dropped(p) && p.publishedAt() != null) {
                days.computeIfAbsent(day(p.publishedAt()), d -> new Day(d, new ArrayList<>(), new ArrayList<>()))
                        .dropped().add(new Change(p, p.publishedAt()));
            }
        }
        return days.values().stream()
                .filter(d -> !d.day().isBefore(from) && !d.day().isAfter(today))
                .map(this::summaryItem).toList();
    }

    /** PlanSummary.from 과 같은 조건 */
    static boolean dropped(PlanRow p) {
        return p.monthlyPrice() != null && p.prevMonthlyPrice() != null && p.monthlyPrice() < p.prevMonthlyPrice();
    }

    /** 한국 시간 05:00 을 하루의 시작으로 본 날짜 */
    static LocalDate day(OffsetDateTime t) {
        return t.atZoneSameInstant(KST).minusHours(DAY_START_HOUR).toLocalDate();
    }

    Item summaryItem(Day d) {
        OffsetDateTime at = Stream.concat(d.fresh().stream(), d.dropped().stream()).map(Change::at)
                .max(Comparator.naturalOrder()).orElseThrow();
        return new Item(summaryTitle(d), siteUrl + "/new", "im010-plan-changes-" + d.day(), false,
                summaryDescription(d), at, List.of(Category.of(CATEGORY_PLAN)), null);
    }

    /** "12월 3일 새 알뜰폰 요금제 12개 · 가격 인하 2개" */
    static String summaryTitle(Day d) {
        String date = d.day().getMonthValue() + "월 " + d.day().getDayOfMonth() + "일 ";
        if (d.fresh().isEmpty()) {
            return date + "알뜰폰 요금제 가격 인하 " + d.dropped().size() + "개";
        }
        return date + "새 알뜰폰 요금제 " + d.fresh().size() + "개" + (d.dropped().isEmpty() ? "" : " · 가격 인하 " + d.dropped().size() + "개");
    }

    /**
     * 제휴사별 대표 요금제(가장 싼 것) 한 줄씩 + 인하 폭이 큰 요금제. 사람이 읽는 문장으로 최대 SUMMARY_LINES 줄.
     * 예: "마블링 SKT망 LTE '넉넉 11GB+' 월 10,000원 등 새 요금제 3개." / "프리티 '5G 무제한' 월 33,000원 → 29,700원 (3,300원 인하)."
     */
    static String summaryDescription(Day d) {
        List<String> freshLines = d.fresh().stream().map(Change::plan)
                .collect(Collectors.groupingBy(PlanRow::partnerName, LinkedHashMap::new, Collectors.toList()))
                .values().stream()
                .sorted(Comparator.<List<PlanRow>>comparingInt(List::size).reversed().thenComparing(l -> l.getFirst().partnerName()))
                .map(RssService::freshLine).toList();
        List<String> dropLines = d.dropped().stream().map(Change::plan)
                .sorted(Comparator.comparingInt((PlanRow p) -> p.prevMonthlyPrice() - p.monthlyPrice()).reversed())
                .map(RssService::dropLine).toList();
        // 새 요금제 2줄 + 인하 1줄을 먼저, 남는 자리는 남은 쪽으로
        int dropTake = Math.min(dropLines.size(), freshLines.isEmpty() ? SUMMARY_LINES : 1);
        int freshTake = Math.min(freshLines.size(), SUMMARY_LINES - dropTake);
        dropTake = Math.min(dropLines.size(), SUMMARY_LINES - freshTake);
        return Stream.concat(freshLines.stream().limit(freshTake), dropLines.stream().limit(dropTake))
                .collect(Collectors.joining(" "));
    }

    private static String freshLine(List<PlanRow> partnerPlans) {
        PlanRow p = partnerPlans.stream()
                .min(Comparator.comparing(RssService::price, Comparator.nullsLast(Comparator.naturalOrder()))).orElseThrow();
        String more = partnerPlans.size() > 1 ? " 등 새 요금제 " + partnerPlans.size() + "개." : " 새 요금제.";
        return p.partnerName() + spec(p) + " '" + p.name() + "'" + priceText(p) + more;
    }

    private static String dropLine(PlanRow p) {
        return p.partnerName() + spec(p) + " '" + p.name() + "' 월 " + won(p.prevMonthlyPrice()) + " → " + won(p.monthlyPrice())
                + " (" + won(p.prevMonthlyPrice() - p.monthlyPrice()) + " 인하).";
    }

    /** " SKT망 LTE" — 모르는 값은 뺀다 */
    private static String spec(PlanRow p) {
        String network = networkLabel(p.network());
        return (network == null ? "" : " " + network + "망") + (p.generation() == null || p.generation().isBlank() ? "" : " " + p.generation());
    }

    private static String networkLabel(String code) {
        try {
            return Network.labelOf(code);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /** 후불은 월 요금, 선불은 충전 금액 */
    private static Integer price(PlanRow p) {
        return p.monthlyPrice() != null ? p.monthlyPrice() : p.chargePrice();
    }

    private static String priceText(PlanRow p) {
        if (p.monthlyPrice() != null) {
            return " 월 " + won(p.monthlyPrice());
        }
        return p.chargePrice() != null ? " 충전 " + won(p.chargePrice()) : "";
    }

    private static String won(int amount) {
        return NumberFormat.getIntegerInstance(Locale.KOREA).format(amount) + "원";
    }

    // ---------- 공통 ----------

    private String absolute(String url) {
        if (url == null || url.isBlank()) {
            return null;
        }
        return url.startsWith("http://") || url.startsWith("https://") ? url : siteUrl + (url.startsWith("/") ? "" : "/") + url;
    }

    private static String oneLine(String s) {
        return s == null ? null : s.replace('\n', ' ').trim();
    }

    static String rfc822(OffsetDateTime t) {
        return RFC_822.format(t.atZoneSameInstant(KST));
    }

    /** XML 1.0 에 쓸 수 없는 제어 문자를 빼고 이스케이프 */
    static String escape(String s) {
        StringBuilder sb = new StringBuilder(s.length());
        s.codePoints().filter(c -> c == '\t' || c == '\n' || c == '\r' || (c >= 0x20 && c != 0xFFFE && c != 0xFFFF))
                .forEach(sb::appendCodePoint);
        return SitemapService.escape(sb.toString());
    }
}
