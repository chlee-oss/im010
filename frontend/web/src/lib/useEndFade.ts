import { useEffect, type RefObject } from 'react'

/**
 * 옆으로 미는 한 줄 메뉴(모바일 서비스 탭 · 메인 바로가기)의 오른쪽 흐림 처리:
 * 끝까지 밀었거나 다 들어오면 .at-end 를 붙여 흐림을 없앤다 (CSS: global.css · pages.css 의 mask-image).
 */
export function useEndFade(ref: RefObject<HTMLElement | null>, dep?: unknown) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => el.classList.toggle('at-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 2)
    update()
    el.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      el.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [ref, dep])
}
