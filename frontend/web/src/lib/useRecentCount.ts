import { useMemo } from 'react'
import { api } from '../api/client'
import { recentCount } from './planChanges'
import { useApi } from './useApi'

/** 메인 바로가기 "막 등장했어요" 옆 숫자 (새로 나온 + 가격 내린, 겹치면 한 번). 받기 전 · 실패하면 0 */
export function useRecentCount(): number {
  // 같은 목록 요청은 api 에서 30초 동안 나눠 쓴다 (메인 금주의 요금 · 조건 고르기와 같은 요청)
  const postpaid = useApi((signal) => api.plans('POSTPAID', undefined, signal), [])
  const prepaid = useApi((signal) => api.plans('PREPAID', undefined, signal), [])
  return useMemo(() => recentCount([...(postpaid.data ?? []), ...(prepaid.data ?? [])]), [postpaid.data, prepaid.data])
}
