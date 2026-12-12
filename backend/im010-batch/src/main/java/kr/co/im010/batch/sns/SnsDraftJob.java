package kr.co.im010.batch.sns;

import java.time.Clock;
import java.time.LocalDate;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import kr.co.im010.core.mapper.PlanMapper;
import kr.co.im010.core.mapper.SnsMapper;
import kr.co.im010.core.sns.SnsDraftBuilder;
import kr.co.im010.core.sns.SnsDrafts;

/**
 * SNS 콘텐츠 초안 (CT-03, 1단계): 매일 07:00 요금제 데이터로 초안을 만들어 승인 대기함에 넣는다.
 * 월요일 이번 주 추천 · 목요일 선불폰 · 매일 전날의 새 요금제 · 가격 인하. 게시는 백오피스에서 승인한 뒤 사람이 한다.
 */
@Component
@ConditionalOnProperty(prefix = "im010.sns", name = "scheduler-enabled", havingValue = "true", matchIfMissing = true)
public class SnsDraftJob {

    private static final Logger log = LoggerFactory.getLogger(SnsDraftJob.class);

    private final PlanMapper plans;
    private final SnsMapper sns;
    private final Clock clock;

    @Autowired
    public SnsDraftJob(PlanMapper plans, SnsMapper sns) {
        this(plans, sns, Clock.system(SnsDraftBuilder.KST));
    }

    SnsDraftJob(PlanMapper plans, SnsMapper sns, Clock clock) {
        this.plans = plans;
        this.sns = sns;
        this.clock = clock;
    }

    @Scheduled(cron = "${im010.sns.draft-cron:0 0 7 * * *}", zone = "${im010.crawl.zone:Asia/Seoul}")
    public void makeDrafts() {
        LocalDate today = LocalDate.now(clock);
        try {
            for (SnsDrafts.Result r : SnsDrafts.runDaily(plans, sns, today, "batch")) {
                if (r.id() != null) {
                    log.info("SNS 초안 {} #{} 승인 대기", r.kind(), r.id());
                } else {
                    log.info("SNS 초안 {} 건너뜀: {}", r.kind(), r.message());
                }
            }
        } catch (RuntimeException e) {
            log.error("SNS 초안 만들기 실패", e);
        }
    }
}
