package kr.co.im010.core.row;

import java.time.OffsetDateTime;

/** rss.xml 용 알뜰AI 글 한 줄 (고객에게 보이는 글만). aiSummary 는 "AI 3줄 요약"을 줄바꿈으로 이은 것. */
public record AiFeedRow(
        long id,
        String slug,
        String title,
        String categoryName,
        String categorySlug,
        String cardSummary,
        String seoDescription,
        String aiSummary,
        String thumbnailUrl,
        OffsetDateTime publishAt
) {
}
