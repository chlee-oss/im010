import type { PlanSummary } from '../api/types'

/** NEW · 가격 인하를 보여 주는 일 수 (게시된 날 포함, 한국 시간 05:00 기준 하루) */
export const CHANGE_DAYS: number

export function isNewPlan(p: PlanSummary, now?: Date): boolean
export function isPriceDropped(p: PlanSummary, now?: Date): boolean
/** 막 등장했어요: 새로 나온(처음 게시 최신순) · 가격 내린(인하 최신순) */
export function recentChanges(plans: PlanSummary[], now?: Date): { fresh: PlanSummary[]; dropped: PlanSummary[] }
/** 막 등장했어요에 있는 요금제 수 (두 쪽에 다 있으면 한 번만) */
export function recentCount(plans: PlanSummary[], now?: Date): number
/** 한국 날짜 YYYY-MM-DD */
export function seoulDay(iso: string): string
/** 날짜 묶음 제목 ('오늘' · '어제' · '11월 30일') 과 보조 문구 */
export function dayHeading(iso: string, now?: Date): { title: string; sub: string }
/** 같은 한국 날짜끼리 묶는다 (목록 순서 유지) */
export function groupByDay(plans: PlanSummary[], key: 'firstPublishedAt' | 'priceDroppedAt'): { day: string; at: string; plans: PlanSummary[] }[]
