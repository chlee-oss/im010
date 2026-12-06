package kr.co.im010.core.mapper;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import kr.co.im010.core.row.CollectUrlRow;
import kr.co.im010.core.row.CrawlRunAdminRow;
import kr.co.im010.core.row.PartnerAdminRow;
import kr.co.im010.core.row.PartnerTabRow;
import kr.co.im010.core.row.PartnerUsageRow;

/** 제휴사관리(PA-01: 제휴사 · 수집 URL · 사이트 탭) · 스케줄관리(BA-01: 스케줄 · 즉시 실행 · 실행 이력). */
@Mapper
public interface PartnerAdminMapper {

    List<PartnerAdminRow> findPartners();

    /** 삭제 표시된 제휴사는 찾지 않는다. */
    PartnerAdminRow findPartner(@Param("code") String code);

    /** 삭제 표시된 제휴사 코드까지 (코드는 다시 쓸 수 없다) */
    boolean existsCode(@Param("code") String code);

    PartnerUsageRow findUsage(@Param("code") String code);

    void deleteJobs(@Param("code") String code, @Param("queuedOnly") boolean queuedOnly);

    void deleteTabs(@Param("code") String code);

    void deleteUrls(@Param("code") String code);

    void deleteSchedule(@Param("code") String code);

    void deletePartner(@Param("code") String code);

    /** 이력이 있는 제휴사: 행은 남기고 삭제 표시 · 비노출 */
    void markDeleted(@Param("code") String code, @Param("by") String by);

    void disableSchedule(@Param("code") String code);

    void insertPartner(@Param("code") String code, @Param("name") String name, @Param("chipBg") String chipBg,
                       @Param("chipFg") String chipFg, @Param("homepageUrl") String homepageUrl,
                       @Param("exposed") boolean exposed, @Param("sortOrder") int sortOrder);

    /** 로고 바꾸기 · 지우기 (logoUrl null) */
    int updateLogo(@Param("code") String code, @Param("logoUrl") String logoUrl);

    int updatePartner(@Param("code") String code, @Param("name") String name, @Param("chipBg") String chipBg,
                      @Param("chipFg") String chipFg, @Param("homepageUrl") String homepageUrl,
                      @Param("exposed") boolean exposed, @Param("sortOrder") int sortOrder);

    List<CollectUrlRow> findUrls(@Param("partnerCode") String partnerCode);

    CollectUrlRow findUrl(@Param("id") long id);

    /** 같은 URL 이 이미 등록돼 있는지: 같은 유형, 또는 후불 ↔ 선불 사이 (3.1) */
    CollectUrlRow findConflictingUrl(@Param("urlType") String urlType, @Param("url") String url,
                                     @Param("excludeId") Long excludeId);

    void insertUrl(@Param("partnerCode") String partnerCode, @Param("urlType") String urlType,
                   @Param("url") String url, @Param("label") String label, @Param("sortOrder") int sortOrder);

    void updateUrl(@Param("id") long id, @Param("urlType") String urlType, @Param("url") String url,
                   @Param("label") String label, @Param("sortOrder") int sortOrder);

    void deleteUrl(@Param("id") long id);

    int countUrls(@Param("partnerCode") String partnerCode, @Param("urlType") String urlType);

    List<PartnerTabRow> findTabs(@Param("partnerCode") String partnerCode);

    PartnerTabRow findTab(@Param("id") long id);

    void updateTabStatus(@Param("id") long id, @Param("status") String status);

    /** 탭을 수집 URL 로 등록하면 사이트 탭 목록에서는 뺀다. */
    void deleteTabByUrl(@Param("partnerCode") String partnerCode, @Param("url") String url);

    void upsertSchedule(@Param("partnerCode") String partnerCode, @Param("enabled") boolean enabled,
                        @Param("days") String days, @Param("runTime") LocalTime runTime);

    boolean existsWaitingJob(@Param("partnerCode") String partnerCode);

    void insertManualJob(@Param("partnerCode") String partnerCode, @Param("runOn") LocalDate runOn,
                         @Param("requestedBy") String requestedBy);

    CrawlRunAdminRow findRun(@Param("id") long id);

    /** '이상' 확인 후 반영: 그 유형만, 건수 감소 조건 없이 다시 수집 (attempt = 최대 → 실패해도 재시도 안 함) */
    void insertAcceptJob(@Param("partnerCode") String partnerCode, @Param("urlType") String urlType,
                         @Param("attempt") int attempt, @Param("runOn") LocalDate runOn,
                         @Param("requestedBy") String requestedBy, @Param("runId") long runId);

    List<CrawlRunAdminRow> findRuns(@Param("from") LocalDate from, @Param("to") LocalDate to,
                                    @Param("partnerCode") String partnerCode, @Param("urlType") String urlType,
                                    @Param("result") String result, @Param("limit") int limit);
}
