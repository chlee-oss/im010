// SNS 콘텐츠 (CT-03) 카드 이미지 · 쇼츠 영상 만들기 — 브라우저 canvas 로 그린다 (서버에 프로그램을 따로 깔지 않음)
// 카드: 1080×1350 (인스타그램 4:5) PNG. 쇼츠: 1080×1920 (9:16) MP4 — 카드를 3.2초씩 넘기고 0.4초 겹쳐 바꾼다. 소리 없음
// (음악은 게시할 때 인스타그램 · 유튜브 앱의 무료 음원을 붙인다).
// 디자인: 메인 시안 B (파랑 #1E5BD8 + 흰색, IBM Plex Sans KR, 둥근 카드)
// 문구는 서버가 요금제 데이터로 만든 것(slides)과 승인 화면에서 고친 표지 제목 · 부제만 쓴다.

// 시즌 콘텐츠(theme 있음)는 snsTheme.ts 그림을 입힌 장 · 움직이는 쇼츠(선물 상자가 열리거나 오너먼트가 커지며 카드가 나옴)로 만든다.

import { GOLD, RED, THEME_PILL, bow, gift, holly, nightSky, ornament, ornamentColor, santa, snow, snowHill, tree, treeSpot } from './snsTheme'
import type { SnsChannel, SnsContent, SnsKind, SnsSlide, SnsTheme } from './types'

export const CARD_W = 1080
export const CARD_H = 1350
export const SHORT_W = 1080
export const SHORT_H = 1920

const BLUE = '#1E5BD8'
const BLUE_DARK = '#1747AE'
const TINT = '#E6EFFF'
const PAPER = '#F5F8FF'
const INK = '#111827'
const GRAY = '#4B5563'
const LIGHT = '#8B95A5'
const CORAL = '#D9432F'
const FONT = '"IBM Plex Sans KR", sans-serif'
const SITE = 'www.im010.co.kr'

const KIND_LABEL: Record<SnsKind, string> = { WEEKLY: '이번 주 추천', CHANGES: '요금제 소식', PREPAID: '선불폰', SEASON: '시즌 추천' }

export interface DeckInput {
  kind: SnsKind
  /** 시즌 테마 (시즌 콘텐츠만) */
  theme: SnsTheme | null
  /** 선불 요금제 콘텐츠 (선불충전 안내 장을 넣는다) */
  prepaid: boolean
  title: string
  subtitle: string | null
  basisDate: string
  moreCount: number
  slides: SnsSlide[]
  prepaidChargeText: string
}

export type DeckPage = { type: 'cover' } | { type: 'plan'; slide: SnsSlide } | { type: 'prepaid' } | { type: 'closing' }

/** 장 순서: 표지 → 요금제 → (선불폰이면 충전 안내) → 마무리 */
export function deckPages(d: DeckInput): DeckPage[] {
  return [
    { type: 'cover' },
    ...d.slides.map((slide): DeckPage => ({ type: 'plan', slide })),
    ...(d.prepaid ? [{ type: 'prepaid' } as DeckPage] : []),
    { type: 'closing' },
  ]
}

/** "2026-12-14" → "2026.12.14" */
const dot = (iso: string) => iso.replaceAll('-', '.')
const font = (weight: number, size: number) => `${weight} ${size}px ${FONT}`

// ---------- 글꼴 ----------

let sheet: Promise<void> | null = null

/** IBM Plex Sans KR 을 불러온다 (Google Fonts 는 글자 묶음별로 나눠 주므로, 그릴 글자를 넘겨 그 묶음을 받는다) */
export async function loadFont(texts: string): Promise<void> {
  if (!sheet) {
    sheet = new Promise((resolve) => {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;600;700&display=block'
      link.onload = () => resolve()
      link.onerror = () => resolve() // 못 받으면 기본 글꼴로 그린다
      document.head.appendChild(link)
    })
  }
  await sheet
  await Promise.all([400, 600, 700].map((w) => document.fonts.load(font(w, 40), texts).catch(() => [])))
}

/** 카드에 들어갈 모든 글자 (글꼴 묶음 받기용) */
export function deckText(d: DeckInput): string {
  return [
    d.title,
    d.subtitle ?? '',
    KIND_LABEL[d.kind],
    d.theme ? THEME_PILL[d.theme] : '',
    d.prepaidChargeText,
    ...d.slides.flatMap((s) => [s.partnerName, s.planName, s.spec, s.line, s.priceMain, s.priceNote ?? '', s.badge ?? '']),
    '0123456789.,·/()+% 광고 기준 가격 제휴사 사정에 따라 바뀔 수 있어요 자세한 내용은 에서 확인해 보세요 더 많은 요금제는 비교해 외 개 요금제가 더 있어요',
    '선불충전 선불요금제 알뜰폰 요금제 비교 im010 www.im010.co.kr',
  ].join(' ')
}

// ---------- 그리기 도우미 ----------

/** 너비에 맞춰 줄 나누기 (띄어쓰기 기준, 너무 긴 낱말은 글자 단위). 줄 수를 넘으면 마지막 줄 끝을 … 로 */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const lines: string[] = []
  let cur = ''
  const push = (w: string) => {
    const next = cur ? cur + ' ' + w : w
    if (ctx.measureText(next).width <= maxW) {
      cur = next
      return
    }
    if (cur) lines.push(cur)
    cur = ''
    if (ctx.measureText(w).width <= maxW) {
      cur = w
      return
    }
    for (const ch of w) {
      if (ctx.measureText(cur + ch).width > maxW) {
        lines.push(cur)
        cur = ''
      }
      cur += ch
    }
  }
  for (const w of text.split(/\s+/).filter(Boolean)) push(w)
  if (cur) lines.push(cur)
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  let last = kept[maxLines - 1]
  while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1)
  kept[maxLines - 1] = last + '…'
  return kept
}

/** 여러 줄 쓰기. 다음 줄 y 를 돌려준다 */
function lines(ctx: CanvasRenderingContext2D, ls: string[], x: number, y: number, lineH: number): number {
  ls.forEach((l, i) => ctx.fillText(l, x, y + i * lineH))
  return y + ls.length * lineH
}

function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, opts: { size: number; fg: string; bg?: string; stroke?: string; padX?: number; h?: number }) {
  ctx.font = font(600, opts.size)
  const padX = opts.padX ?? 26
  const h = opts.h ?? Math.round(opts.size * 1.7)
  const w = ctx.measureText(text).width + padX * 2
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, h / 2)
  if (opts.bg) {
    ctx.fillStyle = opts.bg
    ctx.fill()
  }
  if (opts.stroke) {
    ctx.strokeStyle = opts.stroke
    ctx.lineWidth = 3
    ctx.stroke()
  }
  ctx.fillStyle = opts.fg
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x + padX, y + h / 2 + 1)
  ctx.textBaseline = 'alphabetic'
  return w
}

// ---------- 장 그리기 (1080×1350) ----------

function drawCover(ctx: CanvasRenderingContext2D, d: DeckInput) {
  ctx.fillStyle = BLUE
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  ctx.fillStyle = 'rgba(255,255,255,0.07)'
  ctx.beginPath()
  ctx.arc(1000, 240, 330, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(120, 1260, 220, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#fff'
  ctx.font = font(700, 60)
  ctx.fillText('im010', 80, 140)
  pill(ctx, '광고', 880, 92, { size: 30, fg: '#fff', stroke: 'rgba(255,255,255,0.8)' })

  pill(ctx, KIND_LABEL[d.kind], 80, 430, { size: 38, fg: '#fff', bg: 'rgba(255,255,255,0.18)' })
  ctx.fillStyle = '#fff'
  ctx.font = font(700, 96)
  let y = lines(ctx, wrap(ctx, d.title, 920, 3), 80, 620, 122)
  if (d.subtitle) {
    ctx.fillStyle = TINT
    ctx.font = font(600, 52)
    lines(ctx, wrap(ctx, d.subtitle, 920, 2), 80, y + 30, 70)
  }

  ctx.font = font(400, 34)
  ctx.fillStyle = TINT
  ctx.fillText(`${dot(d.basisDate)} 가격 기준`, 80, 1250)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#fff'
  ctx.font = font(600, 34)
  ctx.fillText(SITE, 1000, 1250)
  ctx.textAlign = 'left'
}

/** 요금제 한 장. onDark 면 배경을 칠하지 않고(시즌 그림 배경 위) 바깥 글자를 흰색으로 쓴다 */
function drawPlan(ctx: CanvasRenderingContext2D, d: DeckInput, s: SnsSlide, no: number, total: number, onDark = false) {
  if (!onDark) {
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, CARD_W, CARD_H)
  }
  ctx.fillStyle = onDark ? '#fff' : BLUE
  ctx.font = font(700, 46)
  ctx.fillText('im010', 80, 112)
  ctx.textAlign = 'right'
  ctx.fillStyle = onDark ? TINT : GRAY
  ctx.font = font(400, 32)
  ctx.fillText(`${no} / ${total}`, 1000, 110)
  ctx.textAlign = 'left'

  ctx.beginPath()
  ctx.roundRect(60, 170, 960, 1020, 44)
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.strokeStyle = '#D6E2FB'
  ctx.lineWidth = 3
  ctx.stroke()

  const x = 120
  let y = 250
  if (s.badge) {
    const drop = s.badge.startsWith('가격')
    pill(ctx, s.badge, x, y - 6, { size: 34, fg: drop ? CORAL : BLUE, bg: drop ? '#FFECE8' : TINT })
    y += 96
  }
  ctx.fillStyle = GRAY
  ctx.font = font(600, 40)
  ctx.fillText(s.partnerName, x, y + 20)
  y += 96
  ctx.fillStyle = INK
  ctx.font = font(700, 62)
  y = lines(ctx, wrap(ctx, s.planName, 840, 2), x, y, 80)
  y += 30
  ctx.fillStyle = BLUE
  ctx.font = font(700, 56)
  y = lines(ctx, wrap(ctx, s.spec, 840, 2), x, y, 70)
  ctx.fillStyle = GRAY
  ctx.font = font(400, 36)
  y = lines(ctx, wrap(ctx, s.line, 840, 2), x, y + 6, 52)

  y += 26
  ctx.fillStyle = '#E5E7EB'
  ctx.fillRect(x, y, 840, 3)
  y += 120
  ctx.fillStyle = BLUE_DARK
  ctx.font = font(700, 116)
  ctx.fillText(s.priceMain, x, y)
  if (s.priceNote) {
    ctx.fillStyle = INK
    ctx.font = font(600, 44)
    lines(ctx, wrap(ctx, s.priceNote, 840, 1), x, y + 80, 58)
  }

  ctx.fillStyle = LIGHT
  ctx.font = font(400, 30)
  ctx.fillText(`${dot(d.basisDate)} 기준 · 제휴사 사정에 따라 바뀔 수 있어요`, x, 1150)
  ctx.textAlign = 'center'
  ctx.fillStyle = onDark ? '#fff' : GRAY
  ctx.font = font(400, 32)
  ctx.fillText('자세한 내용은 im010에서 확인해 보세요', CARD_W / 2, 1268)
  ctx.textAlign = 'left'
}

function drawPrepaid(ctx: CanvasRenderingContext2D, d: DeckInput) {
  ctx.fillStyle = TINT
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  ctx.fillStyle = BLUE
  ctx.font = font(700, 46)
  ctx.fillText('im010', 80, 112)
  ctx.textAlign = 'center'
  ctx.fillStyle = BLUE
  ctx.font = font(700, 84)
  ctx.fillText('선불충전', CARD_W / 2, 520)
  ctx.fillStyle = INK
  ctx.font = font(600, 56)
  lines(ctx, wrap(ctx, d.prepaidChargeText, 880, 3), CARD_W / 2, 650, 80)
  ctx.fillStyle = GRAY
  ctx.font = font(400, 34)
  ctx.fillText('선불요금제 비교는 im010에서', CARD_W / 2, 1180)
  ctx.fillText(SITE + '/prepaid', CARD_W / 2, 1232)
  ctx.textAlign = 'left'
}

/** 마무리 장. onDark 면 배경을 칠하지 않는다 (시즌 그림 배경 위) */
function drawClosing(ctx: CanvasRenderingContext2D, d: DeckInput, onDark = false) {
  if (!onDark) {
    ctx.fillStyle = BLUE
    ctx.fillRect(0, 0, CARD_W, CARD_H)
    ctx.fillStyle = 'rgba(255,255,255,0.07)'
    ctx.beginPath()
    ctx.arc(980, 1180, 320, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.textAlign = 'center'
  ctx.fillStyle = TINT
  ctx.font = font(600, 56)
  ctx.fillText('더 많은 요금제는', CARD_W / 2, 470)
  ctx.fillStyle = '#fff'
  ctx.font = font(700, 88)
  ctx.fillText('im010에서', CARD_W / 2, 600)
  ctx.fillText('비교해 보세요', CARD_W / 2, 712)
  if (d.moreCount > 0) {
    ctx.fillStyle = TINT
    ctx.font = font(600, 44)
    ctx.fillText(`외 ${d.moreCount}개 요금제가 더 있어요`, CARD_W / 2, 820)
  }
  ctx.textAlign = 'left'
  ctx.font = font(700, 50)
  const w = ctx.measureText(SITE).width + 100
  ctx.beginPath()
  ctx.roundRect((CARD_W - w) / 2, 900, w, 104, 52)
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.fillStyle = BLUE
  ctx.textAlign = 'center'
  ctx.fillText(SITE, CARD_W / 2, 970)
  ctx.fillStyle = TINT
  ctx.font = font(400, 32)
  ctx.fillText(`#광고 · ${dot(d.basisDate)} 가격 기준`, CARD_W / 2, 1250)
  ctx.textAlign = 'left'
}

// ---------- 시즌 장 (크리스마스 산타 · 트리) ----------

function seasonCover(ctx: CanvasRenderingContext2D, d: DeckInput, theme: SnsTheme) {
  nightSky(ctx, CARD_W, CARD_H)
  snow(ctx, CARD_W, CARD_H, 0, 60, 3)
  snowHill(ctx, CARD_W, 1150, 200)

  ctx.fillStyle = '#fff'
  ctx.font = font(700, 60)
  ctx.fillText('im010', 80, 140)
  pill(ctx, '광고', 880, 92, { size: 30, fg: '#fff', stroke: 'rgba(255,255,255,0.8)' })
  pill(ctx, THEME_PILL[theme], 80, 280, { size: 38, fg: '#fff', bg: RED })

  ctx.fillStyle = '#fff'
  ctx.font = font(700, 84)
  let y = lines(ctx, wrap(ctx, d.title, 920, 3), 80, 460, 106)
  if (d.subtitle) {
    ctx.fillStyle = TINT
    ctx.font = font(600, 48)
    y = lines(ctx, wrap(ctx, d.subtitle, 920, 2), 80, y + 16, 64)
  }

  // 그림은 제목 아래 남은 자리를 채운다 (바닥 = 눈 언덕 1185)
  const room = 1185 - (y + 30)
  gift(ctx, 200, 1185, 210, 160, RED, GOLD)
  gift(ctx, 390, 1185, 140, 110, '#2F6FE4', '#fff')
  if (theme === 'XMAS_SANTA') {
    const s = Math.max(0.5, Math.min(0.9, room / 470))
    santa(ctx, 730, 1185 - 290 * s, s)
  } else {
    const h = Math.max(280, Math.min(480, room))
    tree(ctx, 760, 1185 - h, h, d.slides.length)
  }

  ctx.font = font(400, 34)
  ctx.fillStyle = BLUE_DARK
  ctx.fillText(`${dot(d.basisDate)} 가격 기준`, 80, 1290)
  ctx.textAlign = 'right'
  ctx.font = font(600, 34)
  ctx.fillText(SITE, 1000, 1290)
  ctx.textAlign = 'left'
}

function seasonPlan(ctx: CanvasRenderingContext2D, d: DeckInput, theme: SnsTheme, s: SnsSlide, no: number, total: number) {
  nightSky(ctx, CARD_W, CARD_H)
  snow(ctx, CARD_W, CARD_H, 0, 50, 11 + no)
  drawPlan(ctx, d, s, no, total, true)
  if (theme === 'XMAS_SANTA') {
    bow(ctx, CARD_W / 2, 182, 1.05, RED)
  } else {
    ctx.strokeStyle = GOLD
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(CARD_W / 2, 0)
    ctx.lineTo(CARD_W / 2, 140)
    ctx.stroke()
    ornament(ctx, CARD_W / 2, 186, 38, ornamentColor(no - 2))
  }
  holly(ctx, 965, 1196, 0.9)
}

function seasonPrepaid(ctx: CanvasRenderingContext2D, d: DeckInput) {
  drawPrepaid(ctx, d)
  holly(ctx, 130, 250, 1.1)
  holly(ctx, 950, 250, 1.1)
}

function seasonClosing(ctx: CanvasRenderingContext2D, d: DeckInput, theme: SnsTheme) {
  nightSky(ctx, CARD_W, CARD_H)
  snow(ctx, CARD_W, CARD_H, 0, 60, 5)
  if (theme === 'XMAS_SANTA') santa(ctx, 500, 260, 0.42)
  else tree(ctx, CARD_W / 2, 100, 290, d.slides.length)
  drawClosing(ctx, d, true)
}

/** 한 장을 canvas(1080×1350)에 그린다 */
export function drawPage(canvas: HTMLCanvasElement, d: DeckInput, page: DeckPage, index: number, total: number) {
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, CARD_W, CARD_H)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  if (d.theme) {
    if (page.type === 'cover') seasonCover(ctx, d, d.theme)
    else if (page.type === 'plan') seasonPlan(ctx, d, d.theme, page.slide, index + 1, total)
    else if (page.type === 'prepaid') seasonPrepaid(ctx, d)
    else seasonClosing(ctx, d, d.theme)
    return
  }
  if (page.type === 'cover') drawCover(ctx, d)
  else if (page.type === 'plan') drawPlan(ctx, d, page.slide, index + 1, total)
  else if (page.type === 'prepaid') drawPrepaid(ctx, d)
  else drawClosing(ctx, d)
}

/** 모든 장을 그린 canvas 목록 */
export async function renderDeck(d: DeckInput): Promise<HTMLCanvasElement[]> {
  await loadFont(deckText(d))
  const pages = deckPages(d)
  return pages.map((p, i) => {
    const c = document.createElement('canvas')
    drawPage(c, d, p, i, pages.length)
    return c
  })
}

export function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('이미지를 만들지 못했습니다'))), 'image/png'))
}

// ---------- 쇼츠 (1080×1920) ----------

const SLIDE_SEC = 3.2
const FADE_SEC = 0.4
/** 서버 업로드 한도(5MB) 안에 들도록 */
const MAX_VIDEO_BYTES = 4.7 * 1024 * 1024
/** 시즌 쇼츠 장면 길이 (초): 표지 · 요금제 · 선불 안내 · 마무리 */
const SEASON_SEC = { cover: 3.5, plan: 3.0, prepaid: 3.0, closing: 3.5 }
/** 시즌 쇼츠: 장면 처음 이만큼은 상자 · 오너먼트에서 카드가 나오는 움직임 */
const POP_START = 0.45
const POP_SEC = 0.55
const CARD_Y = 285

/** 쇼츠 위아래 띠 (일반: 파란 바탕, 시즌: 밤하늘 + 내리는 눈) */
function shortBand(ctx: CanvasRenderingContext2D, theme: SnsTheme | null, t: number) {
  if (theme) {
    nightSky(ctx, SHORT_W, SHORT_H)
    snow(ctx, SHORT_W, SHORT_H, t, 90, 21)
  } else {
    ctx.fillStyle = BLUE_DARK
    ctx.fillRect(0, 0, SHORT_W, SHORT_H)
  }
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  ctx.font = font(700, 76)
  ctx.fillText('im010', SHORT_W / 2, 160)
  ctx.fillStyle = TINT
  ctx.font = font(400, 40)
  ctx.fillText(theme ? '메리 크리스마스 · 알뜰폰 요금제 비교' : '알뜰폰 요금제 비교', SHORT_W / 2, 225)
  ctx.fillStyle = '#fff'
  ctx.font = font(600, 46)
  ctx.fillText(SITE, SHORT_W / 2, 1760)
  ctx.fillStyle = TINT
  ctx.font = font(400, 32)
  ctx.fillText('#광고', SHORT_W / 2, 1830)
  ctx.textAlign = 'left'
}

/** 쇼츠 한 화면 (일반 쇼츠: 띠 + 가운데 카드) */
function shortFrame(card: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = SHORT_W
  c.height = SHORT_H
  const ctx = c.getContext('2d')!
  shortBand(ctx, null, 0)
  ctx.drawImage(card, 0, CARD_Y, CARD_W, CARD_H)
  return c
}

/** MP4 로 녹화할 수 있는 형식 (Chrome 126 이상). 없으면 null */
export function mp4Type(): string | null {
  if (typeof MediaRecorder === 'undefined') return null
  return ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t)) ?? null
}

interface Scene {
  dur: number
  page: DeckPage
}

function seasonScenes(d: DeckInput): Scene[] {
  return deckPages(d).map((page) => ({ page, dur: SEASON_SEC[page.type] }))
}

/** 쇼츠 길이 (초) */
export function shortDuration(d: DeckInput): number {
  return d.theme ? seasonScenes(d).reduce((n, s) => n + s.dur, 0) : deckPages(d).length * SLIDE_SEC
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const easeOut = (v: number) => 1 - (1 - v) ** 3

/** 카드를 (cx, cy) 가운데에 scale 배율로 */
function drawCard(ctx: CanvasRenderingContext2D, card: HTMLCanvasElement, cx: number, cy: number, scale: number, alpha = 1) {
  if (alpha <= 0 || scale <= 0) return
  ctx.save()
  ctx.globalAlpha = alpha
  const w = CARD_W * scale
  const h = CARD_H * scale
  ctx.drawImage(card, cx - w / 2, cy - h / 2, w, h)
  ctx.restore()
}

/** 시즌 쇼츠 t초 화면: 요금제 장은 선물 상자가 열리거나(산타) 트리 오너먼트가 커지며(트리) 카드가 나온다 */
function seasonDrawer(d: DeckInput, theme: SnsTheme, cards: HTMLCanvasElement[]) {
  const scenes = seasonScenes(d)
  const starts = scenes.map((_, i) => scenes.slice(0, i).reduce((n, s) => n + s.dur, 0))
  const midX = SHORT_W / 2
  const midY = CARD_Y + CARD_H / 2
  return (ctx: CanvasRenderingContext2D, t: number) => {
    let i = scenes.length - 1
    while (i > 0 && t < starts[i]) i--
    const local = t - starts[i]
    const scene = scenes[i]
    shortBand(ctx, theme, t)

    if (scene.page.type === 'cover') {
      drawCard(ctx, cards[0], midX, midY, 1 + 0.03 * (local / scene.dur))
      return
    }
    // 앞 장면 카드가 사라진다
    const prevFade = clamp01(1 - local / 0.35)
    if (prevFade > 0) drawCard(ctx, cards[i - 1], midX, midY, 1, prevFade)

    if (scene.page.type !== 'plan') {
      drawCard(ctx, cards[i], midX, midY, 1, clamp01(local / FADE_SEC))
      return
    }
    const no = i - 1 // 요금제 순번 (0부터)
    const pop = easeOut(clamp01((local - POP_START) / POP_SEC))
    let fromX = midX
    let fromY = midY + 220
    if (theme === 'XMAS_SANTA') {
      ctx.save()
      ctx.globalAlpha = 1 - pop
      gift(ctx, midX, midY + 330, 340, 260, ornamentColor(no), no % 2 ? '#fff' : GOLD, easeOut(clamp01((local - 0.1) / 0.45)))
      ctx.restore()
    } else {
      const top = CARD_Y + 120
      const h = 1150
      ;[fromX, fromY] = treeSpot(midX, top, h, no)
      ctx.save()
      ctx.globalAlpha = 1 - pop
      tree(ctx, midX, top, h, Math.min(d.slides.length, 7), no, t)
      ctx.restore()
    }
    if (pop > 0) drawCard(ctx, cards[i], fromX + (midX - fromX) * pop, fromY + (midY - fromY) * pop, 0.08 + 0.92 * pop, Math.min(1, pop * 1.6))
  }
}

/** 일반 쇼츠 t초 화면: 카드를 3.2초씩 넘기고 0.4초 겹쳐 바꾼다 */
function plainDrawer(cards: HTMLCanvasElement[]) {
  const frames = cards.map(shortFrame)
  return (ctx: CanvasRenderingContext2D, t: number) => {
    const i = Math.min(frames.length - 1, Math.floor(t / SLIDE_SEC))
    const local = t - i * SLIDE_SEC
    ctx.globalAlpha = 1
    ctx.drawImage(frames[i], 0, 0)
    if (i < frames.length - 1 && local > SLIDE_SEC - FADE_SEC) {
      ctx.globalAlpha = (local - (SLIDE_SEC - FADE_SEC)) / FADE_SEC
      ctx.drawImage(frames[i + 1], 0, 0)
      ctx.globalAlpha = 1
    }
  }
}

/**
 * 쇼츠 영상을 녹화한다. cards 는 renderDeck 결과, canvas 는 화면에 보이는 미리보기 (녹화되는 장면이 그대로 보인다).
 * 실제 시간만큼 걸리고, 녹화 중 다른 탭으로 가면 화면이 멈춰 실패로 끝낸다. 4.7MB 를 넘으면 화질을 낮춰 한 번 더 녹화한다.
 */
export async function recordShort(d: DeckInput, cards: HTMLCanvasElement[], canvas: HTMLCanvasElement, onProgress?: (sec: number, total: number) => void): Promise<Blob> {
  const type = mp4Type()
  if (!type) throw new Error('이 브라우저는 MP4 녹화를 지원하지 않습니다. 최신 Chrome에서 승인해 주세요')
  const draw = d.theme ? seasonDrawer(d, d.theme, cards) : plainDrawer(cards)
  const total = shortDuration(d)
  // 길이에 맞춰 비트레이트를 정한다 (용량 = 비트레이트 × 길이)
  const fit = Math.floor((MAX_VIDEO_BYTES * 8 * 0.85) / total)
  for (const bitrate of [Math.min(1_500_000, fit), Math.min(900_000, Math.floor(fit * 0.6))]) {
    const blob = await recordOnce(draw, total, canvas, type, bitrate, onProgress)
    if (blob.size <= MAX_VIDEO_BYTES) return blob
  }
  throw new Error('쇼츠 영상이 5MB를 넘었습니다. 다시 시도해 주세요')
}

function recordOnce(
  draw: (ctx: CanvasRenderingContext2D, t: number) => void,
  total: number,
  canvas: HTMLCanvasElement,
  type: string,
  bitrate: number,
  onProgress?: (sec: number, total: number) => void,
): Promise<Blob> {
  canvas.width = SHORT_W
  canvas.height = SHORT_H
  const ctx = canvas.getContext('2d')!
  const stream = canvas.captureStream(30)
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrate })
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)

  return new Promise((resolve, reject) => {
    let failed = false
    let raf = 0
    const onHidden = () => {
      if (document.hidden) {
        failed = true
        cancelAnimationFrame(raf)
        rec.stop()
      }
    }
    document.addEventListener('visibilitychange', onHidden)
    rec.onstop = () => {
      document.removeEventListener('visibilitychange', onHidden)
      stream.getTracks().forEach((t) => t.stop())
      if (failed) reject(new Error('녹화 중에 다른 탭으로 이동해 영상이 끊겼습니다. 이 탭을 연 채로 다시 시도해 주세요'))
      else resolve(new Blob(chunks, { type: 'video/mp4' }))
    }
    draw(ctx, 0)
    rec.start(1000)
    const start = performance.now()
    const tick = () => {
      if (failed) return
      const t = (performance.now() - start) / 1000
      draw(ctx, Math.min(t, total))
      onProgress?.(Math.min(t, total), total)
      if (t < total + 0.3) raf = requestAnimationFrame(tick)
      else rec.stop()
    }
    raf = requestAnimationFrame(tick)
  })
}

// ---------- 캡션 ----------

const UTM_SOURCE: Record<SnsChannel, string> = { FACEBOOK: 'facebook', INSTAGRAM: 'instagram', YOUTUBE: 'youtube' }

/** 채널별 링크 (유입 통계 utm_source 로 구분) */
export function channelLink(c: Pick<SnsContent, 'linkPath' | 'campaign'>, channel: SnsChannel): string {
  return `https://${SITE}${c.linkPath}?utm_source=${UTM_SOURCE[channel]}&utm_medium=social&utm_campaign=${encodeURIComponent(c.campaign)}`
}

/** 인스타그램 프로필 링크 (본문 링크를 누를 수 없어 프로필 링크로 안내) */
export const INSTAGRAM_PROFILE_LINK = `https://${SITE}/?utm_source=instagram&utm_medium=social&utm_campaign=profile`

/** 채널별 게시글: 캡션 + 링크 안내 + 해시태그 */
export function channelCaption(c: Pick<SnsContent, 'caption' | 'linkPath' | 'campaign'>, hashtags: string[], channel: SnsChannel): string {
  const link = channel === 'INSTAGRAM' ? '자세한 내용은 프로필 링크에서 확인해 보세요.' : `자세한 내용: ${channelLink(c, channel)}`
  const tags = hashtags.map((t) => '#' + t).join(' ')
  return `${c.caption.trim()}\n${link}\n\n${tags}${channel === 'YOUTUBE' ? ' #Shorts' : ''}`
}

/** 유튜브 쇼츠 제목 (100자 제한) */
export function youtubeTitle(c: Pick<SnsContent, 'title' | 'subtitle'>): string {
  return `${c.title}${c.subtitle ? ' | ' + c.subtitle : ''} #광고`.slice(0, 100)
}

// ---------- ZIP (압축 없이 묶기) ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** 파일 여러 개를 ZIP 하나로 (압축하지 않음 — 이미지 · 영상은 이미 압축돼 있다) */
export function zip(files: { name: string; data: Uint8Array }[]): Blob {
  const enc = new TextEncoder()
  const now = new Date()
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const parts: BlobPart[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const f of files) {
    const name = enc.encode(f.name)
    const crc = crc32(f.data)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true) // 이름 UTF-8
    local.setUint16(8, 0, true)
    local.setUint16(10, time, true)
    local.setUint16(12, date, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, f.data.length, true)
    local.setUint32(22, f.data.length, true)
    local.setUint16(26, name.length, true)
    local.setUint16(28, 0, true)
    parts.push(local.buffer, name as BlobPart, f.data as BlobPart)

    const cd = new DataView(new ArrayBuffer(46))
    cd.setUint32(0, 0x02014b50, true)
    cd.setUint16(4, 20, true)
    cd.setUint16(6, 20, true)
    cd.setUint16(8, 0x0800, true)
    cd.setUint16(10, 0, true)
    cd.setUint16(12, time, true)
    cd.setUint16(14, date, true)
    cd.setUint32(16, crc, true)
    cd.setUint32(20, f.data.length, true)
    cd.setUint32(24, f.data.length, true)
    cd.setUint16(28, name.length, true)
    cd.setUint32(42, offset, true)
    const entry = new Uint8Array(46 + name.length)
    entry.set(new Uint8Array(cd.buffer), 0)
    entry.set(name, 46)
    central.push(entry)
    offset += 30 + name.length + f.data.length
  }
  const cdSize = central.reduce((n, e) => n + e.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, cdSize, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...(central as BlobPart[]), end.buffer], { type: 'application/zip' })
}

/** 파일 내려받기 */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
