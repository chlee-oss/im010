// SNS 시즌 콘텐츠 그림 (크리스마스 산타 · 트리) — canvas 로 직접 그리는 단순한 평면 그림. 바깥 이미지는 쓰지 않는다.
// 장 구성 · 쇼츠 장면은 snsRender.ts 가 이 그림들을 써서 만든다. 색은 메인 시안 B(파랑 + 흰색)에 빨강 · 초록 · 금색을 더했다.

import type { SnsTheme } from './types'

export const NIGHT = '#123A8C'
export const NIGHT_DEEP = '#0B2766'
export const RED = '#D93A3A'
export const RED_DARK = '#A82424'
export const GREEN = '#1F8A5B'
export const GREEN_DARK = '#166B46'
export const GOLD = '#F2B705'
const SKIN = '#F6CDA8'
const BROWN = '#7A4E2D'
const ORNAMENT_COLORS = [RED, GOLD, '#2F6FE4', '#E86AA6', '#24A0A0', '#F07C24', '#8A5CD6']

/** 표지 띠 문구 · 쇼츠 위 띠 문구 */
export const THEME_PILL: Record<SnsTheme, string> = { XMAS_SANTA: '크리스마스 추천', XMAS_TREE: '크리스마스 추천' }

/** 같은 씨앗이면 같은 수열 (눈송이 위치를 매번 같게) */
function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const circle = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) => {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

const ellipse = (ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot: number, color: string) => {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

/** 밤하늘 배경 (위가 밝은 파랑, 아래가 짙은 파랑) */
export function nightSky(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, NIGHT)
  g.addColorStop(1, NIGHT_DEEP)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

/** 눈 내리기. t(초)에 따라 아래로 떨어진다 (t=0 이면 멈춘 그림) */
export function snow(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, count = 70, seed = 7, alpha = 0.85) {
  const rnd = seeded(seed)
  ctx.save()
  ctx.globalAlpha = alpha
  for (let i = 0; i < count; i++) {
    const x0 = rnd() * w
    const y0 = rnd() * h
    const speed = 50 + rnd() * 90
    const r = 2.5 + rnd() * 5
    const phase = rnd() * Math.PI * 2
    const y = ((y0 + speed * t) % (h + 20)) - 10
    const x = x0 + Math.sin(t * 1.3 + phase) * 12
    circle(ctx, x, y, r, '#fff')
  }
  ctx.restore()
}

/** 눈 쌓인 언덕 (아래쪽) */
export function snowHill(ctx: CanvasRenderingContext2D, w: number, top: number, h: number) {
  ctx.beginPath()
  ctx.moveTo(0, top + 40)
  ctx.quadraticCurveTo(w * 0.3, top - 30, w * 0.55, top + 20)
  ctx.quadraticCurveTo(w * 0.8, top + 60, w, top)
  ctx.lineTo(w, top + h)
  ctx.lineTo(0, top + h)
  ctx.closePath()
  ctx.fillStyle = '#EEF4FF'
  ctx.fill()
}

/** 별 (꼭짓점 5개) */
export function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color = GOLD) {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const x = cx + Math.cos(a) * rr
    const y = cy + Math.sin(a) * rr
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

/** 산타 (cx, cy = 얼굴 가운데, s = 크기 배율 — s=1 이면 높이 약 470px). 모자 띠에 im010 */
export function santa(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, wave = 0) {
  ctx.save()
  // 선물 자루 (몸 뒤)
  ellipse(ctx, cx + 150 * s, cy + 150 * s, 95 * s, 115 * s, 0.2, '#1747AE')
  ellipse(ctx, cx + 118 * s, cy + 45 * s, 26 * s, 14 * s, 0.4, '#0F347F')
  star(ctx, cx + 160 * s, cy + 165 * s, 28 * s, GOLD)
  // 몸
  ctx.beginPath()
  ctx.moveTo(cx - 95 * s, cy + 290 * s)
  ctx.quadraticCurveTo(cx - 120 * s, cy + 90 * s, cx - 40 * s, cy + 50 * s)
  ctx.lineTo(cx + 40 * s, cy + 50 * s)
  ctx.quadraticCurveTo(cx + 120 * s, cy + 90 * s, cx + 95 * s, cy + 290 * s)
  ctx.closePath()
  ctx.fillStyle = RED
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.fillRect(cx - 10 * s, cy + 60 * s, 20 * s, 230 * s)
  ctx.fillStyle = '#1F2937'
  ctx.fillRect(cx - 108 * s, cy + 190 * s, 216 * s, 30 * s)
  ctx.strokeStyle = GOLD
  ctx.lineWidth = 6 * s
  ctx.strokeRect(cx - 20 * s, cy + 188 * s, 40 * s, 34 * s)
  // 팔 (왼팔은 흔든다)
  ctx.save()
  ctx.translate(cx - 85 * s, cy + 95 * s)
  ctx.rotate(2.5 + Math.sin(wave * 6) * 0.25) // 왼쪽 위로 든 팔
  ctx.beginPath()
  ctx.roundRect(-22 * s, 0, 44 * s, 120 * s, 22 * s)
  ctx.fillStyle = RED_DARK
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.fillRect(-24 * s, 100 * s, 48 * s, 20 * s)
  circle(ctx, 0, 138 * s, 22 * s, '#1F2937')
  ctx.restore()
  // 수염
  for (let i = 0; i <= 8; i++) {
    const a = (Math.PI * (0.1 + (0.8 * i) / 8))
    circle(ctx, cx + Math.cos(a) * 52 * s, cy + 18 * s + Math.sin(a) * 52 * s, 30 * s, '#fff')
  }
  circle(ctx, cx, cy + 70 * s, 42 * s, '#fff')
  // 얼굴
  circle(ctx, cx, cy, 52 * s, SKIN)
  circle(ctx, cx - 20 * s, cy - 8 * s, 6 * s, '#1F2937')
  circle(ctx, cx + 20 * s, cy - 8 * s, 6 * s, '#1F2937')
  circle(ctx, cx - 34 * s, cy + 12 * s, 10 * s, '#F4A3A3')
  circle(ctx, cx + 34 * s, cy + 12 * s, 10 * s, '#F4A3A3')
  ellipse(ctx, cx - 20 * s, cy + 26 * s, 22 * s, 11 * s, 0.25, '#fff')
  ellipse(ctx, cx + 20 * s, cy + 26 * s, 22 * s, 11 * s, -0.25, '#fff')
  circle(ctx, cx, cy + 14 * s, 10 * s, '#E98B7B')
  // 모자
  ctx.beginPath()
  ctx.moveTo(cx - 66 * s, cy - 40 * s)
  ctx.quadraticCurveTo(cx - 20 * s, cy - 175 * s, cx + 100 * s, cy - 150 * s)
  ctx.quadraticCurveTo(cx + 40 * s, cy - 120 * s, cx + 66 * s, cy - 40 * s)
  ctx.closePath()
  ctx.fillStyle = RED
  ctx.fill()
  circle(ctx, cx + 100 * s, cy - 150 * s, 22 * s, '#fff')
  ctx.beginPath()
  ctx.roundRect(cx - 82 * s, cy - 70 * s, 164 * s, 42 * s, 21 * s)
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.fillStyle = '#1E5BD8'
  ctx.font = `700 ${Math.round(28 * s)}px "IBM Plex Sans KR", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('im010', cx, cy - 48 * s)
  ctx.restore()
}

/** 선물 상자 (cx = 가운데, bottom = 바닥 y). lid 0 닫힘 → 1 뚜껑이 열려 위로 날아감 */
export function gift(ctx: CanvasRenderingContext2D, cx: number, bottom: number, w: number, h: number, color: string, ribbon: string, lid = 0) {
  const x = cx - w / 2
  const top = bottom - h
  ctx.save()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(x, top, w, h, 10)
  ctx.fill()
  ctx.fillStyle = ribbon
  ctx.fillRect(cx - w * 0.08, top, w * 0.16, h)
  // 뚜껑
  const lw = w * 1.08
  const lh = h * 0.24
  ctx.translate(cx - lw / 2, top - lh + 4)
  ctx.translate(0, -lid * h * 0.9)
  ctx.rotate(-lid * 0.6)
  ctx.globalAlpha = 1 - lid * 0.6
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(0, 0, lw, lh, 8)
  ctx.fill()
  ctx.fillStyle = 'rgba(0,0,0,0.12)'
  ctx.fillRect(0, lh - 8, lw, 8)
  ctx.fillStyle = ribbon
  ctx.fillRect(lw / 2 - w * 0.08, 0, w * 0.16, lh)
  bow(ctx, lw / 2, 0, w / 260, ribbon)
  ctx.restore()
}

/** 리본 매듭 (cx, cy = 매듭 가운데) */
export function bow(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, color = RED) {
  ellipse(ctx, cx - 42 * s, cy - 22 * s, 44 * s, 24 * s, 0.5, color)
  ellipse(ctx, cx + 42 * s, cy - 22 * s, 44 * s, 24 * s, -0.5, color)
  ellipse(ctx, cx - 42 * s, cy - 22 * s, 22 * s, 10 * s, 0.5, 'rgba(0,0,0,0.15)')
  ellipse(ctx, cx + 42 * s, cy - 22 * s, 22 * s, 10 * s, -0.5, 'rgba(0,0,0,0.15)')
  ctx.beginPath()
  ctx.moveTo(cx - 8 * s, cy)
  ctx.lineTo(cx - 40 * s, cy + 60 * s)
  ctx.lineTo(cx - 20 * s, cy + 58 * s)
  ctx.lineTo(cx, cy + 6 * s)
  ctx.lineTo(cx + 20 * s, cy + 58 * s)
  ctx.lineTo(cx + 40 * s, cy + 60 * s)
  ctx.lineTo(cx + 8 * s, cy)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  circle(ctx, cx, cy - 6 * s, 16 * s, color)
}

/** 오너먼트 공 (x, y = 공 가운데). 위에 금색 고리 */
export function ornament(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = GOLD
  ctx.fillRect(x - r * 0.3, y - r - r * 0.28, r * 0.6, r * 0.32)
  ctx.beginPath()
  ctx.arc(x, y - r - r * 0.34, r * 0.16, 0, Math.PI * 2)
  ctx.strokeStyle = GOLD
  ctx.lineWidth = Math.max(2, r * 0.07)
  ctx.stroke()
  circle(ctx, x, y, r, color)
  ellipse(ctx, x - r * 0.35, y - r * 0.38, r * 0.28, r * 0.16, -0.6, 'rgba(255,255,255,0.55)')
}

export const ornamentColor = (i: number) => ORNAMENT_COLORS[i % ORNAMENT_COLORS.length]

/** 트리 위 오너먼트 자리 (트리 높이 h 기준, 가운데 x=0 · 꼭대기 y=0) — 최대 7개 */
const ORNAMENT_SPOTS: [number, number][] = [
  [-0.1, 0.3],
  [0.14, 0.42],
  [-0.22, 0.55],
  [0.24, 0.64],
  [-0.02, 0.68],
  [-0.3, 0.8],
  [0.3, 0.84],
]

/** 크리스마스 트리 (cx = 가운데, top = 별 위치, h = 별에서 줄기 끝까지). count 개 오너먼트, focus 번째는 크게 반짝 */
export function tree(ctx: CanvasRenderingContext2D, cx: number, top: number, h: number, count: number, focus = -1, t = 0) {
  ctx.save()
  // 줄기
  ctx.fillStyle = BROWN
  ctx.fillRect(cx - h * 0.06, top + h * 0.86, h * 0.12, h * 0.14)
  // 세 층
  const tiers: [number, number, number][] = [
    [0.04, 0.42, 0.2],
    [0.24, 0.66, 0.3],
    [0.46, 0.9, 0.4],
  ]
  tiers.forEach(([ty, by, hw], i) => {
    ctx.beginPath()
    ctx.moveTo(cx, top + h * ty)
    ctx.lineTo(cx + h * hw, top + h * by)
    ctx.quadraticCurveTo(cx, top + h * (by + 0.04), cx - h * hw, top + h * by)
    ctx.closePath()
    ctx.fillStyle = i % 2 === 0 ? GREEN : GREEN_DARK
    ctx.fill()
  })
  // 반짝이 줄
  ctx.strokeStyle = 'rgba(242,183,5,0.7)'
  ctx.lineWidth = Math.max(3, h * 0.008)
  for (const [y0, y1, hw] of [
    [0.3, 0.36, 0.17],
    [0.52, 0.6, 0.26],
    [0.74, 0.82, 0.35],
  ]) {
    ctx.beginPath()
    ctx.moveTo(cx - h * hw, top + h * y0)
    ctx.quadraticCurveTo(cx, top + h * (y1 + 0.03), cx + h * hw, top + h * y0 + h * 0.02)
    ctx.stroke()
  }
  // 별 (반짝)
  star(ctx, cx, top + h * 0.03, h * (0.07 + Math.sin(t * 4) * 0.004))
  // 오너먼트
  const n = Math.min(count, ORNAMENT_SPOTS.length)
  for (let i = 0; i < n; i++) {
    const [ox, oy] = ORNAMENT_SPOTS[i]
    const swing = Math.sin(t * 3 + i) * h * 0.004
    const big = i === focus
    const r = h * (big ? 0.06 : 0.04)
    if (big) circle(ctx, cx + ox * h + swing, top + oy * h, r * 1.6, 'rgba(255,240,180,0.35)')
    ornament(ctx, cx + ox * h + swing, top + oy * h, r, ornamentColor(i))
  }
  ctx.restore()
}

/** 오너먼트 자리 (그림 좌표) — 쇼츠에서 오너먼트가 카드로 커지는 출발점 */
export function treeSpot(cx: number, top: number, h: number, i: number): [number, number] {
  const [ox, oy] = ORNAMENT_SPOTS[Math.min(i, ORNAMENT_SPOTS.length - 1)]
  return [cx + ox * h, top + oy * h]
}

/** 호랑가시 잎 장식 (모서리용) */
export function holly(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ellipse(ctx, x - 26 * s, y, 34 * s, 14 * s, -0.5, GREEN)
  ellipse(ctx, x + 26 * s, y, 34 * s, 14 * s, 0.5, GREEN_DARK)
  circle(ctx, x - 8 * s, y - 10 * s, 10 * s, RED)
  circle(ctx, x + 8 * s, y - 10 * s, 10 * s, RED)
  circle(ctx, x, y + 4 * s, 10 * s, RED_DARK)
}
