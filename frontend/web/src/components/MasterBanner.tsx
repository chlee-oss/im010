import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import type { PlanSummary } from '../api/types'
import { BANNER_ART, type BannerKey } from '../lib/bannerArt'
import { won } from '../lib/format'
import { CHANGE_DAYS, recentChanges } from '../lib/planChanges'
import { useApi } from '../lib/useApi'
import { pickWeeklyTabs } from '../lib/weeklyTabs'
import Icon from './Icon'

/**
 * 메인 마스터 배너 5장 (목업 R2 · 배너 2안 "판 대신 그림" 확정, 2026-12-06).
 * 왼쪽 글(칩 · 제목 · 설명 · 바로가기), 오른쪽 상징 그림. 숫자는 모두 운영 데이터로 계산한다.
 * 6초마다 넘어가고, 마우스 · 키보드 초점이 배너 위에 있거나 동작 줄이기 설정이면 멈춘다.
 * 넘기기: 좌우 끝 화살표 · 손가락 밀기(scroll-snap) · 키보드 좌우 키.
 * 제목은 화면 폭에 맞춰 글자를 줄여 세 줄을 넘지 않게 하고, 다섯 장을 같은 크기로 맞춘다.
 */
const AUTO_MS = 6000
const MAX_LINES = 3
const MIN_FONT = 18

interface Slide {
  key: BannerKey
  name: string
  chip: string
  title: ReactNode
  lead: string
  to: string
  cta: string
}

/** 2년 평균 월 요금 (선불은 30일 환산) */
function avg24(p: PlanSummary): number {
  if (p.planType === 'PREPAID') return p.validDays && p.chargePrice != null ? (p.chargePrice / p.validDays) * 30 : (p.chargePrice ?? Infinity)
  const price = p.monthlyPrice ?? Infinity
  const n = p.discountMonths
  const after = p.priceAfterDiscount
  if (!n || after == null || n >= 24) return price
  return (price * n + after * (24 - n)) / 24
}

/** 올해 12월 31일까지 남은 날 (오늘 0시 기준) */
function daysLeft(now = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((new Date(now.getFullYear(), 11, 31).getTime() - today.getTime()) / 864e5)
}

const minOf = (xs: number[]): number | null => {
  const ok = xs.filter((x) => Number.isFinite(x))
  return ok.length ? Math.min(...ok) : null
}

function useSlides(): Slide[] {
  const postpaid = useApi((signal) => api.plans('POSTPAID', undefined, signal), [])
  const prepaid = useApi((signal) => api.plans('PREPAID', undefined, signal), [])
  const internet = useApi((signal) => api.internetProducts(undefined, signal), [])
  const [now] = useState(() => new Date())

  return useMemo(() => {
    const post = postpaid.data ?? []
    const pre = prepaid.data ?? []
    const all = [...post, ...pre]
    const weeklyMin = minOf(
      pickWeeklyTabs(all)
        .flatMap((t) => t.plans)
        .filter((p) => p.planType === 'POSTPAID')
        .map((p) => p.monthlyPrice ?? Infinity),
    )
    const { fresh, dropped } = recentChanges(all, now)
    const freshPartners = new Set(fresh.map((p) => p.partnerCode)).size
    const preMin = minOf(pre.map(avg24))
    const inetMin = minOf((internet.data ?? []).map((x) => x.monthlyPrice))
    const loaded = postpaid.data != null && prepaid.data != null

    return [
      {
        key: 'season',
        name: '크리스마스 특가',
        chip: `크리스마스 특가 · ${now.getFullYear()}년 D-${daysLeft(now)}`,
        title: (
          <>
            크리스마스엔
            <br />
            통신비도 <mark>가볍게.</mark>
          </>
        ),
        lead:
          weeklyMin != null
            ? `금주의 요금에서 제휴사마다 골라 둔 요금제, 할인 기간 월 ${won(Math.round(weeklyMin))}원부터 있어요.`
            : '금주의 요금에서 제휴사마다 골라 둔 요금제를 확인해 보세요.',
        to: '/weekly',
        cta: '금주의 요금 보기',
      },
      {
        key: 'change',
        name: '금주의 알뜰폰 변화',
        chip: '금주의 알뜰폰 변화',
        title:
          loaded && fresh.length === 0 ? (
            <>
              이번 주에는
              <br />
              새 요금제가 없어요
            </>
          ) : (
            <>
              크리스마스 앞둔 이번 주,
              <br />새 요금제{loaded ? ` ${fresh.length}개` : ''}
            </>
          ),
        lead: loaded
          ? fresh.length
            ? `최근 ${CHANGE_DAYS}일 동안 ${freshPartners}개 제휴사에서 새 요금제가 올라왔고, 월 요금이 내린 요금제는 ${dropped.length}개예요.`
            : `최근 ${CHANGE_DAYS}일 동안 새로 올라온 요금제는 없고, 월 요금이 내린 요금제는 ${dropped.length}개예요.`
          : `최근 ${CHANGE_DAYS}일 동안 새로 나온 요금제와 가격 내린 요금제를 모았어요.`,
        to: '/new',
        cta: '새로 나온 요금제 보기',
      },
      {
        key: 'pre',
        name: '선불폰 특가 알림',
        chip: '선불폰 특가 알림',
        title: (
          <>
            연말 선물폰엔 선불폰,
            <br />
            {preMin != null ? `${won(Math.round(preMin))}원부터` : '약정 없이 가볍게'}
          </>
        ),
        lead: `아이 첫 폰 · 부모님 세컨드 폰처럼 약정 없이 주기 좋은 선불 요금제${pre.length ? ` ${pre.length}개` : ''}를 30일 기준으로 바꿔서 나란히 비교해요.`,
        to: '/prepaid',
        cta: '선불 요금제 보기',
      },
      {
        key: 'inet',
        name: '인터넷은 여기에',
        chip: '인터넷은 여기에',
        title: (
          <>
            집콕엔 빠른 인터넷,
            <br />
            {inetMin != null ? `월 ${won(inetMin)}원부터` : '같은 기준으로 비교'}
            <br />
            <mark>할인은 더더더</mark>
          </>
        ),
        lead: `통신사 인터넷${internet.data ? ` ${internet.data.length}개` : ''} 상품을 같은 기준으로 모았어요. 결합 · 사은품 조건은 상품마다 확인해 보세요.`,
        to: '/internet',
        cta: '인터넷 상품 비교하기',
      },
      {
        key: 'news',
        name: '알뜰폰가의 새소식',
        chip: '알뜰폰가의 새소식',
        title: (
          <>
            연말에 읽기 좋은
            <br />
            알뜰AI 통신 소식
          </>
        ),
        lead: '새해 요금제를 바꾸기 전에, 고르는 법과 통신비 줄이는 순서를 쉽게 정리해 뒀어요.',
        to: '/ai',
        cta: '알뜰AI 글 보기',
      },
    ]
  }, [postpaid.data, prepaid.data, internet.data, now])
}

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** 다섯 장 제목을 세 줄 안에 들어가는 가장 작은 공통 크기로 맞춘다 */
function fitTitles(root: HTMLElement | null) {
  if (!root) return
  const hs = [...root.querySelectorAll<HTMLElement>('.mbs h2')]
  hs.forEach((h) => (h.style.fontSize = ''))
  let size = Infinity
  for (const h of hs) {
    let fs = parseFloat(getComputedStyle(h).fontSize)
    const lines = () => {
      const lh = parseFloat(getComputedStyle(h).lineHeight) || fs * 1.3
      return Math.round(h.getBoundingClientRect().height / lh)
    }
    while (lines() > MAX_LINES && fs > MIN_FONT) {
      fs -= 1
      h.style.fontSize = `${fs}px`
    }
    size = Math.min(size, fs)
  }
  if (Number.isFinite(size)) hs.forEach((h) => (h.style.fontSize = `${size}px`))
}

export function MasterBanner() {
  const slides = useSlides()
  const rootRef = useRef<HTMLElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [hold, setHold] = useState(false)
  const [tick, setTick] = useState(0)
  const n = slides.length

  const go = useCallback(
    (i: number) => {
      const tr = trackRef.current
      if (!tr) return
      const next = (i + n) % n
      setIndex(next)
      tr.scrollTo({ left: next * tr.clientWidth, behavior: reduceMotion() ? 'auto' : 'smooth' })
    },
    [n],
  )

  // 자동 넘김 (마우스 · 초점이 위에 있거나, 동작 줄이기 · 탭이 안 보이면 멈춤)
  useEffect(() => {
    if (hold || reduceMotion()) return
    const t = window.setTimeout(() => {
      if (!document.hidden) go(index + 1)
      else setTick((k) => k + 1) // 탭이 안 보이면 넘기지 않고 다시 기다림
    }, AUTO_MS)
    return () => window.clearTimeout(t)
  }, [index, hold, go, tick])

  // 손가락으로 밀었을 때 현재 장 맞추기
  useEffect(() => {
    const tr = trackRef.current
    if (!tr) return
    let t = 0
    const onScroll = () => {
      window.clearTimeout(t)
      t = window.setTimeout(() => {
        const i = Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth))
        setIndex((cur) => (cur === i ? cur : i))
      }, 120)
    }
    tr.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      tr.removeEventListener('scroll', onScroll)
      window.clearTimeout(t)
    }
  }, [])

  // 제목 세 줄 맞춤: 내용이 바뀔 때 · 화면 폭이 바뀔 때 · 글꼴을 받은 뒤
  useLayoutEffect(() => fitTitles(rootRef.current), [slides])
  useEffect(() => {
    let t = 0
    const onResize = () => {
      window.clearTimeout(t)
      t = window.setTimeout(() => {
        fitTitles(rootRef.current)
        const tr = trackRef.current
        if (tr) tr.scrollLeft = index * tr.clientWidth
      }, 120)
    }
    window.addEventListener('resize', onResize)
    document.fonts?.ready.then(() => fitTitles(rootRef.current)).catch(() => undefined)
    return () => {
      window.removeEventListener('resize', onResize)
      window.clearTimeout(t)
    }
  }, [index])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      go(index + 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      go(index - 1)
    }
  }

  return (
    <section
      className="mb"
      ref={rootRef}
      aria-roledescription="회전 배너"
      aria-label="메인 배너"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHold(false)
      }}
    >
      <button type="button" className="mb-edge prev" aria-label="이전 배너" onClick={() => go(index - 1)}>
        <Icon name="chevron_left" />
      </button>
      <button type="button" className="mb-edge next" aria-label="다음 배너" onClick={() => go(index + 1)}>
        <Icon name="chevron_right" />
      </button>
      <div className="mb-track" ref={trackRef} tabIndex={0} onKeyDown={onKey} aria-live={hold ? 'polite' : 'off'}>
        {slides.map((s, i) => (
          <article
            key={s.key}
            className={`mbs s-${s.key}`}
            role="group"
            aria-roledescription="배너"
            aria-label={`${i + 1} / ${n} ${s.name}`}
            aria-hidden={i !== index}
            inert={i !== index}
          >
            <div className="lights" aria-hidden="true">
              {Array.from({ length: 22 }, (_, k) => (
                <i key={k} />
              ))}
            </div>
            {s.key === 'season' && (
              <svg className="ribbon" viewBox="0 0 34 48" aria-hidden="true">
                <path d="M0 0h34v48l-17-10L0 48z" fill="#E5383B" />
                <path d="M0 0h34v6H0z" fill="#B3262A" />
              </svg>
            )}
            <div className="wrap">
              <div>
                <span className="chip2">
                  <Icon name="ac_unit" />
                  {s.chip}
                </span>
                <h2>{s.title}</h2>
                <p className="lead">{s.lead}</p>
                <Link className="cta2" to={s.to}>
                  {s.cta} <Icon name="arrow_forward" />
                </Link>
              </div>
              <div className="art" aria-hidden="true">
                <svg viewBox="0 0 150 100" dangerouslySetInnerHTML={{ __html: BANNER_ART[s.key] }} />
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
