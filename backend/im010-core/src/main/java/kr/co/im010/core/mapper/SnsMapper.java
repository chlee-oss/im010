package kr.co.im010.core.mapper;

import java.time.LocalDate;
import java.util.List;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import kr.co.im010.core.row.SnsContentRow;

/**
 * SNS 콘텐츠 (CT-03). 상태: PENDING 승인 대기 · APPROVED 승인 · REJECTED 반려.
 * 배열 값(해시태그 · 카드 주소 · 게시 채널)은 '|' 로 이어서 주고받는다.
 */
@Mapper
public interface SnsMapper {

    /** 초안 저장. 같은 source_key 가 승인 대기 · 승인 상태로 있으면 저장하지 않고 null */
    Long insertDraft(@Param("kind") String kind, @Param("sourceKey") String sourceKey, @Param("title") String title,
                     @Param("subtitle") String subtitle, @Param("basisDate") LocalDate basisDate,
                     @Param("slidesJson") String slidesJson, @Param("excludedJson") String excludedJson,
                     @Param("moreCount") int moreCount, @Param("caption") String caption, @Param("hashtags") String hashtags,
                     @Param("linkPath") String linkPath, @Param("campaign") String campaign, @Param("theme") String theme,
                     @Param("by") String by);

    List<SnsContentRow> findContents(@Param("kind") String kind, @Param("status") String status,
                                     @Param("limit") int limit, @Param("offset") int offset);

    int countContents(@Param("kind") String kind, @Param("status") String status);

    SnsContentRow findContent(@Param("id") long id);

    int countByStatus(@Param("status") String status);

    /** 문구 수정 (승인 대기일 때만) */
    int updateText(@Param("id") long id, @Param("title") String title, @Param("subtitle") String subtitle,
                   @Param("caption") String caption, @Param("hashtags") String hashtags, @Param("by") String by);

    /** 승인: 올린 카드 · 영상 주소를 함께 저장 (승인 대기일 때만) */
    int approve(@Param("id") long id, @Param("cardUrls") String cardUrls, @Param("videoUrl") String videoUrl,
                @Param("by") String by);

    /** 반려 (승인 대기일 때만) */
    int reject(@Param("id") long id, @Param("reason") String reason, @Param("by") String by);

    /** 게시 완료 채널 표시 (승인된 콘텐츠만) */
    int updatePosted(@Param("id") long id, @Param("channels") String channels, @Param("by") String by);
}
