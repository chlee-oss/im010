// 요금제 변화 — 고객 화면 NEW · 가격 인하 표시와 /new "막 등장했어요" 목록. 타입은 planChanges.d.ts
// 화면(components/PlanListCard.tsx · components/NewPlans.tsx)과 미리 렌더링(scripts/prerender.mjs)이 같은 파일을 쓴다.
//
// - NEW: 처음 게시된 날부터 5일 (api firstPublishedAt)
// - 가격 인하: 바로 앞 게시 버전보다 월 요금이 내려간 경우만, 내려간 날부터 5일 (api priceDroppedAt · prevMonthlyPrice)
// - "하루"는 제휴사 회전과 같은 한국 시간 05:00 기준 (partnerOrder.rotationDay) — 매일 05:00 미리 렌더링과 같은 날짜

import { rotationDay } from './partnerOrder.js'

/** NEW · 가격 인하를 보여 주는 일 수 (게시된 날 포함) */
export const CHANGE_DAYS = 5

/** iso 시각이 now 기준 최근 CHANGE_DAYS 일(05:00 기준 하루) 안이면 true */
function withinDays(iso, now) {
  if (!iso) return false
  const days = rotationDay(now) - rotationDay(new Date(iso))
  return days >= 0 && days < CHANGE_DAYS
}

export function isNewPlan(p, now = new Date()) {
  return withinDays(p.firstPublishedAt, now)
}

export function isPriceDropped(p, now = new Date()) {
  return p.prevMonthlyPrice != null && p.monthlyPrice != null && p.monthlyPrice < p.prevMonthlyPrice && withinDays(p.priceDroppedAt, now)
}

const byLatest = (key) => (a, b) => (b[key] ?? '').localeCompare(a[key] ?? '') || a.id - b.id

/** 막 등장했어요: 새로 나온(처음 게시 최신순) · 가격 내린(인하 최신순). 한 요금제가 두 쪽에 다 들어갈 수 있다 */
export function recentChanges(plans, now = new Date()) {
  return {
    fresh: plans.filter((p) => isNewPlan(p, now)).sort(byLatest('firstPublishedAt')),
    dropped: plans.filter((p) => isPriceDropped(p, now)).sort(byLatest('priceDroppedAt')),
  }
}

/** 막 등장했어요에 있는 요금제 수 (두 쪽에 다 있으면 한 번만) */
export function recentCount(plans, now = new Date()) {
  const { fresh, dropped } = recentChanges(plans, now)
  return new Set([...fresh, ...dropped].map((p) => p.id)).size
}

const seoulDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
const seoulLabel = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' })

/** 날짜 묶음 열쇠 (한국 날짜 YYYY-MM-DD) */
export function seoulDay(iso) {
  return seoulDate.format(new Date(iso))
}

/** 날짜 묶음 제목: { title: '오늘' | '어제' | '11월 30일', sub: '12월 2일 (수)' | '(월) · 2일 전' } */
export function dayHeading(iso, now = new Date()) {
  const day = seoulDay(iso)
  const diff = Math.round((Date.parse(seoulDay(now.toISOString())) - Date.parse(day)) / 86400000)
  const label = seoulLabel.format(new Date(iso)) // "12월 2일 (수)"
  if (diff === 0) return { title: '오늘', sub: label }
  if (diff === 1) return { title: '어제', sub: label }
  const [md, wd] = label.split(' (')
  return { title: md, sub: `(${wd} · ${diff}일 전` }
}

/** 같은 한국 날짜끼리 묶는다 (목록 순서 유지) */
export function groupByDay(plans, key) {
  const groups = []
  for (const p of plans) {
    const day = seoulDay(p[key])
    const last = groups[groups.length - 1]
    if (last && last.day === day) last.plans.push(p)
    else groups.push({ day, at: p[key], plans: [p] })
  }
  return groups
}
