import { useEffect, type RefObject } from 'react'

const KEY = 'im010.swipeHint'
const SHIFT = 40

/**
 * 옆으로 미는 한 줄 메뉴(모바일 서비스 탭 · 메인 바로가기)에 "밀 수 있어요" 안내 동작:
 * 처음 한 번만 가려진 쪽으로 40px 살짝 밀었다가 제자리로 돌아온다. 계속 움직이는 롤링은 하지 않는다.
 * - 브라우저를 열어 둔 동안 한 번만 (sessionStorage) · 두 메뉴 합쳐 한 번
 * - 모바일(760px 이하) · 실제로 넘칠 때만 · "동작 줄이기" 설정이면 하지 않음
 * - 사용자가 먼저 만지면(터치 · 휠 · 누름) 바로 그만둔다
 */
export function useSwipeHint(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    try {
      if (sessionStorage.getItem(KEY)) return
    } catch {
      /* 저장소를 못 쓰면 매번 확인만 한다 */
    }
    if (!matchMedia('(max-width: 760px)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const timers: number[] = []
    let frame = 0
    let cancelled = false
    const cancel = () => {
      cancelled = true
      timers.forEach(clearTimeout)
      cancelAnimationFrame(frame)
    }
    // 요소 scrollTo({behavior:'smooth'}) 는 브라우저 · 기기에 따라 움직이지 않는 경우가 있어 직접 그린다
    const slide = (from: number, to: number, ms: number, done?: () => void) => {
      const start = performance.now()
      const step = (now: number) => {
        if (cancelled) return
        const t = Math.min(1, (now - start) / ms)
        const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
        el.scrollLeft = from + (to - from) * ease
        if (t < 1) frame = requestAnimationFrame(step)
        else done?.()
      }
      frame = requestAnimationFrame(step)
    }
    el.addEventListener('touchstart', cancel, { passive: true, once: true })
    el.addEventListener('wheel', cancel, { passive: true, once: true })
    el.addEventListener('pointerdown', cancel, { once: true })

    // 화면이 자리 잡고(지금 페이지 탭으로 미는 처리 뒤) 시작
    timers.push(
      window.setTimeout(() => {
        if (cancelled) return
        const max = el.scrollWidth - el.clientWidth
        if (max <= 2) return
        const from = el.scrollLeft
        // 오른쪽에 가려진 게 있으면 오른쪽으로, 끝까지 밀려 있으면 왼쪽으로
        const to = from < max - 2 ? Math.min(max, from + SHIFT) : Math.max(0, from - SHIFT)
        try {
          sessionStorage.setItem(KEY, '1')
        } catch {
          /* 무시 */
        }
        // 0.35초 밀고 · 0.15초 멈췄다가 · 0.35초 돌아오기
        slide(from, to, 350, () => {
          timers.push(window.setTimeout(() => slide(to, from, 350), 150))
        })
      }, 700),
    )

    return () => {
      cancel()
      el.removeEventListener('touchstart', cancel)
      el.removeEventListener('wheel', cancel)
      el.removeEventListener('pointerdown', cancel)
    }
  }, [ref])
}
