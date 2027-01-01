// 이용 통계 화면 종류 확인 (npm run build 에 포함, 따로: npm run check:page-types)
// 1) App.tsx 의 모든 주소가 track.ts pageType() 에서 분류되는지 — 빠지면 대시보드에 "없는 페이지"로 잡힌다.
// 2) 화면 종류가 백엔드 허용 목록(AnalyticsService.PAGE_TYPES) · 백오피스 이름표(dash.tsx PAGE)와 같은지.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const pick = (src, re, what) => {
  const m = src.match(re)
  assert.ok(m, `${what}을(를) 찾지 못했어요 — 코드 모양이 바뀌었으면 이 스크립트도 고쳐 주세요`)
  return m[1]
}
const sorted = (it) => [...it].sort()

const trackSrc = read('../src/lib/track.ts')
const js = ts.transpileModule(trackSrc, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const { pageType } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)

// 1) 주소 → 화면 종류
const app = read('../src/App.tsx')
const routes = [...app.matchAll(/<Route\s[^>]*?path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== '*')
assert.ok(routes.length >= 10, 'App.tsx 에서 주소를 읽지 못했어요')
assert.equal(routes.length + 1, app.match(/<Route\s/g).length, 'App.tsx 에 path="..." 로 읽을 수 없는 Route 가 있어요')

const missing = []
for (const route of routes) {
  // :id 는 숫자, 그 밖의 값은 글자. 생략할 수 있는 값(:slug?)은 있을 때 · 없을 때 모두, 끝에 / 가 붙은 주소도 본다
  const fill = (p) => p.replace(/:id\b/g, '1').replace(/:\w+/g, 'sample')
  const paths = [fill(route.replace(/\/:\w+\?/g, '')), fill(route.replace(/\?/g, ''))]
  for (const p of new Set(paths.flatMap((x) => (x === '/' ? [x] : [x, `${x}/`])))) {
    if (pageType(p) === 'NOT_FOUND') missing.push(`${route} (${p})`)
  }
}
assert.deepEqual(missing, [], `track.ts pageType() 에 없는 주소: ${missing.join(', ')}`)

const cases = {
  '/new': 'NEW', '/postpaid': 'POSTPAID', '/postpaid/id': 'POSTPAID', '/postpaid/id/x': 'NOT_FOUND', '/prepaid': 'PREPAID',
  '/ai/': 'AI_LIST', '/out/': 'OUT', '/plans/169': 'PLAN', '/plans/abc': 'NOT_FOUND', '/rss.xml%60': 'NOT_FOUND', '/newabc': 'NOT_FOUND',
}
for (const [path, want] of Object.entries(cases)) assert.equal(pageType(path), want, path)

// 2) 세 곳의 화면 종류가 같은지
const types = sorted([...pick(trackSrc, /export type PageType =([\s\S]*?)\ntype /, 'PageType').matchAll(/'(\w+)'/g)].map((m) => m[1]))
const java = read('../../../backend/im010-api/src/main/java/kr/co/im010/api/analytics/AnalyticsService.java')
const allowed = sorted([...pick(java, /PAGE_TYPES = Set\.of\(([\s\S]*?)\);/, 'AnalyticsService.PAGE_TYPES').matchAll(/"(\w+)"/g)].map((m) => m[1]))
const dash = read('../../admin/src/pages/dashboard/dash.tsx')
const labels = sorted([...pick(dash, /export const PAGE: [^=]*= \{([\s\S]*?)\n\}/, 'dash.tsx PAGE').matchAll(/^\s*(\w+):/gm)].map((m) => m[1]))
assert.deepEqual(allowed, types, '백엔드 AnalyticsService.PAGE_TYPES 가 track.ts PageType 과 달라요')
assert.deepEqual(labels, types, '백오피스 dash.tsx PAGE 이름표가 track.ts PageType 과 달라요')

console.log(`화면 종류 확인: 주소 ${routes.length}개 · 종류 ${types.length}개 모두 맞음`)
