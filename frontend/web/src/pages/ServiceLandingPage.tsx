import { useEffect, useRef } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { usePartners } from '../lib/partners'
import { useApi } from '../lib/useApi'
import NotFoundPage from './NotFoundPage'
import { MenuLabel } from '../components/MenuLabel'
import { InternetBanner, InternetProducts } from '../components/Internet'
import { NewPlans } from '../components/NewPlans'
import { PrepaidPlans } from '../components/PlanSections'
import { PlanFinder } from '../components/PlanFinder'
import { WeeklyTabs } from '../components/WeeklyTabs'
import { useHashScroll } from '../lib/scrollHold'
import { useEndFade } from '../lib/useEndFade'
import { useSwipeHint } from '../lib/useSwipeHint'
import { SERVICE_MENU, type ServiceKey } from '../lib/serviceMenu'
import { usePageTitle } from '../lib/usePageTitle'

/**
 * 서비스별 랜딩 — 메인(/)의 섹션을 검색 결과에 따로 보이도록 독립 주소로 보여 준다.
 *   /weekly   im010 금주의 요금, 이렇게 추천해요   (메인 #month)
 *   /postpaid 조건으로 찾고, 제휴사별로 비교해요   (메인 #partners — 예전 직접 찾기 + 제휴사별 요금제)
 *   /prepaid  선불요금제를 알려 드릴게요           (메인 #prepaid)
 *   /internet 인터넷도 im010에서 한 번에           (메인 #internet + #internet-compare "인터넷 상품 비교를 해 보세요")
 *   /new      막 등장했어요                       (최근 5일 새로 나온 · 가격 내린 요금제, 메인에는 바로가기만)
 * 제목은 "im010 - …" 그대로 (| im010 을 붙이지 않음). 백오피스 검색엔진설정(ST-08) 페이지별 제목이 있으면 그것을 쓴다.
 * 미리 렌더링(scripts/prerender.mjs)의 SERVICES · 백엔드 PageMeta.PAGES 와 문구를 맞춘다.
 */

const SERVICE_PAGES: Record<ServiceKey, { path: string; title: string; h1: string; lead: string }> = {
  weekly: {
    path: '/weekly',
    title: 'im010 - 금주의 요금, 이렇게 추천해요',
    h1: 'im010 금주의 요금, 이렇게 추천해요',
    lead: '영상 · 데이터 · 통화 · 가격 기준별로 이번 주 제휴사 요금제를 하나씩 골라 추천해요.',
  },
  postpaid: {
    path: '/postpaid',
    title: 'im010 - 조건으로 찾고, 제휴사별로 비교해요',
    h1: '조건으로 찾고, 제휴사별로 비교해요',
    lead: '입점 제휴사 후불 알뜰폰 요금제를 통신망 · 데이터 · QoS · 음성 · 할인기간 · 월 요금 조건으로 찾고 비교해 보세요.',
  },
  prepaid: {
    path: '/prepaid',
    title: 'im010 - 선불폰 · 선불요금제를 알려 드릴게요',
    h1: '선불요금제를 알려 드릴게요',
    lead: '약정 없이 쓰는 선불폰(선불 알뜰폰) 요금제를 선불요금 · 선불충전 금액 · 사용 기간 · 데이터별로 비교해 보세요. 선불충전은 im010과 함께 하는 thepay · 010pay에서 할 수 있어요.',
  },
  internet: {
    path: '/internet',
    title: 'im010 - 인터넷도 im010에서 한 번에',
    h1: '인터넷도 im010에서 한 번에',
    lead: '인터넷 단독 · 인터넷 + TV 결합 상품의 월 요금과 혜택을 통신사별로 비교해 보세요.',
  },
  new: {
    path: '/new',
    title: 'im010 - 막 등장했어요',
    h1: '막 등장했어요',
    lead: '최근 5일 동안 새로 게시되거나 월 요금이 내려간 제휴사 요금제를 모았어요.',
  },
}

/** 제휴사별 후불 페이지 문구 — 미리 렌더링(scripts/prerender.mjs partnerTitle · partnerLead)과 맞춘다 */
const partnerTitle = (name: string, count: number) => `im010 ${name} 요금제 - 후불 ${count.toLocaleString('ko-KR')}개 한눈에`
const partnerLead = (name: string) => `im010과 함께 하는 ${name} 알뜰폰 요금제를 조건으로 찾고 비교해 보세요.`

export default function ServiceLandingPage({ service }: { service: ServiceKey }) {
  // 제휴사별 후불 페이지 /postpaid/<제휴사 코드> — 같은 화면, 그 제휴사만 고른 상태로 연다
  const { partner: partnerCode } = useParams()
  const partners = usePartners()
  const partner = partnerCode ? partners.get(partnerCode) : undefined
  const postpaid = useApi((signal) => (partnerCode ? api.plans('POSTPAID', undefined, signal) : Promise.resolve(null)), [partnerCode])
  const partnerCount = partner && postpaid.data ? postpaid.data.filter((p) => p.partnerCode === partner.code).length : null

  // 헤더 요금제 메뉴를 누를 때마다 새 값(state.pick) — 같은 주소여도 찾기 영역을 새로 그려 조건을 초기화한다
  const pick = (useLocation().state as { pick?: number } | null)?.pick ?? 0

  const base = SERVICE_PAGES[service]
  const page = partner
    ? { ...base, path: `/postpaid/${partner.code}`, title: partnerTitle(partner.name, partnerCount ?? 0), h1: `im010 ${partner.name} 요금제`, lead: partnerLead(partner.name) }
    : base
  // /new 는 아직 검색엔진설정(ST-08) 페이지별 키가 없어 정해진 제목을 그대로 쓴다.
  // 제휴사 페이지는 요금제 개수를 받기 전에는 미리 렌더링한 제목을 그대로 둔다 (null)
  usePageTitle(partnerCode ? (partner && partnerCount != null ? page.title : null) : page.title, {
    raw: true,
    page: service === 'new' || partnerCode ? undefined : service,
  })

  // /postpaid#partners 처럼 섹션 주소로 들어오면 그 섹션으로 (메인과 같은 방식)
  useHashScroll()

  // 모바일 한 줄 메뉴: 지금 페이지 버튼이 가려져 있으면 보이도록 메뉴만 옆으로 민다 (페이지 스크롤은 그대로)
  const tabsRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = tabsRef.current
    const on = nav?.querySelector<HTMLElement>('a.on')
    if (!nav || !on || nav.scrollWidth <= nav.clientWidth) return
    const left = on.getBoundingClientRect().left - nav.getBoundingClientRect().left + nav.scrollLeft
    nav.scrollLeft = Math.max(0, left - 16)
  }, [service])
  useEndFade(tabsRef, service)
  useSwipeHint(tabsRef)

  // 없는 제휴사 코드 (제휴사 목록을 받은 뒤에만 판단)
  if (partnerCode && partners.size > 0 && !partner) return <NotFoundPage />

  return (
    <>
      <section className="service-hero">
        <div className="wrap">
          <nav className="breadcrumb" aria-label="현재 위치">
            <Link to="/">홈</Link> ›{' '}
            {partnerCode ? (
              <>
                <Link to="/postpaid">{base.h1}</Link> › {partner?.name}
              </>
            ) : (
              page.h1
            )}
          </nav>
          <h1>{page.h1}</h1>
          <p>{page.lead}</p>
        </div>
      </section>
      {/* 서비스 탭: 제목 영역 밖 독립 줄 — 모바일(760px 이하)은 짧은 이름 한 줄 · 옆으로 밀기 · 상단 고정 (pages.css .svc-bar) */}
      <div className="svc-bar">
        <div className="wrap">
          <nav className="service-tabs" aria-label="서비스" ref={tabsRef}>
            {/* 메인 소개 아래 바로가기와 같은 목록 (lib/serviceMenu.js) */}
            {SERVICE_MENU.map((m) => (
              <Link key={m.key} to={m.path} className={m.key === service ? 'on' : ''} aria-current={m.key === service ? 'page' : undefined}>
                <MenuLabel item={m} />
              </Link>
            ))}
          </nav>
        </div>
      </div>
      {service === 'weekly' && <WeeklyTabs heading="이번 주 추천 기준" />}
      {service === 'postpaid' && <PlanFinder key={`${partnerCode ?? ''}-${pick}`} heading="조건 고르기" partner={partnerCode} />}
      {service === 'prepaid' && <PrepaidPlans />}
      {service === 'new' && <NewPlans />}
      {service === 'internet' && (
        <>
          <InternetBanner />
          <InternetProducts />
        </>
      )}
    </>
  )
}
