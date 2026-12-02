import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { CHANGE_DAYS, dayHeading, groupByDay, recentChanges } from '../lib/planChanges'
import { useApi } from '../lib/useApi'
import { PlanListCard } from './PlanListCard'
import StateMessage from './StateMessage'

type Tab = 'fresh' | 'dropped'

/**
 * 막 등장했어요 (/new): 최근 5일 새로 나온 요금제 · 월 요금이 내려간 요금제를 날짜별로 (최신이 위).
 * 규칙은 lib/planChanges.js (미리 렌더링과 같은 파일). 후불 · 선불 모두, 가격 인하는 후불 월 요금만.
 */
export function NewPlans() {
  const postpaid = useApi((signal) => api.plans('POSTPAID', undefined, signal), [])
  const prepaid = useApi((signal) => api.plans('PREPAID', undefined, signal), [])
  const loading = postpaid.loading || prepaid.loading
  const error = postpaid.error ?? prepaid.error
  const ready = postpaid.data != null && prepaid.data != null
  // 화면을 연 순간 기준으로 한 번 정한다 (보는 동안 목록이 바뀌지 않게)
  const changes = useMemo(
    () => (ready ? recentChanges([...(postpaid.data ?? []), ...(prepaid.data ?? [])]) : { fresh: [], dropped: [] }),
    [ready, postpaid.data, prepaid.data],
  )
  const [picked, setPicked] = useState<Tab | null>(null)
  // 고르기 전에는 내용이 있는 쪽을 먼저 (새로 나온이 비고 가격 내린만 있으면 가격 내린)
  const tab: Tab = picked ?? (changes.fresh.length === 0 && changes.dropped.length > 0 ? 'dropped' : 'fresh')
  const list = changes[tab]
  const key = tab === 'fresh' ? 'firstPublishedAt' : 'priceDroppedAt'
  const empty = ready && changes.fresh.length === 0 && changes.dropped.length === 0

  return (
    <section id="new-plans">
      <div className="wrap">
        <StateMessage loading={loading && !ready} error={error} empty={false} />
        {empty ? (
          <div className="nw-empty">
            <p>최근 {CHANGE_DAYS}일 동안 새로 나오거나 가격이 내린 요금제가 없어요.</p>
            <Link to="/postpaid">조건으로 요금제 찾아보기</Link>
          </div>
        ) : (
          ready && (
            <>
              <div className="nw-tabs" role="tablist" aria-label="막 등장했어요">
                {(
                  [
                    ['fresh', '새로 나온'],
                    ['dropped', '가격 내린'],
                  ] as const
                ).map(([t, label]) => (
                  <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setPicked(t)}>
                    {label}
                    <span>{changes[t].length}</span>
                  </button>
                ))}
              </div>
              {list.length === 0 ? (
                <p className="nw-none">
                  최근 {CHANGE_DAYS}일 동안 {tab === 'fresh' ? '새로 나온' : '가격이 내린'} 요금제가 없어요.
                </p>
              ) : (
                groupByDay(list, key).map((g) => {
                  const h = dayHeading(g.at)
                  return (
                    <div key={g.day}>
                      <h2 className="nw-day">
                        {h.title} <small>{h.sub}</small>
                      </h2>
                      <div className="lp-pair">
                        {g.plans.map((p) => (
                          <PlanListCard key={p.id} plan={p} />
                        ))}
                      </div>
                    </div>
                  )
                })
              )}
            </>
          )
        )}
        <p className="data-basis">
          ※ 최근 {CHANGE_DAYS}일(한국 시간) 기준 · 각 제휴사 공시 요금(VAT 포함). &quot;가격 내린&quot;은 직전 게시 가격보다 월 요금이 내려간 요금제예요.
        </p>
      </div>
    </section>
  )
}
