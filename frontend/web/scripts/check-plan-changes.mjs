// 요금제 변화 규칙(src/lib/planChanges.js) 확인: npm run check:plan-changes
// 날짜를 넣어 가며 NEW · 가격 인하가 5일(한국 시간 05:00 기준 하루) 동안만 붙는지, 인하만 세는지, 날짜 묶음 제목을 본다.
import assert from 'node:assert/strict'
import { CHANGE_DAYS, dayHeading, groupByDay, isNewPlan, isPriceDropped, recentChanges, recentCount } from '../src/lib/planChanges.js'

const kst = (s) => new Date(`${s}+09:00`)
const plan = (id, o = {}) => ({ id, monthlyPrice: 15400, prevMonthlyPrice: null, firstPublishedAt: null, priceDroppedAt: null, ...o })

assert.equal(CHANGE_DAYS, 5)

// 1) NEW: 12/2 10:00 게시 → 12/2 ~ 12/6 (5일), 12/7 05:00 부터 사라짐
const fresh = plan(1, { firstPublishedAt: kst('2026-12-02T10:00:00').toISOString() })
assert.equal(isNewPlan(fresh, kst('2026-12-02T10:00:01')), true, '게시 당일')
assert.equal(isNewPlan(fresh, kst('2026-12-06T23:59:00')), true, '5일째')
assert.equal(isNewPlan(fresh, kst('2026-12-07T04:59:00')), true, '6일째 05:00 전까지는 5일째와 같은 하루')
assert.equal(isNewPlan(fresh, kst('2026-12-07T05:00:00')), false, '6일째 05:00 부터 NEW 아님')
assert.equal(isNewPlan(fresh, kst('2026-12-01T12:00:00')), false, '게시 전')
// 05:00 전 새벽 게시는 전날 하루로 센다 (12/2 03:00 게시 = 12/1 하루 → 12/6 05:00 에 끝)
const dawn = plan(2, { firstPublishedAt: kst('2026-12-02T03:00:00').toISOString() })
assert.equal(isNewPlan(dawn, kst('2026-12-06T04:59:00')), true)
assert.equal(isNewPlan(dawn, kst('2026-12-06T05:00:00')), false)
assert.equal(isNewPlan(plan(3), kst('2026-12-02T12:00:00')), false, '게시 시각 없음')

// 2) 가격 인하: 월 요금이 앞 가격보다 낮을 때만, 인하 게시부터 5일
const at = kst('2026-12-01T09:00:00').toISOString()
const drop = plan(4, { monthlyPrice: 15400, prevMonthlyPrice: 16500, priceDroppedAt: at })
assert.equal(isPriceDropped(drop, kst('2026-12-05T12:00:00')), true)
assert.equal(isPriceDropped(drop, kst('2026-12-06T05:00:00')), false, '6일째 05:00 부터 끝')
assert.equal(isPriceDropped(plan(5, { monthlyPrice: 17600, prevMonthlyPrice: 16500, priceDroppedAt: at }), kst('2026-12-02T12:00:00')), false, '인상은 아님')
assert.equal(isPriceDropped(plan(6, { monthlyPrice: 16500, prevMonthlyPrice: 16500, priceDroppedAt: at }), kst('2026-12-02T12:00:00')), false, '같은 가격은 아님')
assert.equal(isPriceDropped(plan(7, { monthlyPrice: null, prevMonthlyPrice: 16500, priceDroppedAt: at }), kst('2026-12-02T12:00:00')), false, '선불(월 요금 없음)은 아님')

// 3) 목록 · 개수 · 정렬 (최신이 위, NEW 와 인하가 함께인 요금제는 개수에서 한 번)
const now = kst('2026-12-02T12:00:00')
const both = plan(8, { firstPublishedAt: kst('2026-11-30T10:00:00').toISOString(), prevMonthlyPrice: 16500, priceDroppedAt: kst('2026-12-02T09:00:00').toISOString() })
const list = [fresh, drop, both, plan(9, { firstPublishedAt: kst('2026-11-01T10:00:00').toISOString() })]
const { fresh: f, dropped: d } = recentChanges(list, now)
assert.deepEqual(f.map((p) => p.id), [1, 8], '새로 나온: 최신 게시가 위, 오래된 것 제외')
assert.deepEqual(d.map((p) => p.id), [8, 4], '가격 내린: 최신 인하가 위')
assert.equal(recentCount(list, now), 3, '1 · 4 · 8 (8은 한 번)')

// 4) 날짜 묶음 제목
assert.deepEqual(dayHeading(kst('2026-12-02T10:00:00').toISOString(), now), { title: '오늘', sub: '12월 2일 (수)' })
assert.deepEqual(dayHeading(kst('2026-12-01T23:30:00').toISOString(), now), { title: '어제', sub: '12월 1일 (화)' })
assert.deepEqual(dayHeading(kst('2026-11-30T10:00:00').toISOString(), now), { title: '11월 30일', sub: '(월) · 2일 전' })
const groups = groupByDay(f, 'firstPublishedAt')
assert.deepEqual(groups.map((g) => [g.day, g.plans.length]), [['2026-12-02', 1], ['2026-11-30', 1]])

console.log('[check-plan-changes] 모두 통과')
