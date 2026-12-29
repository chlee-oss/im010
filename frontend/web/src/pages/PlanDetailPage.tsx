import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ApiError, api } from '../api/client'
import { PlanTile } from '../components/PlanCard'
import { NetChips } from '../components/NetChips'
import { OutboundReturn } from '../components/OutboundReturn'
import StateMessage from '../components/StateMessage'
import { StickyCta } from '../components/StickyCta'
import { dotDate, planPrice, planPriceUnit, won } from '../lib/format'
import { BrandChip } from '../lib/partners'
import { useApi } from '../lib/useApi'
import { usePageTitle } from '../lib/usePageTitle'
import { outboundPath } from '../lib/outbound'
import NotFoundPage from './NotFoundPage'
import Icon from '../components/Icon'

/** S2 요금제 상세 — 개통하기는 /go/{id} 를 거쳐 제휴사 개통 URL로 포워딩 (RC-01 접수 기록). */
export default function PlanDetailPage() {
  const id = Number(useParams().id)
  const [search] = useSearchParams()
  const { data, loading, error } = useApi((signal) => api.planDetail(id, signal), [id])
  // 받는 동안(null)은 미리 렌더링한 제목을 그대로 둔다. 제휴사 이름으로 시작하는 요금제는 한 번만 (prerender.mjs 와 같게)
  const planName = data
    ? data.plan.name.startsWith(data.plan.partnerName) ? data.plan.name : `${data.plan.partnerName} ${data.plan.name}`
    : null
  usePageTitle(planName)

  if (!Number.isInteger(id) || (error instanceof ApiError && error.status === 404)) return <NotFoundPage />
  if (!data) {
    return (
      <section className="detail">
        <div className="wrap">
          <StateMessage loading={loading} error={error} />
        </div>
      </section>
    )
  }

  const { plan } = data
  const ended = data.ended || search.get('ended') === '1'
  const prepaid = plan.planType === 'PREPAID'
  const specs = [
    { label: '데이터', value: plan.dataText.replace(/^(데이터|선불)\s*/, '') },
    { label: '통화', value: data.voice },
    { label: '문자', value: data.sms },
    { label: 'QoS', value: plan.qos },
  ]

  return (
    <section className={`detail${ended ? '' : ' has-sticky-cta'}`} data-track="DETAIL">
      <div className="wrap">
        <nav className="breadcrumb" aria-label="현재 위치">
          <Link to="/">홈</Link> <Icon name="chevron_right" /> <Link to={prepaid ? '/prepaid' : '/postpaid'}>요금제</Link> <Icon name="chevron_right" /> {plan.partnerName} <Icon name="chevron_right" /> {plan.name}
        </nav>

        {ended && <div className="notice ended">판매가 종료된 요금제예요. 아래 비슷한 요금제를 확인해 보세요.</div>}
        {search.get('forward') === 'unavailable' && (
          <div className="notice">개통 페이지를 준비 중이에요. 잠시 후 다시 시도해 주세요.</div>
        )}
        {/* 개통하기(새 탭) 뒤 이 탭으로 돌아오면 안내 */}
        {!ended && <OutboundReturn similarId={!prepaid && data.similar.length > 0 ? 'similar' : undefined} />}

        <div className="detail-grid">
          <div className="detail-main">
            <div className="detail-brand">
              <BrandChip code={plan.partnerCode} name={plan.partnerName} />
              <NetChips network={plan.network} label={plan.networkLabel} generation={plan.generation} />
            </div>
            <h1 className="detail-title">{plan.name}</h1>
            {prepaid && plan.validDays ? <p className="detail-meta">충전하면 {plan.validDays}일 동안 쓸 수 있어요</p> : null}
            <div className="tags">
              {plan.tags.map((t) => (
                <span className="tag" key={t}>
                  {t}
                </span>
              ))}
            </div>

            <div className="spec-grid">
              {specs.map((s) => (
                <div className="spec" key={s.label}>
                  <div className="spec-lbl">{s.label}</div>
                  <div className="spec-val">{s.value || '–'}</div>
                </div>
              ))}
            </div>

            <h2 className="detail-h">요금 상세</h2>
            <p className="detail-text">
              {prepaid ? '충전 금액' : '월 요금'} {won(planPrice(plan))}원
              {data.discountMonths && data.priceAfterDiscount
                ? ` · ${data.discountMonths}개월 할인 후 ${won(data.priceAfterDiscount)}원`
                : ''}
            </p>
            {data.basisDate && <p className="detail-basis">※ {dotDate(data.basisDate)} 기준 {plan.partnerName} 공시 내용</p>}
          </div>

          <aside className="price-box" id="price-box" aria-label="개통">
            <div className="price-box-price num">
              <span>{prepaid ? '' : '월 '}</span>
              {won(planPrice(plan))}
              <span>{planPriceUnit(plan).replace(' / 월', '')}</span>
            </div>
            {!prepaid && data.discountMonths && data.priceAfterDiscount != null ? (
              <p className="price-box-after">{data.discountMonths}개월 이후 {won(data.priceAfterDiscount)}원</p>
            ) : null}
            {ended ? (
              <span className="btn-primary disabled" aria-disabled="true">
                판매 종료
              </span>
            ) : (
              <a className="btn-primary" href={outboundPath('plan', plan.id, data.activatePath)} target="_blank" rel="noopener noreferrer">
                개통하기 <Icon name="arrow_outward" />
              </a>
            )}
            <p className="price-box-note">
              {plan.partnerName} 개통 페이지가 <b>새 탭</b>에서 열려요
              <br />
              im010 화면은 이 탭에 그대로 있어요
            </p>
          </aside>
        </div>

        {!prepaid && data.similar.length > 0 && (
          <>
            <h2 className="detail-h" id="similar">비슷한 요금제</h2>
            <div className="similar-grid" data-track="SIMILAR">
              {data.similar.map((p) => (
                <PlanTile key={p.id} plan={p} />
              ))}
            </div>
          </>
        )}
      </div>
      {/* 모바일: 가격 상자가 화면 밖일 때 아래에 고정 (같은 /go 이동 — 접수 기록 동일) */}
      {!ended && (
        <StickyCta
          watch="#price-box .btn-primary"
          price={<>{prepaid ? '' : '월 '}{won(planPrice(plan))}{planPriceUnit(plan).replace(' / 월', '')}</>}
          note={`${plan.partnerName} 개통 · 새 탭에서 열려요`}
          href={outboundPath('plan', plan.id, data.activatePath)}
          label={<>개통하기 <Icon name="arrow_outward" /></>}
        />
      )}
    </section>
  )
}
