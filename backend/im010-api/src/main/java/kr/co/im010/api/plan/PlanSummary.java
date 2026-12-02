package kr.co.im010.api.plan;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.List;

import kr.co.im010.core.row.PlanRow;

/**
 * 요금제 카드 · 목록 · 계산기 결과에 쓰는 응답.
 * voice · sms · discountMonths · priceAfterDiscount 는 제휴사별 요금제 카드용, mainPick 은 메인 노출 순서 (1 · 2, 없으면 null).
 * 요금제 변화(고객 화면 NEW · 가격 인하 · /new "막 등장했어요"):
 *   firstPublishedAt = 처음 게시된 시각.
 *   priceDroppedAt · prevMonthlyPrice = 지금 게시 버전이 바로 앞 게시 버전보다 월 요금이 내려갔을 때만 (그 게시 시각 · 앞 가격), 아니면 null.
 *   며칠 동안 보여 줄지(5일, 한국 시간 05:00 기준)는 화면이 정한다.
 */
public record PlanSummary(
        long id,
        String partnerCode,
        String partnerName,
        String planType,
        String name,
        String dataText,
        boolean unlimited,
        BigDecimal dataGb,
        String network,
        String networkLabel,
        String generation,
        Integer monthlyPrice,
        Integer chargePrice,
        Integer validDays,
        String qos,
        List<String> tags,
        String voice,
        String sms,
        Integer discountMonths,
        Integer priceAfterDiscount,
        Integer mainPick,
        OffsetDateTime firstPublishedAt,
        OffsetDateTime priceDroppedAt,
        Integer prevMonthlyPrice
) {

    public static PlanSummary from(PlanRow r) {
        boolean dropped = r.monthlyPrice() != null && r.prevMonthlyPrice() != null && r.monthlyPrice() < r.prevMonthlyPrice();
        return new PlanSummary(
                r.id(), r.partnerCode(), r.partnerName(), r.planType(), r.name(), r.dataText(),
                r.dataGb() == null, r.dataGb(),
                r.network(), Network.labelOf(r.network()), r.generation(),
                r.monthlyPrice(), r.chargePrice(), r.validDays(), r.qosText(),
                splitPipe(r.tags()), r.voiceText(), r.smsText(), r.discountMonths(), r.priceAfterDiscount(), r.mainPick(),
                r.firstPublishedAt(), dropped ? r.publishedAt() : null, dropped ? r.prevMonthlyPrice() : null);
    }

    static List<String> splitPipe(String joined) {
        if (joined == null || joined.isBlank()) {
            return List.of();
        }
        return Arrays.stream(joined.split("\\|")).filter(s -> !s.isBlank()).toList();
    }
}
