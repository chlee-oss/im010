// 금주의 요금 규칙(src/lib/weeklyTabs.js) 확인: npm run check:weekly-tabs
// 후불 탭이 제휴사별 상위 3개를 날마다 돌아가는지, 선불은어때가 36,000원 이상 중 가장 낮은 요금제로 고정되는지 본다.
import assert from 'node:assert/strict'
import { pickWeeklyTabs } from '../src/lib/weeklyTabs.js'

/** 한국 시간 문자열 → Date */
const kst = (s) => new Date(`${s}+09:00`)
let id = 0
const post = (partnerCode, monthlyPrice, generation = '5G') => ({
  id: ++id, partnerCode, planType: 'POSTPAID', generation, monthlyPrice, voice: '기본 제공', qos: null, discountMonths: null,
})
const pre = (partnerCode, chargePrice) => ({ id: ++id, partnerCode, planType: 'PREPAID', monthlyPrice: null, chargePrice })

const plans = [
  // a: 5G 4개 + 더 싼 LTE → 상위 3개는 5G 2,000 · 3,000 · 4,000
  post('a', 5000), post('a', 3000), post('a', 1500, 'LTE'), post('a', 2000), post('a', 4000),
  post('b', 7000), post('b', 6000), // 2개뿐
  post('c', 9000), // 1개뿐
  pre('a', 29700), pre('a', 38300), pre('a', 36300),
  pre('b', 35900), pre('b', 36000), pre('b', 46200),
  pre('c', 29700), // 36,000원 미만뿐 → 나오지 않음
]
const before = JSON.stringify(plans)
/** 그 시각의 { 제휴사: 가격 } */
const at = (key, when) =>
  Object.fromEntries(
    (pickWeeklyTabs(plans, Math.random, kst(when)).find((t) => t.key === key)?.plans ?? [])
      .map((p) => [p.partnerCode, p.monthlyPrice ?? p.chargePrice])
      .sort(),
  )

// 1) 상위 3개를 사흘에 한 번씩, 나흘째에 처음으로. 2개면 번갈아, 1개면 고정
const days = ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'].map((d) => at('call', `${d}T12:00:00`))
days.forEach((d, i) => console.log(`2027-01-0${i + 1}`, d))
assert.deepEqual(days.slice(0, 3).map((d) => d.a).sort(), [2000, 3000, 4000], '상위 3개가 한 번씩')
assert.deepEqual(days[3].a, days[0].a, '나흘째는 첫날과 같음')
assert.deepEqual(days.slice(0, 2).map((d) => d.b).sort(), [6000, 7000], '2개면 번갈아')
assert.ok(days.every((d) => d.c === 9000), '1개면 고정')

// 2) 하루의 시작은 한국 시간 05:00, 하루 동안 같은 요금제
assert.deepEqual(at('call', '2027-01-02T04:59:59'), days[0])
assert.deepEqual(at('call', '2027-01-02T05:00:00'), days[1])
assert.deepEqual(at('call', '2027-01-03T04:59:59'), days[1])

// 3) 선불: 36,000원 이상 중 가장 낮은 1개로 매일 같음
for (const d of ['2027-01-01', '2027-01-02', '2027-01-03']) {
  assert.deepEqual(at('prepaid', `${d}T12:00:00`), { a: 36300, b: 36000 })
}

assert.equal(JSON.stringify(plans), before, '원본 목록은 바뀌지 않음')
console.log('[check-weekly-tabs] 모두 통과')
