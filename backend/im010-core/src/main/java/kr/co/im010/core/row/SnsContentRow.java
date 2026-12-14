package kr.co.im010.core.row;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/**
 * SNS 콘텐츠 한 건 (CT-03). hashtags · cardUrls · postedChannels 는 DB 배열을 '|' 로 이어 붙인 문자열,
 * slidesJson · excludedJson 은 SnsDraftBuilder.Slide · Excluded 목록 JSON. theme 은 시즌 콘텐츠만 (XMAS_SANTA · XMAS_TREE).
 */
public record SnsContentRow(
        long id,
        String kind,
        String sourceKey,
        String title,
        String subtitle,
        LocalDate basisDate,
        String slidesJson,
        String excludedJson,
        int moreCount,
        String caption,
        String hashtags,
        String linkPath,
        String campaign,
        String status,
        String rejectReason,
        String cardUrls,
        String videoUrl,
        String postedChannels,
        String theme,
        String createdBy,
        String updatedBy,
        String approvedBy,
        OffsetDateTime approvedAt,
        OffsetDateTime createdAt,
        OffsetDateTime updatedAt
) {
}
