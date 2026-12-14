package kr.co.im010.core.sns;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.Test;

import kr.co.im010.core.row.PlanRow;

class SnsDraftBuilderTest {

    private static final OffsetDateTime OLD = OffsetDateTime.of(2026, 11, 1, 0, 0, 0, 0, ZoneOffset.UTC);

    static PlanRow post(long id, String partner, Integer monthly, Integer months, Integer after, String qos, String gen) {
        return new PlanRow(id, partner, partner + "모바일", "POSTPAID", "PUBLISHED", "요금제" + id, "데이터 7GB", new BigDecimal("7"),
                qos, "기본 제공", "기본 제공", "LGU", gen, monthly, null, null, months, after, null, null, OLD, null, OLD, null);
    }

    static PlanRow prepaid(long id, String partner, Integer charge, Integer days) {
        return new PlanRow(id, partner, partner + "모바일", "PREPAID", "PUBLISHED", "선불" + id, "데이터 300MB", new BigDecimal("0.3"),
                "3Mbps", "기본 제공", "기본 제공", "KT", "LTE", null, charge, days, null, null, null, null, OLD, null, OLD, null);
    }

    @Test
    void priceTextAlwaysShowsDiscountPeriodAndAfterPrice() {
        PlanRow p = post(1, "a", 10, 7, 16500, "1Mbps", "LTE");
        assertEquals("월 10원", SnsDraftBuilder.priceMain(p));
        assertEquals("7개월간, 이후 월 16,500원", SnsDraftBuilder.priceNote(p));
        assertEquals("데이터 7GB + 1Mbps", SnsDraftBuilder.spec(p));
        assertEquals("LG U+ LTE · 통화 기본 제공 · 문자 기본 제공", SnsDraftBuilder.line(p));

        PlanRow plain = post(2, "a", 9900, null, null, null, "LTE");
        assertEquals("월 9,900원", SnsDraftBuilder.priceMain(plain));
        assertNull(SnsDraftBuilder.priceNote(plain));

        PlanRow pre = prepaid(3, "b", 36000, 30);
        assertEquals("충전 36,000원", SnsDraftBuilder.priceMain(pre));
        assertEquals("30일 사용", SnsDraftBuilder.priceNote(pre));
    }

    @Test
    void plansWithoutAfterDiscountPriceAreExcluded() {
        assertEquals("할인 기간 뒤 요금 정보가 없어요", SnsDraftBuilder.excludeReason(post(1, "a", 10, 7, null, "1Mbps", "LTE")));
        assertEquals("월 요금 정보가 없어요", SnsDraftBuilder.excludeReason(post(2, "a", null, null, null, null, "LTE")));
        assertEquals("충전 금액 정보가 없어요", SnsDraftBuilder.excludeReason(prepaid(3, "b", null, 30)));
        assertNull(SnsDraftBuilder.excludeReason(post(4, "a", 10, 7, 16500, null, "LTE")));
    }

    @Test
    void weeklyPicksOnePerPartnerUpToThreeAndIsStableForTheSameWeek() {
        // 제휴사 4곳 모두 어느 탭(영상많이 · 오래오래 · 통화많이 · 알뜰하게)이든 고를 요금제가 있게
        List<PlanRow> plans = new java.util.ArrayList<>();
        long id = 1;
        for (String partner : List.of("a", "b", "c", "d")) {
            plans.add(post(id++, partner, 15000, 6, 20000, "5Mbps", "5G"));
            plans.add(post(id++, partner, 13000, 24, 16000, "3Mbps", "LTE"));
            plans.add(post(id++, partner, 500, 7, 16500, null, "LTE"));
        }
        LocalDate monday = LocalDate.of(2026, 12, 14);
        SnsDraftBuilder.Draft d = SnsDraftBuilder.weekly(plans, monday);
        assertNotNull(d);
        assertEquals("WEEKLY:2026-12-14", d.sourceKey());
        assertEquals(3, d.slides().size());
        assertEquals(1, d.moreCount());
        assertEquals(3, d.slides().stream().map(SnsDraftBuilder.Slide::partnerName).distinct().count());
        assertEquals("광고", d.hashtags().get(0));
        assertTrue(d.caption().contains("가격은 2026년 12월 14일 기준"));
        assertTrue(d.caption().contains("외 1개 요금제"));
        // 같은 주(목요일에 다시 만들어도) 같은 결과
        assertEquals(d.slides(), SnsDraftBuilder.weekly(plans, monday.plusDays(3)).slides());
    }

    @Test
    void changesListsPriceDropsFirstThenNewPlansOfThatDay() {
        OffsetDateTime dayKst = OffsetDateTime.of(2026, 12, 11, 10, 0, 0, 0, ZoneOffset.ofHours(9));
        PlanRow fresh = new PlanRow(10, "a", "a모바일", "POSTPAID", "PUBLISHED", "새요금제", "데이터 7GB", new BigDecimal("7"), null,
                "기본 제공", "기본 제공", "SKT", "LTE", 0, null, null, 7, 24200, null, null, dayKst, null, dayKst, null);
        PlanRow dropped = new PlanRow(11, "b", "b모바일", "POSTPAID", "PUBLISHED", "내린요금제", "데이터 15GB", new BigDecimal("15"),
                null, "기본 제공", "기본 제공", "KT", "LTE", 9900, null, null, null, null, null, null, dayKst, null, OLD, 15000);
        PlanRow noAfter = new PlanRow(12, "c", "c모바일", "POSTPAID", "PUBLISHED", "정보부족", "데이터 7GB", new BigDecimal("7"), null,
                null, null, "KT", "LTE", 10, null, null, 6, null, null, null, dayKst, null, dayKst, null);
        PlanRow other = post(13, "d", 10, 7, 16500, null, "LTE");

        SnsDraftBuilder.Draft d = SnsDraftBuilder.changes(List.of(fresh, dropped, noAfter, other), LocalDate.of(2026, 12, 11),
                LocalDate.of(2026, 12, 12));
        assertNotNull(d);
        assertEquals(List.of(11L, 10L), d.slides().stream().map(SnsDraftBuilder.Slide::planId).toList());
        assertEquals("가격 인하 · 이전 월 15,000원", d.slides().get(0).badge());
        assertEquals("새로 나왔어요", d.slides().get(1).badge());
        assertEquals(1, d.excluded().size());
        assertEquals(12L, d.excluded().get(0).planId());
        assertEquals("새로 나오고 가격 내린 알뜰폰 요금제", d.title());
        assertTrue(d.caption().contains("[가격 인하] b모바일 내린요금제: 월 9,900원"));
        assertTrue(d.caption().contains("[신규] a모바일 새요금제: 월 0원 (7개월간, 이후 월 24,200원)"));

        assertNull(SnsDraftBuilder.changes(List.of(other), LocalDate.of(2026, 12, 11), LocalDate.of(2026, 12, 12)));
    }

    @Test
    void oneCompanyDoesNotFillAllCards() {
        SnsDraftBuilder.Slide a1 = new SnsDraftBuilder.Slide(1, "A", "a1", "", "", "", null, null);
        SnsDraftBuilder.Slide a2 = new SnsDraftBuilder.Slide(2, "A", "a2", "", "", "", null, null);
        SnsDraftBuilder.Slide a3 = new SnsDraftBuilder.Slide(3, "A", "a3", "", "", "", null, null);
        SnsDraftBuilder.Slide b1 = new SnsDraftBuilder.Slide(4, "B", "b1", "", "", "", null, null);
        SnsDraftBuilder.Slide c1 = new SnsDraftBuilder.Slide(5, "C", "c1", "", "", "", null, null);
        assertEquals(List.of(a1, b1, c1, a2, a3), SnsDraftBuilder.alternatePartners(List.of(a1, a2, a3, b1, c1)));
    }

    @Test
    void prepaidMentionsChargeServicesWithApprovedWording() {
        List<PlanRow> plans = List.of(prepaid(1, "a", 36000, 30), prepaid(2, "a", 39000, 30), prepaid(3, "b", 36300, 30));
        SnsDraftBuilder.Draft d = SnsDraftBuilder.prepaid(plans, LocalDate.of(2026, 12, 17));
        assertNotNull(d);
        assertEquals(2, d.slides().size());
        assertTrue(d.caption().contains("선불충전은 im010과 함께 하는 thepay · 010pay에서 할 수 있어요."));
        assertEquals("/prepaid", d.linkPath());
    }

    @Test
    void seasonShowsEveryPartnerOfTheTabUpToSevenAndKeysByMonth() {
        // 영상많이: 할인 8개월 미만 · QoS 3Mbps 이상 · 1~2만원대. 제휴사 9곳 → 7개 + 외 2개
        List<PlanRow> plans = new java.util.ArrayList<>();
        long id = 1;
        for (String partner : List.of("a", "b", "c", "d", "e", "f", "g", "h", "i")) {
            plans.add(post(id++, partner, 15000, 7, 50000, "5Mbps", "LTE"));
            plans.add(post(id++, partner, 9000, 7, 50000, "5Mbps", "LTE"));       // 1만원 미만 → 영상많이 아님
            plans.add(post(id++, partner, 18000, 24, 30000, "3Mbps", "LTE"));     // 오래오래
        }
        LocalDate day = LocalDate.of(2026, 12, 16);
        SnsDraftBuilder.Draft d = SnsDraftBuilder.season(SnsDraftBuilder.SeasonTheme.XMAS_SANTA, SnsDraftBuilder.SeasonTab.VIDEO,
                plans, day);
        assertNotNull(d);
        assertEquals("SEASON", d.kind());
        assertEquals("XMAS_SANTA", d.theme());
        assertEquals("SEASON:XMAS_SANTA:VIDEO:2026-12", d.sourceKey());
        assertEquals("im010 산타가 골라 온 \"영상많이\" 요금제", d.title());
        assertEquals(7, d.slides().size());
        assertEquals(2, d.moreCount());
        assertEquals(7, d.slides().stream().map(SnsDraftBuilder.Slide::partnerName).distinct().count());
        assertTrue(d.slides().stream().allMatch(s -> s.priceMain().equals("월 15,000원")));
        assertEquals("광고", d.hashtags().get(0));
        assertEquals("/weekly", d.linkPath());
        assertTrue(d.caption().contains("가격은 2026년 12월 16일 기준"));
        assertTrue(d.caption().contains("외 2개 요금제"));
        assertTrue(d.title().length() <= 40);

        SnsDraftBuilder.Draft tree = SnsDraftBuilder.season(SnsDraftBuilder.SeasonTheme.XMAS_TREE, SnsDraftBuilder.SeasonTab.LONG,
                plans, day);
        assertEquals("할인이 오래오래 이어지는 요금제 트리", tree.title());
        assertTrue(tree.slides().stream().allMatch(s -> "24개월간, 이후 월 30,000원".equals(s.priceNote())));
    }

    @Test
    void seasonPrepaidCarriesChargeGuideAndOtherKindsHaveNoTheme() {
        List<PlanRow> plans = List.of(prepaid(1, "a", 36000, 30), prepaid(2, "b", 33000, 30), prepaid(3, "b", 30000, 30),
                post(4, "a", 500, 7, 16500, null, "LTE"));
        SnsDraftBuilder.Draft d = SnsDraftBuilder.season(SnsDraftBuilder.SeasonTheme.XMAS_TREE, SnsDraftBuilder.SeasonTab.PREPAID,
                plans, LocalDate.of(2026, 12, 21));
        assertEquals(2, d.slides().size());
        assertEquals("/prepaid", d.linkPath());
        assertTrue(d.caption().contains("선불충전은 im010과 함께 하는 thepay · 010pay에서 할 수 있어요."));
        assertEquals("sns_xmas_tree_prepaid_202612", d.campaign());
        assertNull(SnsDraftBuilder.prepaid(plans, LocalDate.of(2026, 12, 17)).theme());
        assertNull(SnsDraftBuilder.season(SnsDraftBuilder.SeasonTheme.XMAS_TREE, SnsDraftBuilder.SeasonTab.LONG, plans,
                LocalDate.of(2026, 12, 21)));
    }
}
