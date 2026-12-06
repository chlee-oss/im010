import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { InternetProducts } from './Internet'
import { PlanFinder } from './PlanFinder'
import { PrepaidPlans } from './PlanSections'
import Icon from './Icon'

/**
 * 메인 요금제 찾기 (목업 R2): 알뜰폰 · 선불폰 · 인터넷 · 중고폰 그림 탭 하나로 묶는다.
 * 탭 안은 기존 화면을 그대로 쓴다 — 알뜰폰 = 조건으로 찾고 제휴사별 비교(PlanFinder), 선불폰 = 선불요금제,
 * 인터넷 = 인터넷 상품 비교, 중고폰 = 상품 데이터가 정해질 때까지 오픈 준비 안내(예시 상품을 만들지 않는다).
 * 예전 섹션 주소(/#partners · /#prepaid · /#internet · /#internet-compare)로 들어오면 그 탭을 열어 둔다.
 */
type TabKey = 'post' | 'pre' | 'inet' | 'used'

const TABS: { key: TabKey; label: string }[] = [
  { key: 'post', label: '알뜰폰' },
  { key: 'pre', label: '선불폰' },
  { key: 'inet', label: '인터넷' },
  { key: 'used', label: '중고폰' },
]
const FIND_ICON: Record<TabKey, string> = { post: 'smartphone', pre: 'credit_card', inet: 'wifi', used: 'phone_android' }

function tabFromHash(hash: string): TabKey | null {
  const h = hash.replace(/^#/, '')
  if (h === 'prepaid') return 'pre'
  if (h === 'internet' || h === 'internet-compare') return 'inet'
  if (h === 'partners' || h === 'calc-section') return 'post'
  if (h === 'used') return 'used'
  return null
}

export function HomeFind() {
  const { hash } = useLocation()
  const [tab, setTab] = useState<TabKey>(() => tabFromHash(hash) ?? 'post')
  // 주소의 #이 바뀌면(바로가기 카드 · 바깥 링크) 그 탭으로
  const [seenHash, setSeenHash] = useState(hash)
  if (hash !== seenHash) {
    setSeenHash(hash)
    const t = tabFromHash(hash)
    if (t) setTab(t)
  }

  return (
    <section className="find" id="find" aria-labelledby="findTitle">
      <div className="wrap">
        <div className="find-head">
          <h2 id="findTitle">지금 가장 주목받는 요금제</h2>
          <p className="sub">제휴사마다 대표 요금제를 먼저 보여 드리고, 조건을 고르면 그 안에서 다시 골라 드려요.</p>
        </div>
        <div className="find-tabs" role="tablist" aria-label="찾을 상품">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`find-tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls="find-panel"
              tabIndex={tab === t.key ? 0 : -1}
              onClick={() => setTab(t.key)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
                e.preventDefault()
                const i = TABS.findIndex((x) => x.key === tab)
                const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]
                setTab(next.key)
                document.getElementById(`find-tab-${next.key}`)?.focus()
              }}
            >
              <span className="tico">
                <Icon name={FIND_ICON[t.key]} />
              </span>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="find-panel" id="find-panel" role="tabpanel" aria-labelledby={`find-tab-${tab}`}>
        {tab === 'post' && <PlanFinder heading="알뜰폰 요금제" />}
        {tab === 'pre' && <PrepaidPlans />}
        {tab === 'inet' && (
          <>
            <span id="internet" className="find-anchor" aria-hidden="true" />
            <InternetProducts />
          </>
        )}
        {tab === 'used' && <UsedSoon />}
      </div>
    </section>
  )
}

/** 중고폰 마켓: 상품 데이터 · 제휴 판매처가 정해질 때까지 오픈 준비 안내 */
function UsedSoon() {
  return (
    <section id="used" className="used">
      <div className="wrap">
        <div className="used-box">
          <p className="used-head">
            중고폰 마켓 <span className="soon">오픈 준비 중</span>
          </p>
          <h3>믿을 수 있는 품질, 합리적인 가격의 중고폰</h3>
          <p className="used-lead">알뜰폰 요금제와 함께 쓰기 좋은 중고폰을 같은 기준으로 비교할 수 있게 준비하고 있어요.</p>
          <div className="used-feat">
            <div>
              <b>검수 등급 표시</b>
              <p>외관 · 배터리 상태를 같은 등급 기준으로 보여 드려요</p>
            </div>
            <div>
              <b>시세와 함께 비교</b>
              <p>같은 모델 · 용량의 판매가를 나란히 놓고 봐요</p>
            </div>
            <div>
              <b>요금제와 묶어 보기</b>
              <p>폰 값 + 2년 요금제 비용을 한 번에 계산해요</p>
            </div>
            <div>
              <b>판매처 바로 연결</b>
              <p>제휴 판매처 페이지에서 구매 조건을 확인해요</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
