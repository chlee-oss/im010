package kr.co.im010.core.sns;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import kr.co.im010.core.mapper.PlanMapper;
import kr.co.im010.core.mapper.SnsMapper;
import kr.co.im010.core.row.PlanRow;
import tools.jackson.databind.json.JsonMapper;

/**
 * SNS 초안 만들고 저장하기. 배치(매일 07:00)와 백오피스 "지금 만들기"가 같이 쓴다.
 * 이번 주 추천은 월요일, 선불폰은 목요일, 새 요금제 · 가격 인하는 매일(전날 변동) 만든다. 시즌은 백오피스에서만 만든다.
 * 같은 주제(source_key)가 승인 대기 · 승인 상태로 있으면 다시 만들지 않는다 (반려한 주제는 다시 만들 수 있다).
 */
public final class SnsDrafts {

    public static final List<String> KINDS = List.of("WEEKLY", "CHANGES", "PREPAID", "SEASON");
    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** 한 종류의 결과: id 가 있으면 새로 만든 초안, 없으면 message 가 이유 */
    public record Result(String kind, Long id, String message) {
    }

    private SnsDrafts() {
    }

    /** 오늘 만들 차례인 초안 모두 (배치) */
    public static List<Result> runDaily(PlanMapper plans, SnsMapper sns, LocalDate today, String by) {
        List<Result> out = new ArrayList<>();
        if (today.getDayOfWeek() == DayOfWeek.MONDAY) {
            out.add(run("WEEKLY", plans, sns, today, by));
        }
        out.add(run("CHANGES", plans, sns, today, by));
        if (today.getDayOfWeek() == DayOfWeek.THURSDAY) {
            out.add(run("PREPAID", plans, sns, today, by));
        }
        return out;
    }

    /** 한 종류를 지금 만든다 (요일과 상관없이 — 백오피스 "지금 만들기") */
    public static Result run(String kind, PlanMapper plans, SnsMapper sns, LocalDate today, String by) {
        List<PlanRow> all = new ArrayList<>(plans.findPublished("POSTPAID", null));
        all.addAll(plans.findPublished("PREPAID", null));
        SnsDraftBuilder.Draft draft = switch (kind) {
            case "WEEKLY" -> SnsDraftBuilder.weekly(all, today);
            case "CHANGES" -> SnsDraftBuilder.changes(all, today.minusDays(1), today);
            case "PREPAID" -> SnsDraftBuilder.prepaid(all, today);
            default -> throw new IllegalArgumentException("모르는 종류: " + kind);
        };
        if (draft == null) {
            return new Result(kind, null, "CHANGES".equals(kind) ? "어제 새로 나오거나 가격이 내린 요금제가 없어요" : "고를 요금제가 없어요");
        }
        Long id = save(sns, draft, by);
        return id == null ? new Result(kind, null, "같은 주제의 초안이 이미 승인 대기 중이거나 승인됐어요 (" + draft.sourceKey() + ")")
                : new Result(kind, id, null);
    }

    /** 시즌 콘텐츠를 지금 만든다 (백오피스 "지금 만들기"에서 테마 · 탭을 골라서만) */
    public static Result runSeason(SnsDraftBuilder.SeasonTheme theme, SnsDraftBuilder.SeasonTab tab, PlanMapper plans,
                                   SnsMapper sns, LocalDate today, String by) {
        List<PlanRow> all = new ArrayList<>(plans.findPublished("POSTPAID", null));
        all.addAll(plans.findPublished("PREPAID", null));
        SnsDraftBuilder.Draft draft = SnsDraftBuilder.season(theme, tab, all, today);
        if (draft == null) {
            return new Result("SEASON", null, "고를 요금제가 없어요");
        }
        Long id = save(sns, draft, by);
        return id == null
                ? new Result("SEASON", null, "같은 달 · 같은 테마 · 같은 탭의 초안이 이미 승인 대기 중이거나 승인됐어요 (" + draft.sourceKey() + ")")
                : new Result("SEASON", id, null);
    }

    static Long save(SnsMapper sns, SnsDraftBuilder.Draft d, String by) {
        return sns.insertDraft(d.kind(), d.sourceKey(), d.title(), d.subtitle(), d.basisDate(), JSON.writeValueAsString(d.slides()),
                JSON.writeValueAsString(d.excluded()), d.moreCount(), d.caption(), String.join("|", d.hashtags()), d.linkPath(),
                d.campaign(), d.theme(), by);
    }
}
