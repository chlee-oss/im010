import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api } from '../api/client'
import { AiCard } from '../components/AiCard'
import { Analysis } from '../components/Insights'
import { InternetBanner, InternetProducts } from '../components/Internet'
import { MenuLabel } from '../components/MenuLabel'
import { PrepaidPlans } from '../components/PlanSections'
import { PlanFinder } from '../components/PlanFinder'
import { WeeklyTabs } from '../components/WeeklyTabs'
import { usePartners } from '../lib/partners'
import { SERVICE_MENU } from '../lib/serviceMenu'
import { useHashScroll } from '../lib/scrollHold'
import { useApi } from '../lib/useApi'
import { usePageTitle } from '../lib/usePageTitle'
import { useToast } from '../lib/toast'
import { useRecentCount } from '../lib/useRecentCount'
import { useEndFade } from '../lib/useEndFade'
import { useSwipeHint } from '../lib/useSwipeHint'
import Icon from '../components/Icon'

/**
 * 메인 (시안 B-1): 서비스 소개 → im010 금주의 요금을 추천해요 → 조건으로 찾고, 제휴사별로 비교해요
 * (예전 직접 찾기 + 제휴사별 요금제를 합침) → 선불요금제 → 인터넷 → 알뜰AI → 요금제분석
 */
export default function HomePage() {
  usePageTitle()
  const location = useLocation()
  const toast = useToast()
  const partners = [...usePartners().values()]
  const newCount = useRecentCount()
  // 모바일 한 줄 바로가기: 끝까지 밀면 오른쪽 흐림 없앰
  const jumpRef = useRef<HTMLElement>(null)
  useEndFade(jumpRef, newCount)
  useSwipeHint(jumpRef)

  useEffect(() => {
    // /go/internet 이 신청 URL이 없어 되돌려 보낸 경우
    if (new URLSearchParams(location.search).get('forward') === 'unavailable') {
      toast('신청 페이지를 준비 중이에요. 잠시 후 다시 시도해 주세요')
    }
  }, [location.search, toast])

  // /#section 으로 들어온 경우 해당 섹션으로 이동 (위쪽 목록이 채워지는 동안 위치를 다시 맞춘다)
  useHashScroll()

  return (
    <>
      <section className="home-intro">
        <div className="wrap">
          <h1>
            합리적인 알뜰한 통신생활!
            <span className="line2">
              알뜰폰과 인터넷은 <b>im010</b>이 추천해 드릴게요.
            </span>
          </h1>
          {partners.length > 0 && (
            <p className="intro-partners">
              <span className="intro-avatars" aria-hidden="true">
                {partners.map((p) => (
                  <span key={p.code} style={{ background: p.chipBg, color: p.chipFg }}>
                    {p.name.slice(0, 1)}
                  </span>
                ))}
              </span>
              제휴사 {partners.length}곳 요금제를 같은 기준으로 비교해요
            </p>
          )}
          {/* 섹션별 독립 주소 — 검색엔진이 메뉴 구조를 알 수 있게 일반 링크로 (서비스 랜딩) */}
          <nav className="home-jump" aria-label="바로가기" ref={jumpRef}>
            {/* 서비스 페이지 위 탭 · 미리 렌더링 메뉴와 같은 목록 (lib/serviceMenu.js) */}
            {SERVICE_MENU.map((m) => (
              <Link key={m.key} to={m.path}>
                <MenuLabel item={m} />
                {/* 막 등장했어요: 지금 모아 둔 요금제 수 (0이면 숨김) */}
                {m.key === 'new' && newCount > 0 && (
                  <span className="jump-n" aria-label={`${newCount}개`}>
                    {newCount}
                  </span>
                )}
              </Link>
            ))}
          </nav>
        </div>
      </section>

      <WeeklyTabs />

      <PlanFinder />
      <PrepaidPlans />
      <InternetBanner />
      <InternetProducts />
      <AiLatest />
      <Analysis />
    </>
  )
}

/** 알뜰AI 최신 글 4개 (글이 없으면 영역을 숨긴다) */
function AiLatest() {
  const { data } = useApi((signal) => api.aiPosts({ page: 1 }, signal), [])
  const cards = data ? [...(data.pinned ? [data.pinned] : []), ...data.items].slice(0, 4) : []
  if (cards.length === 0) return null
  return (
    <section id="ai-latest" aria-label="알뜰AI">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <h2>알뜰AI</h2>
            <div className="sub">알뜰통신 · 인터넷 · 잡식잡식, 통신비 아끼는 이야기</div>
          </div>
          <Link className="see-all" to="/ai">
            알뜰AI 더 보기 <Icon name="arrow_forward" />
          </Link>
        </div>
        <div className="ai-grid">
          {cards.map((c) => (
            <AiCard key={c.id} card={c} />
          ))}
        </div>
      </div>
    </section>
  )
}
