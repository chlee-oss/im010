#!/usr/bin/env node
// 검색 노출용 미리 렌더링 (vite build 다음에 실행 — package.json "build")
//
// dist/index.html(빌드 결과)을 틀로 삼아 주요 경로마다 <title> · description · canonical · og:* 와
// 본문 텍스트(#root 안)를 채운 정적 HTML 을 만든다. 브라우저에서는 React(createRoot)가 #root 를 새로 그리므로
// 미리 넣은 본문은 검색엔진 · 미리보기(카카오톡 · 슬랙 등)용이다.
//
// 데이터는 빌드할 때 운영 API(PRERENDER_API, 기본 https://www.im010.co.kr)에서 받는다.
// 받지 못하면 빌드를 멈춘다 — 인터넷 없이 빌드할 때만 PRERENDER_OFFLINE=1 (데이터 없는 화면만 만든다, 배포 금지).
//
// 결과 (nginx deploy/nginx/im010.conf 와 짝):
//   index.html                     메인
//   faq/ · ai/ · ai/<카테고리>/ · terms/<service|privacy>/ · out/(noindex)   각 index.html
//   weekly/ · postpaid/ · prepaid/ · internet/ · new/   서비스별 랜딩 각 index.html
//   postpaid/<제휴사 코드>/index.html   제휴사별 후불 요금제 (im010 <제휴사> 요금제)
//   plans/<id>/index.html          게시 중 요금제
//   _gone/plans/<id>/index.html    판매 종료 요금제 → nginx 가 410 으로 내려준다 (noindex)
//   ai/posts/<id>/index.html       알뜰AI 글 (주소의 slug 부분은 nginx 가 무시, canonical 은 정식 slug)
//   _shell.html                    빌드 뒤 새로 생긴 요금제 · 글에 쓰는 SPA 틀 (기본 메타)
//   메인 · _shell.html 의 제목 · 설명 · og:title · og:description = 백오피스 검색엔진설정(/api/site-meta).
//   운영에서는 nginx 가 이 두 화면을 api(/api/site-html/*)로 넘겨 저장 1분 안에 최신 값으로 바꿔 응답한다
//   404.html                       없는 경로 (noindex, 상태 코드 404)
//   robots.txt 는 public/ 그대로. sitemap.xml 은 im010-api 가 DB 기준으로 그때그때 만든다 (SitemapController)

import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// 금주의 요금을 추천해요 규칙 — 화면(src/lib/weeklyTabs.js)과 같은 파일. 운영 서버 매일 재생성은 이 스크립트 옆에 둔 사본을 쓴다
const HERE = dirname(fileURLToPath(import.meta.url))
const WEEKLY_TABS = await access(join(HERE, 'weeklyTabs.js')).then(
  () => join(HERE, 'weeklyTabs.js'),
  () => join(HERE, '..', 'src', 'lib', 'weeklyTabs.js'),
)
const { pickWeeklyTabs } = await import(pathToFileURL(WEEKLY_TABS).href)
// 서비스 메뉴 — 화면(src/lib/serviceMenu.js)과 같은 파일 (운영 서버는 이 스크립트 옆 사본)
const SERVICE_MENU_FILE = await access(join(HERE, 'serviceMenu.js')).then(
  () => join(HERE, 'serviceMenu.js'),
  () => join(HERE, '..', 'src', 'lib', 'serviceMenu.js'),
)
const { SERVICE_MENU } = await import(pathToFileURL(SERVICE_MENU_FILE).href)

// 제휴사 노출 순서(날마다 회전) — 화면(src/lib/partnerOrder.js)과 같은 파일. 운영 서버에 사본이 아직 없으면
// (deploy/scripts/setup-prerender.sh 파일 목록 갱신 전) 재생성이 멈추지 않도록 기준 순서 그대로 쓴다
const rotateByDay = await (async () => {
  for (const p of [join(HERE, 'partnerOrder.js'), join(HERE, '..', 'src', 'lib', 'partnerOrder.js')]) {
    try {
      await access(p)
      return (await import(pathToFileURL(p).href)).rotateByDay
    } catch {
      // 다음 후보
    }
  }
  console.warn('[prerender] partnerOrder.js 가 없어 제휴사를 기준 순서(sort_order)로 씁니다')
  return (list) => [...list]
})()

// 요금제 변화(NEW · 가격 인하 · /new 막 등장했어요) — 화면(src/lib/planChanges.js)과 같은 파일, partnerOrder.js 를 함께 쓴다.
// 운영 서버에 사본이 아직 없으면 /new 미리 렌더링만 건너뛴다 (그 주소는 화면 틀로 열린다)
const planChanges = await (async () => {
  for (const p of [join(HERE, 'planChanges.js'), join(HERE, '..', 'src', 'lib', 'planChanges.js')]) {
    try {
      await access(p)
      return await import(pathToFileURL(p).href)
    } catch {
      // 다음 후보
    }
  }
  console.warn('[prerender] planChanges.js 가 없어 /new(막 등장했어요) 미리 렌더링을 건너뜁니다')
  return null
})()

const SITE = 'https://www.im010.co.kr'
const API = (process.env.PRERENDER_API || SITE).replace(/\/$/, '')
const OFFLINE = process.env.PRERENDER_OFFLINE === '1'
// 결과 폴더 · HTML 틀. 기본은 vite 빌드 결과(dist/, 틀 = dist/index.html).
// 운영 서버 매일 재생성(deploy/prerender/im010-prerender.sh)은 빈 작업 폴더 + 배포된 web/_shell.html 을 넘긴다
const DIST = process.env.PRERENDER_DIST || join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const TEMPLATE = process.env.PRERENDER_TEMPLATE || join(DIST, 'index.html')
const OG_IMAGE = `${SITE}/og-default.png`
const SITE_NAME = 'im010'
const BASE_TITLE = 'im010 — 알뜰폰 요금비교'
// description · og:description 은 80자 이내 (네이버 서치어드바이저 권장). index.html 기본값과 같게 둔다
const DESC_MAX = 80
const BASE_DESC = '7개 제휴사 알뜰폰 후불 · 선불 요금제와 인터넷 상품을 한눈에 비교하고 최저가 요금제를 찾아보세요.'
const TERMS = { service: ['SERVICE', '이용약관'], privacy: ['PRIVACY', '개인정보처리방침'] }

// ---------- 공통 ----------

const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

const won = (n) => (n == null ? '-' : Number(n).toLocaleString('ko-KR'))
const len = (s) => [...s].length
/** 한 줄로 · max 자 이내. 넘치면 가능한 한 띄어쓰기에서 자르고 … */
const oneLine = (s, max = DESC_MAX) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim()
  if (len(t) <= max) return t
  const cut = [...t].slice(0, max - 1).join('')
  const sp = cut.lastIndexOf(' ')
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s·,/:—-]+$/, '')}…`
}
/** 앞 조각부터 이어 붙여 max 자를 넘기 전까지만 (첫 조각이 이미 길면 oneLine 으로 자름) */
const fit = (parts, max = DESC_MAX) => {
  const list = parts.filter(Boolean)
  let out = ''
  for (const p of list) {
    if (len(out + p) > max) break
    out += p
  }
  return out ? out.trim() : oneLine(list[0] ?? '', max)
}
const ymd = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
/** ISO → 2026.10.15 (한국 시간) */
const kDate = (iso) => {
  if (!iso) return ''
  const p = Object.fromEntries(ymd.formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return `${p.year}.${p.month}.${p.day}`
}

const planPrice = (p) => (p.planType === 'POSTPAID' ? p.monthlyPrice : p.chargePrice)
const planUnit = (p) => (p.planType === 'POSTPAID' ? '원 / 월' : p.validDays ? `원 / ${p.validDays}일` : '원')
const postPath = (c) => `/ai/posts/${c.id}/${encodeURIComponent(c.slug)}`
const absUrl = (u) => (!u ? null : /^https?:\/\//.test(u) ? u : `${SITE}${u.startsWith('/') ? '' : '/'}${u}`)

async function getJson(path, { allow404 = false } = {}) {
  const res = await fetch(`${API}${path}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) })
  if (res.status === 204) return null
  if (res.status === 404 && allow404) return null
  if (!res.ok) throw new Error(`${res.status} ${API}${path}`)
  return res.json()
}

/** 동시에 n 개씩 */
async function mapLimit(items, n, fn) {
  const out = new Array(items.length)
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++
        out[k] = await fn(items[k])
      }
    }),
  )
  return out
}

// ---------- HTML 틀 ----------

const template = await readFile(TEMPLATE, 'utf8')
if (!template.includes('<div id="root"></div>')) throw new Error(`${TEMPLATE} 에 <div id="root"></div> 가 없습니다 (미리 렌더링 전 틀이어야 함)`)

/** 틀에서 페이지마다 바뀌는 메타를 지운다 (index.html 의 기본값) */
const stripped = template
  .replace(/\s*<title>[\s\S]*?<\/title>/, '')
  .replace(/\s*<meta\s+name="description"[^>]*>/g, '')
  .replace(/\s*<meta\s+name="robots"[^>]*>/g, '')
  .replace(/\s*<meta\s+property="og:(title|description|url|type|image)[^"]*"[^>]*>/g, '')
  .replace(/\s*<meta\s+name="twitter:[^"]*"[^>]*>/g, '')
  .replace(/\s*<link\s+rel="canonical"[^>]*>/g, '')

/**
 * @param {object} o
 * @param {string} o.path      canonical 경로 (null 이면 canonical 없음)
 * @param {string} o.title     <title> 전체
 * @param {string} o.description
 * @param {string} o.body      #root 안에 넣을 HTML
 * @param {boolean} [o.noindex]
 * @param {string} [o.type]    og:type
 * @param {string} [o.image]
 * @param {object[]} [o.jsonLd]
 * @param {string} [o.extraHead]
 * @param {string} [o.ogTitle]        없으면 title (메인만 검색엔진설정의 OG 값을 따로 준다)
 * @param {string} [o.ogDescription]  없으면 description
 */
function page({ path, title, description, body, noindex = false, type = 'website', image, jsonLd = [], extraHead = '', ogTitle, ogDescription }) {
  const url = path == null ? null : `${SITE}${path}`
  const head = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    noindex ? '<meta name="robots" content="noindex,nofollow" />' : '',
    url && !noindex ? `<link rel="canonical" href="${esc(url)}" />` : '',
    `<meta property="og:title" content="${esc(ogTitle || title)}" />`,
    `<meta property="og:description" content="${esc(ogDescription || description)}" />`,
    url ? `<meta property="og:url" content="${esc(url)}" />` : '',
    `<meta property="og:type" content="${esc(type)}" />`,
    `<meta property="og:image" content="${esc(image || OG_IMAGE)}" />`,
    image ? '' : '<meta property="og:image:width" content="1200" />\n    <meta property="og:image:height" content="630" />',
    `<meta name="twitter:card" content="summary_large_image" />`,
    extraHead,
    ...jsonLd.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replaceAll('<', '\\u003c')}</script>`),
  ]
    .filter(Boolean)
    .join('\n    ')
  return stripped
    .replace('</head>', `    ${head}\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root">${body}</div>`)
}

/** React 가 그리기 전 · 검색엔진이 보는 공통 머리 · 바닥 (내부 링크) */
/**
 * 서비스별 랜딩 — 검색 결과에 서비스마다 따로 보이게 하는 독립 주소. 제목은 그대로(| im010 을 붙이지 않음).
 * 화면 쪽 문구: src/pages/ServiceLandingPage.tsx (SERVICE_PAGES) · AiListPage(/ai)
 */
const SERVICES = {
  weekly: { path: '/weekly', title: 'im010 - 금주의 요금, 이렇게 추천해요', h1: 'im010 금주의 요금, 이렇게 추천해요', label: '금주의 요금, 이렇게 추천해요' },
  postpaid: { path: '/postpaid', title: 'im010 - 조건으로 찾고, 제휴사별로 비교해요', h1: '조건으로 찾고, 제휴사별로 비교해요', label: '조건으로 찾고, 제휴사별로 비교해요' },
  prepaid: { path: '/prepaid', title: 'im010 - 선불폰 · 선불요금제를 알려 드릴게요', h1: '선불요금제를 알려 드릴게요', label: '선불요금제를 알려 드릴게요' },
  internet: { path: '/internet', title: 'im010 - 인터넷도 im010에서 한 번에', h1: '인터넷도 im010에서 한 번에', label: '인터넷도 im010에서 한 번에' },
  new: { path: '/new', title: 'im010 - 막 등장했어요', h1: '막 등장했어요', label: '막 등장했어요' },
  ai: { path: '/ai', title: 'im010 - 나는 알뜰한 통신경험을 원해!', h1: '나는 알뜰한 통신경험을 원해!', label: '알뜰AI' },
}
// 메인 · 서비스 페이지 메뉴 (화면과 같은 4개, 알뜰AI 없음). 위아래 공통 메뉴에는 알뜰AI 를 따로 붙인다 (화면 헤더 · 푸터처럼)
const SERVICE_LINKS = SERVICE_MENU.map((s) => `<a href="${s.path}">${esc(s.label)}</a>`).join(' · ')
const SITE_LINKS = `${SERVICE_LINKS} · <a href="/ai">알뜰AI</a>`
// 제휴사별 후불 페이지 문구 — 화면 쪽 src/pages/ServiceLandingPage.tsx (partnerTitle · partnerLead) 와 맞춘다
const partnerTitle = (name, count) => `im010 ${name} 요금제 - 후불 ${count.toLocaleString('ko-KR')}개 한눈에`
const partnerLead = (name) => `im010과 함께 하는 ${name} 알뜰폰 요금제를 조건으로 찾고 비교해 보세요.`
const partnerLinks = (partners) =>
  rotateByDay(partners).map((p) => `<a href="/postpaid/${encodeURIComponent(p.code)}">${esc(p.name)} 요금제</a>`).join(' · ')

function layout(main, categories = []) {
  const cats = categories.map((c) => `<a href="/ai/${esc(c.slug)}">${esc(c.name)}</a>`).join(' · ')
  return `
<header class="pre-header"><div class="wrap"><a href="/"><strong>im010</strong></a>
  <nav aria-label="주요 메뉴">${SITE_LINKS} · <a href="/faq">자주 묻는 질문</a></nav>
</div></header>
<main>${main}</main>
<footer class="pre-footer"><div class="wrap">
  ${cats ? `<p>알뜰AI: ${cats}</p>` : ''}
  <p>${SITE_LINKS}</p>
  <p><a href="/terms/service">이용약관</a> · <a href="/terms/privacy">개인정보처리방침</a> · <a href="/faq">자주 묻는 질문</a></p>
  <p>© im010 — 알뜰폰 요금비교</p>
</div></footer>
`
}

// ---------- 구조화 데이터 (JSON-LD) ----------
/** 탐색 경로: [[이름, 경로], …] (마지막이 지금 페이지) */
function breadcrumbLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${path}` })),
  }
}
/** 원화 가격 Offer (가격이 없으면 null) */
function offerLd(price, url, available = true) {
  if (price == null) return null
  return {
    '@type': 'Offer',
    price: String(price),
    priceCurrency: 'KRW',
    availability: available ? 'https://schema.org/InStock' : 'https://schema.org/Discontinued',
    url,
  }
}
/** 인터넷 상품 하나 (상담 신청은 제휴업체에서 — 주소는 im010 인터넷 페이지) */
function internetLd(i) {
  return {
    '@type': 'Product',
    // 상품 이름이 통신사로 시작하면 한 번만 (예: KT KT 인터넷 → KT 인터넷)
    name: i.name.startsWith(i.carrierLabel) ? i.name : `${i.carrierLabel} ${i.name}`,
    category: i.productType === 'BUNDLE' ? '인터넷 + TV 결합' : '인터넷 단독',
    brand: { '@type': 'Brand', name: i.carrierLabel },
    ...(i.benefits?.length ? { description: i.benefits.join(' · ') } : {}),
    offers: offerLd(i.monthlyPrice, `${SITE}/internet`),
  }
}

function internetItem(i) {
  return `<li>${esc(i.carrierLabel)} ${esc(i.name)} (${i.productType === 'BUNDLE' ? '인터넷 + TV 결합' : '인터넷 단독'}) — 월 <strong>${won(i.monthlyPrice)}</strong>원${i.benefits?.length ? ` · ${esc(i.benefits.join(' · '))}` : ''}</li>`
}

function planItem(p) {
  const spec = [p.dataText, `${p.networkLabel}망`, p.generation, p.qos ? `QoS ${p.qos}` : null].filter(Boolean).join(' · ')
  return `<li><a href="/plans/${p.id}">${esc(p.partnerName)} ${esc(p.name)}</a> — ${esc(spec)} · <strong>${won(planPrice(p))}</strong>${esc(planUnit(p))}</li>`
}

function cardItem(c) {
  return `<li><a href="${esc(postPath(c))}">${esc(c.title)}</a>${c.cardSummary ? ` — ${esc(c.cardSummary)}` : ''} <small>(${esc(c.categoryName)} · ${kDate(c.publishedAt)})</small></li>`
}

// ---------- 데이터 ----------

async function loadAll() {
  const [partners, postpaid, prepaid, internet, faqs, categories] = await Promise.all([
    getJson('/api/partners'),
    getJson('/api/plans?type=POSTPAID'),
    getJson('/api/plans?type=PREPAID'),
    getJson('/api/internet-products'),
    getJson('/api/faqs'),
    getJson('/api/ai/categories'),
  ])

  // 알뜰AI 글 전부 (20개씩)
  const cards = []
  for (let pageNo = 1; ; pageNo++) {
    const pg = await getJson(`/api/ai/posts?page=${pageNo}&sort=latest`)
    if (pageNo === 1 && pg?.pinned) cards.push(pg.pinned)
    for (const c of pg?.items ?? []) if (!cards.some((x) => x.id === c.id)) cards.push(c)
    if (!pg || pg.items.length === 0 || pageNo * pg.size >= pg.total) break
  }
  const posts = (await mapLimit(cards, 4, (c) => getJson(`/api/ai/posts/${c.id}`, { allow404: true }))).filter(Boolean)

  // 요금제 상세: 게시 중 + 판매 종료(번호 1 ~ 최대+50 중 목록에 없는 것을 확인)
  const active = [...(postpaid ?? []), ...(prepaid ?? [])]
  const activeIds = new Set(active.map((p) => p.id))
  const maxId = Math.max(0, ...activeIds)
  const probeIds = Array.from({ length: maxId + 50 }, (_, i) => i + 1).filter((id) => !activeIds.has(id))
  const details = (await mapLimit([...activeIds, ...probeIds], 6, (id) => getJson(`/api/plans/${id}`, { allow404: true }))).filter(Boolean)
  const plans = details.filter((d) => activeIds.has(d.plan.id))
  const ended = details.filter((d) => !activeIds.has(d.plan.id) && d.ended)

  const terms = {}
  for (const [slug, [type]] of Object.entries(TERMS)) terms[slug] = await getJson(`/api/terms/${type}`, { allow404: true })

  // 검색엔진설정(백오피스 ST-08). 아직 이 API 가 없는 api(배포 전 운영)면 기본값
  const siteMeta = { ...DEFAULT_META, ...((await getJson('/api/site-meta', { allow404: true })) ?? {}) }

  // im010 금주의 요금을 추천해요 — 화면과 같은 규칙 (제휴사 순서만 화면에서 랜덤, 여기서는 고정)
  const weekly = pickWeeklyTabs([...(postpaid ?? []), ...(prepaid ?? [])], () => 0)

  return { partners, postpaid, prepaid, weekly, internet, faqs, categories, cards, posts, plans, ended, terms, siteMeta }
}

const DEFAULT_META = { title: BASE_TITLE, description: BASE_DESC, ogTitle: BASE_TITLE, ogDescription: BASE_DESC }

const EMPTY = {
  partners: [], postpaid: [], prepaid: [], weekly: [], internet: [], faqs: [], categories: [],
  cards: [], posts: [], plans: [], ended: [], terms: {}, siteMeta: DEFAULT_META,
}

let data
if (OFFLINE) {
  console.warn('[prerender] PRERENDER_OFFLINE=1 — API 없이 기본 화면만 만듭니다 (운영 배포용 빌드 아님)')
  data = EMPTY
} else {
  try {
    data = await loadAll()
  } catch (e) {
    console.error(`[prerender] ${API} 에서 데이터를 받지 못했습니다: ${e.message}`)
    console.error('[prerender] 인터넷 없이 빌드하려면 PRERENDER_OFFLINE=1 (운영 배포 금지), 다른 API 는 PRERENDER_API=<주소>')
    process.exit(1)
  }
}

// ---------- 페이지 ----------

const files = [] // [경로(dist 기준), html]
const { categories } = data

// 메인
{
  // 화면과 같은 그날 순서 (한국 시간 05:00 기준 — 매일 05:00 재생성과 같은 날짜)
  const partnerNames = rotateByDay(data.partners).map((p) => p.name).join(' · ')
  const latest = data.cards.slice(0, 6)
  const main = `
<section class="pre-page"><div class="wrap">
  <h1>합리적인 알뜰한 통신생활! 알뜰폰과 인터넷은 im010이 추천해 드릴게요.</h1>
  <p>데이터 사용량과 원하는 통신망만 알려주세요. ${esc(partnerNames || '7개 제휴사')} 알뜰폰 요금제 중 조건에 맞는 최저가 요금제를 바로 찾아 드려요.</p>
  <nav aria-label="서비스">${SERVICE_LINKS}</nav>
  ${data.weekly.length ? `<h2 id="month">im010 금주의 요금, 이렇게 추천해요</h2>${data.weekly.map((t) => `<h3>${esc(t.label)}</h3><p>${esc(t.desc)}</p><ul>${t.plans.map(planItem).join('')}</ul>`).join('')}<p><a href="/weekly">금주의 요금 추천 전체 보기</a></p>` : ''}
  <h2 id="partners">조건으로 찾고, 제휴사별로 비교해요</h2>
  <p>통신망 · 데이터 · QoS · 음성 · 할인기간 · 월 요금 조건으로 제휴사 후불 요금제를 찾고, 이 조건의 최저가를 바로 보여 드려요.</p>
  ${data.postpaid.length ? `<ul>${data.postpaid.map(planItem).join('')}</ul><p><a href="/postpaid">제휴사별 후불 요금제 전체 보기</a></p>` : ''}
  ${data.prepaid.length ? `<h2 id="prepaid">선불요금제를 알려 드릴게요</h2><ul>${data.prepaid.map(planItem).join('')}</ul><p><a href="/prepaid">선불요금제 전체 보기</a></p>` : ''}
  <h2 id="internet">인터넷도 im010에서 한 번에</h2>
  ${data.internet.length ? `<h3 id="internet-compare">인터넷 상품 비교를 해 보세요</h3><ul>${data.internet.map(internetItem).join('')}</ul><p><a href="/internet">인터넷 상품 전체 보기</a></p>` : ''}
  ${latest.length ? `<h2>알뜰AI 최신 글</h2><ul>${latest.map(cardItem).join('')}</ul><p><a href="/ai">알뜰AI 전체 보기</a></p>` : ''}
</div></section>`
  files.push([
    'index.html',
    page({
      path: '/',
      // 검색엔진설정 값 — 운영에서는 api 가 응답할 때 최신 값으로 한 번 더 바꿔 끼운다 (SiteMetaService)
      title: data.siteMeta.title,
      description: data.siteMeta.description,
      ogTitle: data.siteMeta.ogTitle,
      ogDescription: data.siteMeta.ogDescription,
      body: layout(main, categories),
      jsonLd: [{ '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, alternateName: data.siteMeta.title, url: `${SITE}/` }],
    }),
  ])
}

/**
 * 검색엔진설정(ST-08) 페이지별 제목 · 설명. 비어 있으면 자동 문구.
 * 설명의 {개수} · {제휴사수} 는 게시 중인 수로 바꾼다.
 */
const pageMeta = (key, auto, vars = {}) => {
  const m = data.siteMeta.pages?.[key] ?? {}
  const description = m.description
    ? oneLine(m.description.replaceAll('{개수}', String(vars.count ?? '')).replaceAll('{제휴사수}', String(vars.partners ?? '')))
    : auto.description
  return { title: m.title || auto.title, description }
}

// 서비스별 랜딩 (/postpaid · /prepaid · /internet) — /ai 는 아래 알뜰AI 목록
{
  const servicePage = (key, intro, sections, autoDescription, vars, jsonLd = []) => {
    const s = SERVICES[key]
    const { title, description } = pageMeta(key, { title: s.title, description: autoDescription }, vars)
    const main = `
<section class="pre-page"><div class="wrap">
  <nav class="breadcrumb" aria-label="현재 위치"><a href="/">홈</a> › ${esc(s.h1)}</nav>
  <h1>${esc(s.h1)}</h1>
  <p>${esc(intro)}</p>
  <nav aria-label="서비스">${SERVICE_LINKS}</nav>
  ${sections}
</div></section>`
    files.push([
      `${s.path.slice(1)}/index.html`,
      page({ path: s.path, title, description, body: layout(main, categories), jsonLd: [breadcrumbLd([['홈', '/'], [s.h1, s.path]]), ...jsonLd] }),
    ])
  }
  const n = (arr) => arr.length.toLocaleString('ko-KR')
  const postpaidPartners = new Set(data.postpaid.map((p) => p.partnerCode)).size
  const prepaidPartners = new Set(data.prepaid.map((p) => p.partnerCode)).size

  const weeklyPartners = new Set(data.weekly.flatMap((t) => t.plans.map((p) => p.partnerCode))).size
  servicePage(
    'weekly',
    '영상 · 데이터 · 통화 · 가격 기준별로 이번 주 제휴사 요금제를 하나씩 골라 추천해요.',
    data.weekly.length
      ? `<h2 id="month">이번 주 추천 기준</h2>${data.weekly.map((t) => `<h3>${esc(t.label)}</h3><p>${esc(t.desc)}</p><ul>${t.plans.map(planItem).join('')}</ul>`).join('')}`
      : '<p>이번 주 추천할 요금제가 없어요.</p>',
    data.weekly.length
      ? `영상 · 데이터 · 통화 · 가격 기준별로 이번 주 제휴사 ${weeklyPartners}곳 요금제를 하나씩 골라 추천해요.`
      : '영상 · 데이터 · 통화 · 가격 기준별로 이번 주 제휴사 요금제를 하나씩 골라 추천해요.',
    { count: data.weekly.reduce((s, t) => s + t.plans.length, 0), partners: weeklyPartners },
  )
  servicePage(
    'postpaid',
    '입점 제휴사 후불 알뜰폰 요금제를 통신망 · 데이터 · QoS · 음성 · 할인기간 · 월 요금 조건으로 찾고 비교해 보세요.',
    (data.partners.length ? `<nav aria-label="제휴사별 요금제">${partnerLinks(data.partners)}</nav>\n  ` : '') +
      (data.postpaid.length ? `<h2 id="partners">제휴사별 후불 요금제 (${n(data.postpaid)}개)</h2><ul>${data.postpaid.map(planItem).join('')}</ul>` : '<p>게시 중인 후불 요금제가 없어요.</p>'),
    data.postpaid.length
      ? `${postpaidPartners}개 제휴사 후불 알뜰폰 요금제 ${n(data.postpaid)}개를 월 요금 · 데이터 · 통신망별로 비교해 보세요.`
      : '제휴사 후불 알뜰폰 요금제를 월 요금 · 데이터 · 통신망별로 비교해 보세요.',
    { count: n(data.postpaid), partners: postpaidPartners },
  )
  // 제휴사별 후불 페이지 (/postpaid/<제휴사 코드>) — "im010 위너스텔" 같은 제휴사 이름 검색용. 화면 쪽: ServiceLandingPage (partner)
  for (const pt of rotateByDay(data.partners)) {
    const own = data.postpaid.filter((p) => p.partnerCode === pt.code)
    const path = `/postpaid/${encodeURIComponent(pt.code)}`
    const h1 = `im010 ${pt.name} 요금제`
    const main = `
<section class="pre-page"><div class="wrap">
  <nav class="breadcrumb" aria-label="현재 위치"><a href="/">홈</a> › <a href="/postpaid">${esc(SERVICES.postpaid.h1)}</a> › ${esc(pt.name)}</nav>
  <h1>${esc(h1)}</h1>
  <p>${esc(partnerLead(pt.name))}</p>
  <nav aria-label="제휴사별 요금제">${partnerLinks(data.partners)}</nav>
  ${own.length ? `<h2 id="partners">${esc(pt.name)} 후불 요금제 (${n(own)}개)</h2><ul>${own.map(planItem).join('')}</ul>` : `<p>게시 중인 ${esc(pt.name)} 후불 요금제가 없어요.</p>`}
  <p><a href="/postpaid">전체 제휴사 요금제 비교</a> · <a href="/prepaid">선불요금제</a></p>
</div></section>`
    files.push([
      `${path.slice(1)}/index.html`,
      page({
        path,
        title: partnerTitle(pt.name, own.length),
        description: partnerLead(pt.name),
        body: layout(main, categories),
        jsonLd: [breadcrumbLd([['홈', '/'], [SERVICES.postpaid.h1, '/postpaid'], [pt.name, path]])],
      }),
    ])
  }
  servicePage(
    'prepaid',
    '약정 없이 쓰는 선불폰(선불 알뜰폰) 요금제를 선불요금 · 선불충전 금액 · 사용 기간 · 데이터별로 비교해 보세요. 선불충전은 im010과 함께 하는 thepay · 010pay에서 할 수 있어요.',
    data.prepaid.length ? `<h2 id="prepaid">선불폰 요금제 (${n(data.prepaid)}개)</h2><ul>${data.prepaid.map(planItem).join('')}</ul>` : '<p>게시 중인 선불폰 요금제가 없어요.</p>',
    data.prepaid.length
      ? `${prepaidPartners}개 제휴사 선불폰(선불 알뜰폰) 요금제 ${n(data.prepaid)}개를 선불요금 · 선불충전 금액 · 사용 기간 · 데이터별로 비교해 보세요.`
      : '제휴사 선불폰(선불 알뜰폰) 요금제를 선불요금 · 선불충전 금액 · 사용 기간 · 데이터별로 비교해 보세요.',
    { count: n(data.prepaid), partners: prepaidPartners },
  )
  const single = data.internet.filter((i) => i.productType === 'SINGLE')
  const bundle = data.internet.filter((i) => i.productType === 'BUNDLE')
  servicePage(
    'internet',
    '인터넷 단독 · 인터넷 + TV 결합 상품의 월 요금과 혜택을 통신사별로 비교해 보세요.',
    [
      data.internet.length ? '<h2 id="internet-compare">인터넷 상품 비교를 해 보세요</h2>' : '',
      single.length ? `<h3>인터넷 단독 (${n(single)}개)</h3><ul>${single.map(internetItem).join('')}</ul>` : '',
      bundle.length ? `<h3>인터넷 + TV 결합 (${n(bundle)}개)</h3><ul>${bundle.map(internetItem).join('')}</ul>` : '',
      data.internet.length ? '' : '<p>게시 중인 인터넷 상품이 없어요.</p>',
    ].join('\n  '),
    data.internet.length
      ? `인터넷 단독 · 인터넷 + TV 결합 상품 ${n(data.internet)}개를 비교해 보세요. 통신사별 월 요금과 혜택을 한눈에.`
      : '인터넷 단독 · 인터넷 + TV 결합 상품의 월 요금과 혜택을 통신사별로 비교해 보세요.',
    { count: n(data.internet), partners: new Set(data.internet.map((i) => i.carrierLabel)).size },
    data.internet.length
      ? [{
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: '인터넷 상품 비교',
          itemListElement: data.internet.map((i, k) => ({ '@type': 'ListItem', position: k + 1, item: internetLd(i) })),
        }]
      : [],
  )

  // 막 등장했어요 (/new): 화면과 같은 규칙(planChanges.js)으로 재생성하는 날(05:00 기준) 목록
  if (planChanges) {
    const { fresh, dropped } = planChanges.recentChanges([...data.postpaid, ...data.prepaid])
    const days = planChanges.CHANGE_DAYS
    const droppedItem = (p) =>
      planItem(p).replace('</li>', ` (월 ${won(p.prevMonthlyPrice)}원에서 ${won(p.prevMonthlyPrice - p.monthlyPrice)}원 인하)</li>`)
    servicePage(
      'new',
      `최근 ${days}일 동안 새로 게시되거나 월 요금이 내려간 제휴사 요금제를 모았어요.`,
      [
        fresh.length ? `<h2>새로 나온 요금제 (${n(fresh)}개)</h2><ul>${fresh.map(planItem).join('')}</ul>` : '',
        dropped.length ? `<h2>가격 내린 요금제 (${n(dropped)}개)</h2><ul>${dropped.map(droppedItem).join('')}</ul>` : '',
        fresh.length || dropped.length ? '' : `<p>최근 ${days}일 동안 새로 나오거나 가격이 내린 요금제가 없어요. <a href="/postpaid">조건으로 요금제 찾아보기</a></p>`,
      ].join('\n  '),
      `최근 ${days}일 동안 새로 나온 요금제 ${n(fresh)}개, 월 요금이 내린 요금제 ${n(dropped)}개를 모았어요.`,
      { count: (fresh.length + dropped.length).toLocaleString('ko-KR'), partners: new Set([...fresh, ...dropped].map((p) => p.partnerCode)).size },
    )
  }
}

// FAQ
{
  const main = `
<section class="doc-page"><div class="wrap narrow">
  <h1>자주 묻는 질문</h1>
  ${data.faqs.map((f) => `<details class="faq-item"><summary><span class="faq-cat">${esc(f.category)}</span> ${esc(f.question)}</summary><div class="faq-answer">${esc(f.answer)}</div></details>`).join('\n  ')}
</div></section>`
  files.push([
    'faq/index.html',
    page({
      path: '/faq',
      ...pageMeta('faq', {
        title: '자주 묻는 질문 | im010',
        description: '알뜰폰 개통 · 요금제 · 선불폰 이용에 대해 자주 묻는 질문과 답변을 모았어요.',
      }, { count: data.faqs.length }),
      body: layout(main, categories),
      jsonLd: data.faqs.length
        ? [{
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: data.faqs.map((f) => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })),
          }]
        : [],
    }),
  ])
}

// 알뜰AI 목록 (/ai, /ai/<카테고리>)
for (const cat of [null, ...categories]) {
  const list = cat ? data.cards.filter((c) => c.categorySlug === cat.slug) : data.cards
  const name = cat ? `${cat.name} · 알뜰AI` : '알뜰AI'
  const path = cat ? `/ai/${cat.slug}` : '/ai'
  const main = `
<section class="ai-page"><div class="wrap">
  <h1>${esc(cat ? name : `알뜰AI · ${SERVICES.ai.h1}`)}</h1>
  <p>알뜰폰 · 인터넷 요금과 혜택 소식을 1분 안에 읽을 수 있게 정리했어요.</p>
  <nav aria-label="카테고리"><a href="/ai">전체</a> · ${categories.map((c) => `<a href="/ai/${esc(c.slug)}">${esc(c.name)}</a>`).join(' · ')}</nav>
  ${list.length ? `<ul>${list.map(cardItem).join('')}</ul>` : '<p>아직 게시된 글이 없어요.</p>'}
</div></section>`
  const auto = {
    // 전체 목록(/ai)은 서비스 랜딩 제목 그대로
    title: cat ? `${name} | im010` : SERVICES.ai.title,
    description: fit([
      cat ? `${cat.name} 소식을 1분 안에 읽을 수 있게 정리했어요.` : '알뜰폰 · 인터넷 요금과 혜택 소식을 1분 안에 읽을 수 있게 정리했어요.',
      list.length ? ` 최신 글: ${list[0].title}` : '',
    ]),
  }
  files.push([
    `${path.slice(1)}/index.html`,
    page({
      path,
      // 검색엔진설정의 알뜰AI 제목 · 설명은 전체 목록(/ai)에만 쓴다 (카테고리 목록은 자동)
      ...(cat ? auto : pageMeta('ai', auto, { count: list.length })),
      body: layout(main, categories),
    }),
  ])
}

// 알뜰AI 글
for (const d of data.posts) {
  const p = d.post
  const path = postPath(p)
  const title = `${p.seoTitle || p.title} | im010`
  const description = oneLine(p.seoDescription || p.cardSummary || p.aiSummary.join(' ') || p.title)
  const image = absUrl(p.thumbnailUrl)
  const sources = p.sources.filter((s) => s.name || s.title)
  const main = `
<article class="ai-page ai-detail"><div class="wrap narrow">
  <nav class="ai-crumb" aria-label="위치"><a href="/ai">알뜰AI</a> › <a href="/ai/${esc(p.categorySlug)}">${esc(p.categoryName)}</a></nav>
  <h1>${esc(p.title)}</h1>
  <p class="ai-meta">${p.sponsored ? '<span class="ai-ad">제휴</span> ' : ''}${esc(p.authorName)} · ${kDate(p.publishedAt)}${p.contentUpdatedAt ? ` (수정 ${kDate(p.contentUpdatedAt)})` : ''} · ${p.readMinutes}분</p>
  ${p.aiSummary.length ? `<div class="ai-summary"><strong>AI 요약</strong><ul>${p.aiSummary.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
  <div class="ai-body">${p.bodyHtml}</div>
  ${sources.length ? `<h2>출처</h2><ul class="ai-sources">${sources.map((s) => `<li>${esc([s.name, s.title, s.date].filter(Boolean).join(' · '))}${s.url ? ` <a href="${esc(s.url)}" rel="nofollow noopener">링크</a>` : ''}</li>`).join('')}</ul>` : ''}
  ${p.tags.length ? `<p class="ai-tags">${p.tags.map((t) => `#${esc(t)}`).join(' ')}</p>` : ''}
  ${d.relatedPlans.length ? `<h2>글에 나온 요금제</h2><ul>${d.relatedPlans.map(planItem).join('')}</ul>` : ''}
  ${d.sameCategory.length ? `<h2>${esc(p.categoryName)} 다른 글</h2><ul>${d.sameCategory.map(cardItem).join('')}</ul>` : ''}
</div></article>`
  files.push([
    `ai/posts/${p.id}/index.html`,
    page({
      path,
      title,
      description,
      body: layout(main, categories),
      type: 'article',
      image,
      extraHead: [
        `<meta property="article:published_time" content="${esc(p.publishedAt)}" />`,
        p.contentUpdatedAt ? `<meta property="article:modified_time" content="${esc(p.contentUpdatedAt)}" />` : '',
        `<meta property="article:section" content="${esc(p.categoryName)}" />`,
      ]
        .filter(Boolean)
        .join('\n    '),
      jsonLd: [{
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: p.title,
        description,
        datePublished: p.publishedAt,
        dateModified: p.contentUpdatedAt || p.publishedAt,
        author: { '@type': 'Organization', name: p.authorName || SITE_NAME },
        publisher: { '@type': 'Organization', name: SITE_NAME },
        image: image || OG_IMAGE,
        mainEntityOfPage: `${SITE}${path}`,
      }],
    }),
  ])
}

// 요금제 상세 (게시 중 · 판매 종료)
function planPage(d, ended) {
  const p = d.plan
  const prepaid = p.planType === 'PREPAID'
  // 요금제 이름이 제휴사 이름으로 시작하면 한 번만 (예: 마블링 마블링 프라임 → 마블링 프라임)
  const name = p.name.startsWith(p.partnerName) ? p.name : `${p.partnerName} ${p.name}`
  const price = `${won(planPrice(p))}${planUnit(p)}`
  const specs = [
    ['데이터', p.dataText],
    ['통신망', `${p.networkLabel}망 · ${p.generation}`],
    ['통화', d.voice],
    ['문자', d.sms],
    ['QoS', p.qos],
    [prepaid ? '충전 금액' : '월 요금', price],
    !prepaid && d.discountMonths && d.priceAfterDiscount != null ? ['할인 후', `${d.discountMonths}개월 뒤 ${won(d.priceAfterDiscount)}원 / 월`] : null,
    prepaid && p.validDays ? ['사용 기간', `${p.validDays}일`] : null,
  ].filter((s) => s && s[1])
  // 80자 이내: 이름 → 종류 → 가격 → 데이터 → 통신망 → 기준일 순으로, 넘치는 뒤쪽은 뺀다
  const shortPrice = prepaid
    ? `${won(planPrice(p))}원${p.validDays ? `/${p.validDays}일` : ''}`
    : `월 ${won(planPrice(p))}원`
  const description = fit([
    `${ended ? '[판매 종료] ' : ''}${name}`,
    ` ${prepaid ? '선불' : '후불'} 알뜰폰`,
    ` · ${shortPrice}`,
    ` · ${p.dataText.replace(/^(데이터|선불)\s*/, '데이터 ')}`,
    ` · ${p.networkLabel}망 ${p.generation}`,
    d.basisDate ? ` (${d.basisDate.slice(5).replace('-', '.')} 기준)` : '',
  ])
  const main = `
<section class="detail"><div class="wrap">
  <nav class="breadcrumb" aria-label="현재 위치"><a href="/">홈</a> › <a href="${prepaid ? '/prepaid' : '/postpaid'}">요금제</a> › ${esc(p.partnerName)} › ${esc(p.name)}</nav>
  ${ended ? '<div class="notice ended">판매가 종료된 요금제예요. 아래 비슷한 요금제를 확인해 보세요.</div>' : ''}
  <h1 class="detail-title">${esc(name)}</h1>
  <p class="detail-meta">${esc(prepaid ? '선불' : '후불')} 알뜰폰 · ${esc(p.dataText)} · ${esc(p.networkLabel)}망 · ${esc(p.generation)}</p>
  <dl class="pre-specs">${specs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
  ${p.tags?.length ? `<p>${p.tags.map((t) => `#${esc(t)}`).join(' ')}</p>` : ''}
  ${d.basisDate ? `<p>요금 기준일 ${esc(d.basisDate.replaceAll('-', '.'))} · 실제 요금과 조건은 제휴사 개통 페이지에서 확인해 주세요.</p>` : ''}
  ${d.similar?.length ? `<h2>비슷한 요금제</h2><ul>${d.similar.map(planItem).join('')}</ul>` : ''}
</div></section>`
  return page({
    path: `/plans/${p.id}`,
    title: `${name} | im010`,
    description,
    body: layout(main, categories),
    noindex: ended,
    type: 'product',
    // 판매 종료는 검색 제외(noindex)라 구조화 데이터도 넣지 않는다
    jsonLd: ended
      ? []
      : [
          {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name,
            description,
            category: `${prepaid ? '선불' : '후불'} 알뜰폰 요금제`,
            brand: { '@type': 'Brand', name: p.partnerName },
            offers: offerLd(planPrice(p), `${SITE}/plans/${p.id}`),
          },
          breadcrumbLd([['홈', '/'], ['요금제', prepaid ? '/prepaid' : '/postpaid'], [name, `/plans/${p.id}`]]),
        ],
  })
}
for (const d of data.plans) {
  files.push([`plans/${d.plan.id}/index.html`, planPage(d, false)])
}
for (const d of data.ended) files.push([`_gone/plans/${d.plan.id}/index.html`, planPage(d, true)])

// 약관
for (const [slug, [, title]] of Object.entries(TERMS)) {
  const t = data.terms[slug]
  const main = `
<section class="doc-page"><div class="wrap narrow">
  <h1>${esc(title)}</h1>
  ${t ? `<div class="doc-meta">버전 ${esc(t.version)} · 시행일 ${esc(t.effectiveOn)}</div><div class="doc-body">${esc(t.body)}</div>` : `<p class="state-msg">아직 게시된 ${esc(title)}이 없어요.</p>`}
</div></section>`
  files.push([
    `terms/${slug}/index.html`,
    page({
      path: `/terms/${slug}`,
      title: `${title} | im010`,
      description: `im010 ${title}${t ? ` (시행일 ${t.effectiveOn})` : ''}`,
      body: layout(main, categories),
    }),
  ])
}

// 예전 /find (내가 찾는 요금제를 직접 찾아요) → /postpaid 로 바로 이동 (검색 제외, 화면은 App.tsx 의 Navigate)
files.push([
  'find/index.html',
  page({
    path: null,
    title: '조건으로 찾고, 제휴사별로 비교해요 | im010',
    description: '이 페이지는 조건으로 찾고, 제휴사별로 비교해요(으)로 옮겼어요.',
    noindex: true,
    extraHead: '<meta http-equiv="refresh" content="0; url=/postpaid" />',
    body: '<p><a href="/postpaid">조건으로 찾고, 제휴사별로 비교해요</a>(으)로 이동합니다.</p>',
  }),
])

// 제휴사 이동 안내 (/out) — 검색 제외
files.push([
  'out/index.html',
  page({ path: null, title: '이동 중 | im010', description: '제휴사 개통 페이지로 이동하고 있어요.', body: '', noindex: true }),
])

// 없는 경로 (nginx error_page 404). SPA 가 그대로 떠서 사람에게는 404 화면이 보인다
files.push([
  '404.html',
  page({
    path: null,
    title: '페이지를 찾을 수 없음 | im010',
    description: '주소가 바뀌었거나 삭제된 페이지일 수 있어요.',
    noindex: true,
    body: layout(
      '<section class="not-found"><div class="wrap"><div class="nf-code num">404</div><h1>찾으시는 페이지가 없어요</h1><p>주소가 바뀌었거나 삭제된 페이지일 수 있어요.</p><p><a class="btn-primary" href="/">메인으로</a></p></div></section>',
      categories,
    ),
  }),
])

// 빌드 뒤 새로 생긴 요금제 · 글용 SPA 틀 (기본 메타 = 검색엔진설정 값, canonical 없음).
// 매일 재생성이 이 파일을 다시 틀로 읽으므로 태그 모양은 그대로 두고 값만 바꾼다 (#root 는 비워 둔다)
{
  const m = data.siteMeta
  const shell = template
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(m.title)}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, (_, a, b) => `${a}${esc(m.description)}${b}`)
    .replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/, (_, a, b) => `${a}${esc(m.ogTitle)}${b}`)
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, (_, a, b) => `${a}${esc(m.ogDescription)}${b}`)
  files.push(['_shell.html', shell])
}


for (const [rel, html] of files) {
  const out = join(DIST, rel)
  await mkdir(dirname(out), { recursive: true })
  await writeFile(out, html, 'utf8')
}

console.log(
  `[prerender] ${API} → ${DIST}: 페이지 ${files.length - 1}개 (요금제 ${data.plans.length} · 판매 종료 ${data.ended.length} · 알뜰AI 글 ${data.posts.length})`,
)
