package kr.co.im010.api.seo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;

import javax.xml.parsers.DocumentBuilderFactory;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

import kr.co.im010.api.config.Im010Properties;
import kr.co.im010.core.mapper.AiMapper;
import kr.co.im010.core.mapper.PlanMapper;
import kr.co.im010.core.row.AiFeedRow;
import kr.co.im010.core.row.PlanRow;

class RssServiceTest {

    static final ZoneId KST = ZoneId.of("Asia/Seoul");

    AiMapper aiMapper = mock(AiMapper.class);
    PlanMapper planMapper = mock(PlanMapper.class);
    RssService service = new RssService(aiMapper, planMapper, new Im010Properties("https://www.im010.co.kr/"));

    /** 지금 = 2026-12-03 10:00 KST */
    @BeforeEach
    void fixClock() {
        service.clock = Clock.fixed(kst(12, 3, 10, 0).toInstant(), KST);
        when(aiMapper.findFeedPosts(anyInt())).thenReturn(List.of());
        when(planMapper.findPublished("POSTPAID", null)).thenReturn(List.of());
        when(planMapper.findPublished("PREPAID", null)).thenReturn(List.of());
    }

    static OffsetDateTime kst(int month, int day, int hour, int minute) {
        return OffsetDateTime.of(2026, month, day, hour, minute, 0, 0, ZoneOffset.ofHours(9));
    }

    static PlanRow plan(long id, String partner, String name, String network, String generation, Integer monthly,
                        Integer prevMonthly, OffsetDateTime firstPublished, OffsetDateTime published) {
        return new PlanRow(id, "p" + id, partner, "POSTPAID", "PUBLISHED", name, "데이터 11GB", BigDecimal.TEN, null, null,
                null, network, generation, monthly, null, null, null, null, "", LocalDate.of(2026, 12, 1), published, null,
                firstPublished, prevMonthly);
    }

    static AiFeedRow post(long id, String title, OffsetDateTime publishAt) {
        return new AiFeedRow(id, "slug-" + id, title, "알뜰통신", "mobile", "카드 요약 " + id, null, "", null, publishAt);
    }

    @Test
    void dayStartsAtFiveAmKst() {
        assertThat(RssService.day(kst(12, 3, 4, 59))).isEqualTo(LocalDate.of(2026, 12, 2));
        assertThat(RssService.day(kst(12, 3, 5, 0))).isEqualTo(LocalDate.of(2026, 12, 3));
        // UTC 로 와도 한국 시간 기준: 12/2 20:00 UTC = 12/3 05:00 KST
        assertThat(RssService.day(OffsetDateTime.of(2026, 12, 2, 20, 0, 0, 0, ZoneOffset.UTC))).isEqualTo(LocalDate.of(2026, 12, 3));
    }

    @Test
    void summarisesPlanChangesPerDay() {
        when(planMapper.findPublished("POSTPAID", null)).thenReturn(List.of(
                // 12/3 (05:00 이후) 새 요금제: 마블링 2개 · 프리티 1개
                plan(1, "마블링", "넉넉 11GB+", "SKT", "LTE", 12000, null, kst(12, 3, 6, 0), kst(12, 3, 6, 0)),
                plan(2, "마블링", "알뜰 7GB", "SKT", "LTE", 9900, null, kst(12, 3, 7, 0), kst(12, 3, 7, 0)),
                plan(3, "프리티", "5G 무제한", "LGU", "5G", 33000, null, kst(12, 3, 8, 0), kst(12, 3, 8, 0)),
                // 12/3 04:30 은 12/2 로 센다 — 가격 인하 (16,500 → 13,200)
                plan(4, "이야기", "데이터 15GB", "KT", "LTE", 13200, 16500, kst(11, 1, 9, 0), kst(12, 3, 4, 30)),
                // 앞 버전보다 비싸졌으면 인하 아님
                plan(5, "이야기", "데이터 20GB", "KT", "LTE", 20000, 18000, kst(11, 1, 9, 0), kst(12, 3, 9, 0))));

        List<RssService.Item> items = service.planItems();

        assertThat(items).extracting(RssService.Item::title)
                .containsExactly("12월 3일 새 알뜰폰 요금제 3개", "12월 2일 알뜰폰 요금제 가격 인하 1개");
        RssService.Item dec3 = items.getFirst();
        assertThat(dec3.link()).isEqualTo("https://www.im010.co.kr/new");
        assertThat(dec3.guid()).isEqualTo("im010-plan-changes-2026-12-03");
        assertThat(dec3.permaLink()).isFalse();
        assertThat(dec3.pubDate()).isEqualTo(kst(12, 3, 8, 0));
        assertThat(dec3.categories()).containsExactly(RssService.Category.of("알뜰폰 요금제"));
        // 제휴사별 가장 싼 요금제, 많은 제휴사 먼저
        assertThat(dec3.description()).isEqualTo(
                "마블링 SKT망 LTE '알뜰 7GB' 월 9,900원 등 새 요금제 2개. 프리티 LGU+망 5G '5G 무제한' 월 33,000원 새 요금제.");
        assertThat(items.get(1).description()).isEqualTo("이야기 KT망 LTE '데이터 15GB' 월 16,500원 → 13,200원 (3,300원 인하).");
    }

    @Test
    void summaryMixesNewAndDroppedWithinThreeLines() {
        List<PlanRow> plans = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            plans.add(plan(10 + i, "제휴" + i, "새 요금제 " + i, "SKT", "LTE", 10000 + i, null, kst(12, 1, 9, i), kst(12, 1, 9, i)));
        }
        plans.add(plan(20, "인하사", "내린 요금제", "KT", "5G", 20000, 22000, kst(10, 1, 9, 0), kst(12, 1, 10, 0)));
        when(planMapper.findPublished("POSTPAID", null)).thenReturn(plans);

        RssService.Item item = service.planItems().getFirst();

        assertThat(item.title()).isEqualTo("12월 1일 새 알뜰폰 요금제 4개 · 가격 인하 1개");
        assertThat(item.description().split("\\. ")).hasSize(3);
        assertThat(item.description()).contains("(2,000원 인하)");
    }

    @Test
    void skipsDaysWithoutChangesAndOldDays() {
        when(planMapper.findPublished("PREPAID", null)).thenReturn(List.of(
                plan(1, "마블링", "옛 요금제", "SKT", "LTE", 10000, null, kst(10, 1, 9, 0), kst(10, 1, 9, 0))));

        assertThat(service.planItems()).isEmpty();
    }

    @Test
    void postItemsUseSummaryAndAbsoluteLinks() {
        when(aiMapper.findFeedPosts(anyInt())).thenReturn(List.of(
                new AiFeedRow(6, "11월 요금제 & 혜택", "11월 <요금제>", "알뜰통신", "mobile", null, null, "첫 줄\n둘째 줄", "/uploads/a.png", kst(12, 2, 9, 0))));

        RssService.Item item = service.items().getFirst();

        assertThat(item.link()).isEqualTo("https://www.im010.co.kr/ai/posts/6/11%EC%9B%94%20%EC%9A%94%EA%B8%88%EC%A0%9C%20%26%20%ED%98%9C%ED%83%9D");
        assertThat(item.guid()).isEqualTo(item.link());
        assertThat(item.permaLink()).isTrue();
        assertThat(item.description()).isEqualTo("첫 줄 둘째 줄");
        assertThat(item.categories()).containsExactly(RssService.Category.of("알뜰AI"),
                new RssService.Category("알뜰통신", "https://www.im010.co.kr/ai/mobile"));
        assertThat(item.imageUrl()).isEqualTo("https://www.im010.co.kr/uploads/a.png");
    }

    @Test
    void keepsLatestPostsAndCapsItemCount() {
        // 글 30개는 오래됐고 (11월), 요금제 변화 요약은 최근 30일 매일 있다 — 요약이 더 최신이어도 글 20개는 남는다
        when(aiMapper.findFeedPosts(anyInt())).thenReturn(IntStream.range(0, 30)
                .mapToObj(i -> post(100 - i, "글 " + i, kst(11, 3, 9, 0).minusHours(i))).toList());
        when(planMapper.findPublished("POSTPAID", null)).thenReturn(IntStream.range(0, 30)
                .mapToObj(i -> plan(i, "마블링", "요금제 " + i, "SKT", "LTE", 10000, null, kst(12, 3, 9, 0).minusDays(i), kst(12, 3, 9, 0)))
                .toList());

        List<RssService.Item> items = service.items();

        assertThat(items).hasSize(RssService.MAX_ITEMS);
        assertThat(items.stream().filter(i -> i.categories().contains(RssService.Category.of("알뜰AI")))).hasSize(RssService.KEEP_POSTS);
        assertThat(items).isSortedAccordingTo((a, b) -> b.pubDate().compareTo(a.pubDate()));
    }

    @Test
    void escapesTextAndDropsControlCharacters() {
        assertThat(RssService.escape("A & B <C> \"D\" 'E'\u0001\u0008")).isEqualTo("A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;");
    }

    @Test
    void writesWellFormedRss() throws Exception {
        when(aiMapper.findFeedPosts(anyInt())).thenReturn(List.of(
                new AiFeedRow(6, "a&b", "요금제 <비교> & \"팁\"", "인터넷", "internet", "요약 & 정리", null, "", "https://cdn.example.com/a.png?x=1&y=2", kst(12, 2, 9, 0))));
        when(planMapper.findPublished("POSTPAID", null)).thenReturn(List.of(
                plan(1, "마블링 & 친구", "넉넉 <11GB>", "SKT", "LTE", 12000, null, kst(12, 3, 6, 0), kst(12, 3, 6, 0))));

        String xml = service.xml();
        Document doc = DocumentBuilderFactory.newNSInstance().newDocumentBuilder()
                .parse(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));

        Element channel = (Element) doc.getElementsByTagName("channel").item(0);
        assertThat(text(channel, "language")).isEqualTo("ko");
        assertThat(text(channel, "link")).isEqualTo("https://www.im010.co.kr/");
        assertThat(text(channel, "lastBuildDate")).isEqualTo("Thu, 03 Dec 2026 06:00:00 +0900");
        Element self = (Element) doc.getElementsByTagNameNS("http://www.w3.org/2005/Atom", "link").item(0);
        assertThat(self.getAttribute("href")).isEqualTo("https://www.im010.co.kr/rss.xml");
        NodeList items = doc.getElementsByTagName("item");
        assertThat(items.getLength()).isEqualTo(2);
        assertThat(text((Element) items.item(0), "title")).isEqualTo("12월 3일 새 알뜰폰 요금제 1개");
        assertThat(text((Element) items.item(0), "description")).contains("마블링 & 친구", "'넉넉 <11GB>'");
        assertThat(text((Element) items.item(1), "title")).isEqualTo("요금제 <비교> & \"팁\"");
        Element media = (Element) ((Element) items.item(1)).getElementsByTagNameNS("http://search.yahoo.com/mrss/", "content").item(0);
        assertThat(media.getAttribute("url")).isEqualTo("https://cdn.example.com/a.png?x=1&y=2");
        // 알뜰AI "인터넷" 카테고리는 domain 으로 피드 분류와 구분된다
        NodeList categories = ((Element) items.item(1)).getElementsByTagName("category");
        assertThat(categories.getLength()).isEqualTo(2);
        assertThat(((Element) categories.item(0)).hasAttribute("domain")).isFalse();
        assertThat(((Element) categories.item(1)).getAttribute("domain")).isEqualTo("https://www.im010.co.kr/ai/internet");
        assertThat(categories.item(1).getTextContent()).isEqualTo("인터넷");
    }

    /** 공개 조건은 SQL 에 있다 — sitemap · 고객 목록과 같은 visible 조각(게시 · 예약 시각 지남 · 카테고리 노출)을 쓰는지 */
    @Test
    void feedQueryUsesVisibleCondition() throws Exception {
        Path path = Path.of("../im010-core/src/main/resources/mapper/AiMapper.xml");
        // 매퍼 XML 이 깨지면 api 가 뜨지 않는다 — 슬라이스 테스트는 매퍼를 읽지 않으므로 여기서 형식을 확인한다 (DTD 는 받지 않음)
        DocumentBuilderFactory f = DocumentBuilderFactory.newInstance();
        f.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
        f.newDocumentBuilder().parse(path.toFile());
        String mapper = Files.readString(path);
        String feed = mapper.substring(mapper.indexOf("<select id=\"findFeedPosts\""));
        feed = feed.substring(0, feed.indexOf("</select>"));
        assertThat(feed).contains("<include refid=\"visible\"/>").contains("LIMIT #{limit}");
        assertThat(mapper).contains("p.status = 'PUBLISHED' AND p.publish_at &lt;= now() AND c.exposed");
    }

    private static String text(Element parent, String tag) {
        return parent.getElementsByTagName(tag).item(0).getTextContent();
    }
}
