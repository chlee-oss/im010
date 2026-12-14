package kr.co.im010.core.sns;

import java.text.NumberFormat;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import kr.co.im010.core.row.PlanRow;

/**
 * SNS 콘텐츠 초안 만들기 (1단계). 게시 중 요금제 데이터만 쓰고, 문구는 정해진 틀로 만든다 (지어낸 내용 없음).
 * <ul>
 *   <li>WEEKLY 이번 주 추천 (월요일): 고객 화면 "금주의 요금" 탭 규칙(frontend/web/src/lib/weeklyTabs.js)을 주마다 돌아가며 하나 써서
 *       제휴사마다 1개 → 최대 3개</li>
 *   <li>CHANGES 새 요금제 · 가격 인하 (매일): 전날(한국 날짜) 처음 게시됐거나 월 요금이 내려간 요금제 → 가격 인하 먼저, 제휴사를 번갈아 최대 3개</li>
 *   <li>PREPAID 선불폰 (목요일): 선불 요금제를 제휴사마다 1개 → 최대 3개</li>
 *   <li>SEASON 시즌 (백오피스에서 만들 때만): 테마(크리스마스 산타 · 트리) + 금주의 요금 탭 하나의 요금제를 모두 (최대 7개)</li>
 * </ul>
 * 가격 문구 규칙: 할인 기간이 있으면 반드시 "N개월간, 이후 월 ○원"을 붙인다. 할인 후 요금을 모르는 요금제는 빼고 이유를 남긴다.
 * 같은 날짜로 다시 부르면 같은 결과가 나온다 (섞는 순서를 날짜로 정함).
 */
public final class SnsDraftBuilder {

    public static final int MAX_SLIDES = 3;
    public static final ZoneId KST = ZoneId.of("Asia/Seoul");
    /** 연결 페이지 */
    public static final String LINK_WEEKLY = "/weekly";
    public static final String LINK_CHANGES = "/new";
    public static final String LINK_PREPAID = "/prepaid";
    /** 선불 충전 안내 (표기 규칙: "im010과 함께 하는 thepay · 010pay" 만 쓴다) */
    public static final String PREPAID_CHARGE_TEXT = "선불충전은 im010과 함께 하는 thepay · 010pay에서 할 수 있어요.";

    private static final String PREPAID_INTRO = "약정 없이 충전해서 쓰는 선불폰 요금제를 제휴사마다 하나씩 골랐어요.";
    private static final DateTimeFormatter BASIS = DateTimeFormatter.ofPattern("yyyy년 M월 d일", Locale.KOREAN);
    private static final DateTimeFormatter MONTH_DAY = DateTimeFormatter.ofPattern("M월 d일", Locale.KOREAN);
    private static final DateTimeFormatter COMPACT = DateTimeFormatter.BASIC_ISO_DATE;
    private static final Pattern QOS = Pattern.compile("(\\d+(?:\\.\\d+)?)\\s*([MK])bps", Pattern.CASE_INSENSITIVE);

    /** 카드 한 장 (요금제 하나) */
    public record Slide(long planId, String partnerName, String planName, String spec, String line, String priceMain,
                        String priceNote, String badge) {
    }

    /** 초안에서 뺀 요금제와 이유 (승인 화면에 보여 준다) */
    public record Excluded(long planId, String label, String reason) {
    }

    public record Draft(String kind, String sourceKey, String title, String subtitle, LocalDate basisDate, List<Slide> slides,
                        List<Excluded> excluded, int moreCount, String caption, List<String> hashtags, String linkPath,
                        String campaign, String theme) {
    }

    private SnsDraftBuilder() {
    }

    // ---------- 이번 주 추천 ----------

    /** 금주의 요금 탭 (고객 화면 weeklyTabs.js 와 같은 규칙) */
    enum WeeklyTab {
        VIDEO("영상 많이 보는 분께", "데이터를 다 쓴 뒤에도 빠른 속도로 계속 쓰는 요금제를 제휴사마다 하나씩 골랐어요.",
                p -> (p.discountMonths() == null || p.discountMonths() < 8) && qos(p) >= 3 && Set.of(1, 2).contains(manwon(p)),
                p -> List.of(is5G(p) ? 0 : 1, qos(p) >= 5 ? 0 : 1, manwon(p) == 1 ? 0 : 1)),
        LONG("할인을 오래 받고 싶은 분께", "할인이 24개월 이상 이어지는 요금제를 제휴사마다 하나씩 골랐어요.",
                p -> p.discountMonths() != null && p.discountMonths() >= 24 && qos(p) >= 3 && Set.of(1, 2, 3).contains(manwon(p)),
                p -> List.of(is5G(p) ? 0 : 1, manwon(p))),
        CALL("통화를 많이 하는 분께", "통화를 기본 제공하는 요금제를 제휴사마다 하나씩 골랐어요.",
                p -> p.voiceText() != null && Pattern.compile("무제한|기본\\s*제공").matcher(p.voiceText()).find(),
                p -> List.of(is5G(p) ? 0 : 1)),
        SAVE("요금을 아끼고 싶은 분께", "지금 월 1,000원이 안 되는 요금제를 제휴사마다 하나씩 골랐어요.",
                p -> p.monthlyPrice() != null && p.monthlyPrice() < 1000,
                p -> List.of(is5G(p) ? 0 : 1));

        final String subtitle;
        final String intro;
        final Predicate<PlanRow> ok;
        final Function<PlanRow, List<Integer>> rank;

        WeeklyTab(String subtitle, String intro, Predicate<PlanRow> ok, Function<PlanRow, List<Integer>> rank) {
            this.subtitle = subtitle;
            this.intro = intro;
            this.ok = ok;
            this.rank = rank;
        }
    }

    /** 이번 주 추천. 주마다 탭을 돌아가며 쓰고, 고를 요금제가 없는 탭은 건너뛴다. 하나도 없으면 null */
    public static Draft weekly(List<PlanRow> plans, LocalDate today) {
        LocalDate monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        WeeklyTab[] tabs = WeeklyTab.values();
        int start = (int) Math.floorMod(monday.toEpochDay() / 7, tabs.length);
        for (int i = 0; i < tabs.length; i++) {
            WeeklyTab tab = tabs[(start + i) % tabs.length];
            Picked picked = pickTab(tab, plans, new Random(monday.toEpochDay()));
            if (picked.slides.isEmpty()) {
                continue;
            }
            List<Slide> slides = picked.slides.stream().map(p -> slide(p, null)).toList();
            List<Slide> shown = slides.subList(0, Math.min(MAX_SLIDES, slides.size()));
            int more = slides.size() - shown.size();
            String caption = "이번 주 im010 추천 알뜰폰 요금제예요. " + tab.intro + "\n\n" + lines(shown, false) + moreLine(more)
                    + "\n" + basisLine(today);
            return new Draft("WEEKLY", "WEEKLY:" + monday, "이번 주 알뜰폰 추천 요금제 " + shown.size(), tab.subtitle, today,
                    shown, picked.excluded, more, caption, List.of("광고", "알뜰폰", "알뜰폰요금제", "요금제추천", "im010"),
                    LINK_WEEKLY, "sns_weekly_" + monday.format(COMPACT), null);
        }
        return null;
    }

    // ---------- 새 요금제 · 가격 인하 ----------

    /** day(한국 날짜) 하루 동안 처음 게시됐거나 월 요금이 내려간 요금제. 없으면 null. 기준일은 만드는 날(today) */
    public static Draft changes(List<PlanRow> plans, LocalDate day, LocalDate today) {
        OffsetDateTime from = day.atStartOfDay(KST).toOffsetDateTime();
        OffsetDateTime to = day.plusDays(1).atStartOfDay(KST).toOffsetDateTime();
        Predicate<OffsetDateTime> inDay = t -> t != null && !t.isBefore(from) && t.isBefore(to);

        List<PlanRow> dropped = plans.stream()
                .filter(p -> p.prevMonthlyPrice() != null && p.monthlyPrice() != null && p.monthlyPrice() < p.prevMonthlyPrice()
                        && inDay.test(p.publishedAt()))
                .sorted(Comparator.comparingInt((PlanRow p) -> p.monthlyPrice() - p.prevMonthlyPrice()).thenComparingLong(PlanRow::id))
                .toList();
        List<PlanRow> fresh = plans.stream().filter(p -> inDay.test(p.firstPublishedAt()))
                .sorted(Comparator.comparing(PlanRow::firstPublishedAt).reversed().thenComparingLong(PlanRow::id)).toList();

        Map<Long, String> badges = new LinkedHashMap<>();
        Map<Long, PlanRow> rows = new LinkedHashMap<>();
        for (PlanRow p : dropped) {
            rows.putIfAbsent(p.id(), p);
            badges.putIfAbsent(p.id(), "가격 인하 · 이전 월 " + won(p.prevMonthlyPrice()) + "원");
        }
        for (PlanRow p : fresh) {
            rows.putIfAbsent(p.id(), p);
            badges.putIfAbsent(p.id(), "새로 나왔어요");
        }
        List<Slide> slides = new ArrayList<>();
        List<Excluded> excluded = new ArrayList<>();
        for (PlanRow p : rows.values()) {
            String reason = excludeReason(p);
            if (reason != null) {
                excluded.add(new Excluded(p.id(), label(p), reason));
            } else {
                slides.add(slide(p, badges.get(p.id())));
            }
        }
        if (slides.isEmpty()) {
            return null;
        }
        slides = alternatePartners(slides);
        List<Slide> shown = slides.subList(0, Math.min(MAX_SLIDES, slides.size()));
        int more = slides.size() - shown.size();
        boolean anyDrop = slides.stream().anyMatch(s -> s.badge().startsWith("가격"));
        boolean anyNew = slides.stream().anyMatch(s -> !s.badge().startsWith("가격"));
        String what = anyDrop && anyNew ? "새로 나오고 가격 내린" : anyDrop ? "가격 내린" : "새로 나온";
        String caption = day.format(MONTH_DAY) + " im010에 " + what + " 알뜰폰 요금제를 알려 드려요.\n\n" + lines(shown, true)
                + moreLine(more) + "\n" + basisLine(today);
        return new Draft("CHANGES", "CHANGES:" + day, what + " 알뜰폰 요금제", day.format(MONTH_DAY) + " 소식", today, shown,
                excluded, more, caption, List.of("광고", "알뜰폰", "알뜰폰요금제", "신규요금제", "요금제추천", "im010"),
                LINK_CHANGES, "sns_changes_" + day.format(COMPACT), null);
    }

    // ---------- 선불폰 ----------

    /** 선불 요금제를 제휴사마다 1개 (제휴사 안에서는 날짜로 정한 순서로 하나). 없으면 null */
    public static Draft prepaid(List<PlanRow> plans, LocalDate today) {
        Picked picked = pickPrepaid(plans, new Random(today.toEpochDay()));
        if (picked.slides.isEmpty()) {
            return null;
        }
        List<Slide> slides = picked.slides.stream().map(p -> slide(p, null)).toList();
        List<Slide> shown = slides.subList(0, Math.min(MAX_SLIDES, slides.size()));
        int more = slides.size() - shown.size();
        String caption = PREPAID_INTRO + "\n\n" + lines(shown, false) + moreLine(more)
                + "\n" + PREPAID_CHARGE_TEXT + "\n" + basisLine(today);
        return new Draft("PREPAID", "PREPAID:" + today, "약정 없는 선불폰 요금제 " + shown.size(), "충전해서 쓰는 선불 알뜰폰", today,
                shown, picked.excluded, more, caption,
                List.of("광고", "선불폰", "선불요금제", "선불충전", "알뜰폰", "thepay", "010pay", "im010"),
                LINK_PREPAID, "sns_prepaid_" + today.format(COMPACT), null);
    }

    // ---------- 시즌 (테마 그림을 입힌 콘텐츠) ----------

    /** 시즌 테마. 그림은 백오피스 렌더러(frontend/admin/src/lib/snsTheme.ts)가 테마 값으로 그린다 */
    public enum SeasonTheme {
        XMAS_SANTA("im010 산타가 골라 온 요금제예요."),
        XMAS_TREE("크리스마스 트리에 요금제를 하나씩 달아 봤어요.");

        final String intro;

        SeasonTheme(String intro) {
            this.intro = intro;
        }
    }

    /** 시즌 콘텐츠에 쓰는 금주의 요금 탭 (고객 화면 탭 이름 그대로) */
    public enum SeasonTab {
        VIDEO("영상많이", "데이터를 다 써도 빠르게 쓰는 요금제", "영상많이 요금제 트리"),
        LONG("오래오래", "할인이 24개월 이상 이어지는 요금제", "할인이 오래오래 이어지는 요금제 트리"),
        PREPAID("선불은어때", "약정 없이 충전해서 쓰는 요금제", "선불은 어때요? 선불 요금제 트리");

        final String label;
        final String subtitle;
        final String treeTitle;

        SeasonTab(String label, String subtitle, String treeTitle) {
            this.label = label;
            this.subtitle = subtitle;
            this.treeTitle = treeTitle;
        }
    }

    /** 시즌 콘텐츠 카드 수 한도 (표지 · 선불 안내 · 마무리를 더해 카드 10장 이하) */
    public static final int MAX_SEASON_SLIDES = 7;

    /**
     * 시즌 콘텐츠: 금주의 요금 탭(영상많이 · 오래오래 · 선불은어때) 규칙으로 제휴사마다 1개씩 모두 (최대 7개).
     * 제휴사 순서와 선불 요금제는 만드는 날짜로 섞는다. 같은 달 · 같은 테마 · 같은 탭은 한 건. 고를 요금제가 없으면 null
     */
    public static Draft season(SeasonTheme theme, SeasonTab tab, List<PlanRow> plans, LocalDate today) {
        Random random = new Random(today.toEpochDay());
        Picked picked = switch (tab) {
            case VIDEO -> pickTab(WeeklyTab.VIDEO, plans, random);
            case LONG -> pickTab(WeeklyTab.LONG, plans, random);
            case PREPAID -> pickPrepaid(plans, random);
        };
        if (picked.slides.isEmpty()) {
            return null;
        }
        boolean prepaid = tab == SeasonTab.PREPAID;
        List<Slide> slides = picked.slides.stream().map(p -> slide(p, null)).toList();
        List<Slide> shown = slides.subList(0, Math.min(MAX_SEASON_SLIDES, slides.size()));
        int more = slides.size() - shown.size();
        String intro = prepaid ? PREPAID_INTRO : tab == SeasonTab.VIDEO ? WeeklyTab.VIDEO.intro : WeeklyTab.LONG.intro;
        String caption = theme.intro + " " + intro + "\n\n" + lines(shown, false) + moreLine(more) + "\n"
                + (prepaid ? PREPAID_CHARGE_TEXT + "\n" : "") + basisLine(today);
        String title = theme == SeasonTheme.XMAS_SANTA ? "im010 산타가 골라 온 \"" + tab.label + "\" 요금제" : tab.treeTitle;
        List<String> tags = prepaid
                ? List.of("광고", "선불폰", "선불요금제", "선불충전", "알뜰폰", "크리스마스", "thepay", "010pay", "im010")
                : List.of("광고", "알뜰폰", "알뜰폰요금제", "요금제추천", "크리스마스", "im010");
        String month = today.format(DateTimeFormatter.ofPattern("yyyy-MM"));
        String campaign = "sns_" + theme.name().toLowerCase(Locale.ROOT) + "_" + tab.name().toLowerCase(Locale.ROOT) + "_"
                + month.replace("-", "");
        return new Draft("SEASON", "SEASON:" + theme.name() + ":" + tab.name() + ":" + month, title, tab.subtitle, today, shown,
                picked.excluded, more, caption, tags, prepaid ? LINK_PREPAID : LINK_WEEKLY, campaign, theme.name());
    }

    // ---------- 카드 문구 ----------

    /** 카드 문구를 만들 수 없는 이유 (만들 수 있으면 null) */
    public static String excludeReason(PlanRow p) {
        if ("PREPAID".equals(p.planType())) {
            return p.chargePrice() == null ? "충전 금액 정보가 없어요" : null;
        }
        if (p.monthlyPrice() == null) {
            return "월 요금 정보가 없어요";
        }
        if (p.discountMonths() != null && p.discountMonths() > 0 && p.priceAfterDiscount() == null) {
            return "할인 기간 뒤 요금 정보가 없어요";
        }
        return null;
    }

    /** 요금제 한 장. excludeReason 이 null 인 요금제만 */
    public static Slide slide(PlanRow p, String badge) {
        return new Slide(p.id(), p.partnerName(), p.name(), spec(p), line(p), priceMain(p), priceNote(p), badge);
    }

    /** 큰 가격: "월 10원" · "충전 36,000원" */
    public static String priceMain(PlanRow p) {
        if ("PREPAID".equals(p.planType())) {
            return "충전 " + won(p.chargePrice()) + "원";
        }
        return "월 " + won(p.monthlyPrice()) + "원";
    }

    /** 가격 설명: "7개월간, 이후 월 24,200원" · "30일 사용" · 없으면 null */
    public static String priceNote(PlanRow p) {
        if ("PREPAID".equals(p.planType())) {
            return p.validDays() == null ? null : p.validDays() + "일 사용";
        }
        if (p.discountMonths() != null && p.discountMonths() > 0 && p.priceAfterDiscount() != null) {
            return p.discountMonths() + "개월간, 이후 월 " + won(p.priceAfterDiscount()) + "원";
        }
        return null;
    }

    /** "데이터 7GB + 1Mbps" · "데이터 무제한" */
    static String spec(PlanRow p) {
        String data = p.dataText() == null ? "" : p.dataText().replaceFirst("^(데이터|선불)\\s*", "").trim();
        if (p.dataGb() == null && data.isEmpty()) {
            data = "무제한";
        }
        Matcher q = QOS.matcher(p.qosText() == null ? "" : p.qosText());
        if (q.find() && !data.toLowerCase(Locale.ROOT).contains("bps")) {
            data = data + " + " + q.group(0).replaceAll("\\s+", "");
        }
        return "데이터 " + data;
    }

    /** "KT LTE · 통화 기본 제공 · 문자 기본 제공" */
    static String line(PlanRow p) {
        List<String> parts = new ArrayList<>();
        String net = networkLabel(p.network());
        String head = ((net == null ? "" : net) + " " + (p.generation() == null ? "" : p.generation())).trim();
        if (!head.isEmpty()) {
            parts.add(head);
        }
        if (p.voiceText() != null && !p.voiceText().isBlank()) {
            parts.add("통화 " + p.voiceText().trim());
        }
        if (p.smsText() != null && !p.smsText().isBlank()) {
            parts.add("문자 " + p.smsText().trim());
        }
        return String.join(" · ", parts);
    }

    static String networkLabel(String network) {
        if (network == null) {
            return null;
        }
        return "LGU".equals(network) ? "LG U+" : network;
    }

    static String won(Integer n) {
        return n == null ? "-" : NumberFormat.getIntegerInstance(Locale.KOREA).format(n);
    }

    static String label(PlanRow p) {
        return p.partnerName() + " · " + p.name();
    }

    /** 캡션 요금제 줄: "• 제휴사 요금제: 월 10원 (7개월간, 이후 월 24,200원)" */
    static String lines(List<Slide> slides, boolean withBadge) {
        StringBuilder sb = new StringBuilder();
        for (Slide s : slides) {
            sb.append("• ");
            if (withBadge && s.badge() != null) {
                sb.append('[').append(s.badge().startsWith("가격") ? "가격 인하" : "신규").append("] ");
            }
            sb.append(s.partnerName()).append(' ').append(s.planName()).append(": ").append(s.priceMain());
            if (s.priceNote() != null) {
                sb.append(" (").append(s.priceNote()).append(')');
            }
            sb.append('\n');
        }
        return sb.toString();
    }

    static String moreLine(int more) {
        return more > 0 ? "외 " + more + "개 요금제는 im010에서 볼 수 있어요.\n" : "";
    }

    static String basisLine(LocalDate basis) {
        return "가격은 " + basis.format(BASIS) + " 기준이며, 제휴사 사정에 따라 바뀔 수 있어요.";
    }

    // ---------- 고르기 ----------

    private record Picked(List<PlanRow> slides, List<Excluded> excluded) {
    }

    /** 금주의 요금 탭 하나: 후불 중 탭 조건에 맞는 요금제를 제휴사마다 탭 우선순위 → 월 요금 → 번호 순으로 1개 */
    private static Picked pickTab(WeeklyTab tab, List<PlanRow> plans, Random random) {
        List<PlanRow> pool = plans.stream().filter(p -> "POSTPAID".equals(p.planType()) && tab.ok.test(p)).toList();
        Comparator<PlanRow> order = Comparator.<PlanRow, List<Integer>>comparing(tab.rank, SnsDraftBuilder::compareLists)
                .thenComparing(SnsDraftBuilder::priceOf).thenComparingLong(PlanRow::id);
        return onePerPartner(pool, order, random);
    }

    /** 선불 요금제를 제휴사마다 1개 (제휴사 안에서도 무작위 — 고객 화면 "선불은어때"와 같음) */
    private static Picked pickPrepaid(List<PlanRow> plans, Random random) {
        List<PlanRow> pool = new ArrayList<>(plans.stream().filter(p -> "PREPAID".equals(p.planType()))
                .sorted(Comparator.comparingLong(PlanRow::id)).toList());
        Collections.shuffle(pool, random);
        return onePerPartner(pool, (a, b) -> 0, random);
    }

    /**
     * 제휴사마다 order 첫 번째 요금제 하나 (카드 문구를 못 만드는 요금제는 이유를 남기고 다음 요금제). 제휴사 순서는 random 으로 섞는다.
     */
    private static Picked onePerPartner(List<PlanRow> pool, Comparator<PlanRow> order, Random random) {
        Map<String, List<PlanRow>> byPartner = new TreeMap<>();
        for (PlanRow p : pool) {
            byPartner.computeIfAbsent(p.partnerCode(), k -> new ArrayList<>()).add(p);
        }
        List<PlanRow> out = new ArrayList<>();
        Set<Excluded> excluded = new LinkedHashSet<>();
        for (List<PlanRow> own : byPartner.values()) {
            List<PlanRow> sorted = new ArrayList<>(own);
            sorted.sort(order);
            for (PlanRow p : sorted) {
                String reason = excludeReason(p);
                if (reason == null) {
                    out.add(p);
                    break;
                }
                excluded.add(new Excluded(p.id(), label(p), reason));
            }
        }
        Collections.shuffle(out, random);
        return new Picked(out, List.copyOf(excluded));
    }

    /**
     * 한 제휴사가 카드를 다 차지하지 않게 제휴사를 번갈아 놓는다 (제휴사 중립). 각 제휴사 안의 순서와
     * 제휴사가 처음 나온 순서(가격 인하 먼저)는 그대로 둔다.
     */
    static List<Slide> alternatePartners(List<Slide> slides) {
        Map<String, List<Slide>> byPartner = new LinkedHashMap<>();
        for (Slide s : slides) {
            byPartner.computeIfAbsent(s.partnerName(), k -> new ArrayList<>()).add(s);
        }
        List<Slide> out = new ArrayList<>();
        for (int round = 0; out.size() < slides.size(); round++) {
            for (List<Slide> own : byPartner.values()) {
                if (round < own.size()) {
                    out.add(own.get(round));
                }
            }
        }
        return out;
    }

    private static int compareLists(List<Integer> a, List<Integer> b) {
        for (int i = 0; i < Math.max(a.size(), b.size()); i++) {
            int x = i < a.size() ? a.get(i) : 0;
            int y = i < b.size() ? b.get(i) : 0;
            if (x != y) {
                return Integer.compare(x, y);
            }
        }
        return 0;
    }

    private static int priceOf(PlanRow p) {
        return p.monthlyPrice() != null ? p.monthlyPrice() : p.chargePrice() != null ? p.chargePrice() : 0;
    }

    private static boolean is5G(PlanRow p) {
        return "5G".equals(p.generation());
    }

    /** QoS 문구 → Mbps ("5Mbps" → 5, "400Kbps" → 0.4, 없으면 0) */
    static double qos(PlanRow p) {
        Matcher m = QOS.matcher(p.qosText() == null ? "" : p.qosText());
        if (!m.find()) {
            return 0;
        }
        double v = Double.parseDouble(m.group(1));
        return m.group(2).equalsIgnoreCase("M") ? v : v / 1000;
    }

    /** 만원대: 1만원대 → 1 (1만원 미만은 0) */
    private static int manwon(PlanRow p) {
        return (p.monthlyPrice() == null ? 0 : p.monthlyPrice()) / 10000;
    }
}
