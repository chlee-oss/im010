-- 수집 '이상'(직전 정상 수집 대비 50% 넘게 감소) 확인 후 반영 (BA-01 [실행 이력]).
-- 사이트에서 요금제가 실제로 줄었으면 보호 조건 때문에 매일 '이상'으로 남는다. 운영자가 확인하면
-- 그 제휴사 · 유형만 건수 감소 조건 없이 다시 수집한다 (추출 0건 · 필수 항목 실패 조건은 그대로).
ALTER TABLE crawl_job DROP CONSTRAINT crawl_job_trigger_check;
ALTER TABLE crawl_job ADD CONSTRAINT crawl_job_trigger_check CHECK (trigger IN ('SCHEDULE', 'MANUAL', 'RETRY', 'ACCEPT'));

-- 확인한 '이상' 실행 (같은 실행을 두 번 확인하지 않도록)
ALTER TABLE crawl_job ADD COLUMN accepted_run_id BIGINT REFERENCES crawl_run(id);
