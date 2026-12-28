import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api } from '../api/client'
import { AiCard } from '../components/AiCard'
import { BillCheck, Friends, PartnerStrip, QuickCards } from '../components/HomeR2'
import { Analysis } from '../components/Insights'
import { MasterBanner } from '../components/MasterBanner'
import { HomeFind } from '../components/HomeFind'
import { WeeklyTabs } from '../components/WeeklyTabs'
import { useHashScroll } from '../lib/scrollHold'
import { useApi } from '../lib/useApi'
import { usePageTitle } from '../lib/usePageTitle'
import { useToast } from '../lib/toast'
import Icon from '../components/Icon'

/**
 * 메인 (리뉴얼 R2 · 2027 새해): 마스터 배너 5장(공일이 · 양공이) → 바로가기 카드 4개(배너에 겹쳐 올림)
 * → im010 금주의 요금 → 요금제 찾기(알뜰폰 · 선불폰 · 인터넷 · 중고폰 탭) → 통신비 점검 띠 → 알뜰AI
 * → 요금제분석 → 두 친구 소개 → 제휴사 · 기준일 띠. 시즌 문구 · 기간은 lib/season, 시즌 색은 styles/home-r2.css 의 --season-*
 */
export default function HomePage() {
  usePageTitle()
  const location = useLocation()
  const toast = useToast()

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
      {/* 검색엔진 · 화면 읽기용 제목 (화면에서는 마스터 배너가 대신한다) */}
      <h1 className="sr-only">합리적인 알뜰한 통신생활! 알뜰폰과 인터넷은 im010이 추천해 드릴게요.</h1>
      <MasterBanner />
      <QuickCards />

      <WeeklyTabs />

      <HomeFind />
      <BillCheck />
      <AiLatest />
      <Analysis />
      <Friends />
      <PartnerStrip />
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
