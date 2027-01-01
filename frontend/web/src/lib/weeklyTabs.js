// im010 금주의 요금을 추천해요 — 탭별로 고르는 규칙
// 화면(components/WeeklyTabs.tsx)과 미리 렌더링(scripts/prerender.mjs)이 같은 파일을 쓴다. 타입은 weeklyTabs.d.ts
//
// 공통: 게시 중 요금제에서 제휴사마다 1개. 제휴사 순서는 랜덤.
//       제휴사 안에서는 탭의 우선순위(rank, 앞 항목이 먼저) → 월 요금이 낮은 것 → 번호가 작은 것.
//       후불 탭은 그 순서의 상위 3개(ROTATE_TOP)를 날마다 하나씩 돌아가며 보여 준다 (맞는 요금제가 1~2개면 그 안에서).
//       하루의 시작은 제휴사 회전과 같은 한국 시간 05:00 (partnerOrder.js) — 매일 05:00 미리 렌더링과 같은 요금제가 나온다.
//       선불은어때는 돌리지 않는다: 36,000원 이상 중 가장 낮은 요금제 1개. 고를 요금제가 없는 탭은 숨긴다.
//       fallback 이 있는 탭은 ok 로 하나도 못 고르면 fallback 조건으로 한 번 더 고른다.
// "1만원대" = 10,000원 이상 20,000원 미만, "2만원대" = 20,000원 이상 30,000원 미만 …

import { rotateByDay } from './partnerOrder.js'

/** 날마다 돌아가며 보여 주는 개수: 제휴사 안에서 우선순위 상위 N개 */
export const ROTATE_TOP = 3
/** 선불은어때: 이 금액 이상만 고른다 (원) */
export const PREPAID_MIN_PRICE = 36000

/** QoS 문구 → Mbps ("5Mbps" → 5, "400Kbps" → 0.4, 없으면 null) */
export function qosMbps(text) {
  const m = String(text ?? '').match(/(\d+(?:\.\d+)?)\s*([MK])bps/i)
  if (!m) return null
  return m[2].toUpperCase() === 'M' ? Number(m[1]) : Number(m[1]) / 1000
}

const is5G = (p) => p.generation === '5G'
const qos = (p) => qosMbps(p.qos) ?? 0
/** 통화 무제한: 제휴사 표기 "무제한" · "기본 제공" */
const unlimitedCall = (p) => /무제한|기본\s*제공/.test(p.voice ?? '')
/** 만원대: 1만원대 → 1, 2만원대 → 2 (1만원 미만은 0) */
const manwon = (p) => Math.floor((p.monthlyPrice ?? 0) / 10000)
/** 영상많이 공통: 할인 1~9개월 · 월 요금(할인 적용) 20,000원 이하 */
const videoBase = (p) =>
  p.discountMonths != null && p.discountMonths > 0 && p.discountMonths < 10 && p.monthlyPrice != null && p.monthlyPrice <= 20000

export const WEEKLY_TABS = [
  {
    key: 'video',
    label: '영상많이',
    icon: '▶️',
    desc: '빠른 데이터를 다 써도 끊김 없이 영상을 볼 수 있어요. 제휴사별로 후불 요금제에서 하나씩 픽했어요.',
    type: 'POSTPAID',
    // 할인 있음 · 10개월 미만(할인 없음 · 평생할인 제외) · 소진 후 5Mbps 이상 · 월 20,000원 이하
    ok: (p) => videoBase(p) && qos(p) >= 5,
    // 위 조건에 맞는 요금제가 어느 제휴사에도 없으면 소진 후 3Mbps 이상으로 낮춰 다시 고른다
    fallback: (p) => videoBase(p) && qos(p) >= 3,
    // 5G 우선 → 가격 낮은 순
    rank: (p) => [is5G(p) ? 0 : 1],
  },
  {
    key: 'long',
    label: '오래오래',
    icon: '🐢',
    desc: '할인이 24개월 넘게 이어지는 후불 요금제, 제휴사마다 하나씩 골랐어요',
    type: 'POSTPAID',
    // 할인 24개월 이상(평생할인 포함 · 할인 없는 요금제 제외) · 소진 후 3Mbps 이상 · 1만원대 ~ 3만원대
    ok: (p) => p.discountMonths != null && p.discountMonths >= 24 && qos(p) >= 3 && [1, 2, 3].includes(manwon(p)),
    // 5G 우선 → 1만원대 → 2만원대 → 3만원대
    rank: (p) => [is5G(p) ? 0 : 1, manwon(p)],
  },
  {
    key: 'call',
    label: '통화많이',
    icon: '📞',
    desc: '통화 무제한 후불 요금제를 5G · 낮은 가격 순으로 살펴, 제휴사마다 하나씩 매일 돌아가며 보여 드려요',
    type: 'POSTPAID',
    ok: (p) => unlimitedCall(p),
    // 5G 우선 → 가격 낮은 순
    rank: (p) => [is5G(p) ? 0 : 1],
  },
  {
    key: 'save',
    label: '알뜰하게',
    icon: '🐷',
    desc: '월 1,000원도 안 되는 후불 요금제, 제휴사마다 하나씩 골랐어요',
    type: 'POSTPAID',
    ok: (p) => p.monthlyPrice != null && p.monthlyPrice < 1000,
    rank: (p) => [is5G(p) ? 0 : 1],
  },
  {
    key: 'prepaid',
    label: '선불은어때',
    icon: '💰',
    desc: '약정 없이 충전해서 쓰는 선불 요금제, 제휴사마다 하나씩 골랐어요',
    type: 'PREPAID',
    // 36,000원 이상 중 가장 낮은 요금제로 고정
    ok: (p) => priceOf(p) >= PREPAID_MIN_PRICE,
    rank: () => [],
    rotate: 1,
  },
]

const compare = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0)
  }
  return 0
}
const priceOf = (p) => p.monthlyPrice ?? p.chargePrice ?? 0

/** 탭 하나: 제휴사마다 1개(상위 3개 중 그날 차례), 제휴사 순서 랜덤 */
export function pickTab(tab, plans, random = Math.random, now = new Date()) {
  const byPartner = new Map()
  for (const p of plans) {
    if (p.planType !== tab.type || !tab.ok(p)) continue
    byPartner.set(p.partnerCode, [...(byPartner.get(p.partnerCode) ?? []), p])
  }
  const out = [...byPartner.keys()].sort().map((code) => {
    const sorted = byPartner
      .get(code)
      .sort((a, b) => compare(tab.rank(a), tab.rank(b)) || priceOf(a) - priceOf(b) || a.id - b.id)
    return rotateByDay(sorted.slice(0, tab.rotate ?? ROTATE_TOP), now)[0]
  })
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** 모든 탭 (요금제가 없는 탭은 뺀다) */
export function pickWeeklyTabs(plans, random = Math.random, now = new Date()) {
  return WEEKLY_TABS.map((tab) => {
    let picked = pickTab(tab, plans, random, now)
    // 대체 규칙: 어느 제휴사에도 맞는 요금제가 없을 때만 (fallback 이 있는 탭)
    if (picked.length === 0 && tab.fallback) picked = pickTab({ ...tab, ok: tab.fallback }, plans, random, now)
    return { key: tab.key, label: tab.label, icon: tab.icon, desc: tab.desc, plans: picked }
  }).filter((t) => t.plans.length > 0)
}

/** 카드 큰 글씨: "데이터 7GB" + QoS "1Mbps" → "7GB+1Mbps" */
export function headline(p) {
  if (p.unlimited) return '무제한'
  const data = String(p.dataText ?? '').replace(/^(데이터|선불)\s*/, '')
  const q = String(p.qos ?? '').match(/(\d+(?:\.\d+)?\s*[MK]bps)/i)
  return q && !/bps/i.test(data) ? `${data}+${q[1].replace(/\s+/g, '')}` : data
}
