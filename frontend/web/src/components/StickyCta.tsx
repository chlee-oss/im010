import { useEffect, useState, type ReactNode } from 'react'

/**
 * 모바일 하단 고정 버튼 (가격 + 이동 버튼). PC 에서는 숨긴다 (styles/pages.css .sticky-cta).
 * watch: 같은 버튼이 이미 화면에 보이면 가리지 않도록 지켜볼 요소 (CSS 선택자) — 보이는 동안은 아래로 내려 숨긴다.
 */
export function StickyCta({ price, note, href, label, watch }: { price: ReactNode; note?: string; href: string; label: ReactNode; watch?: string }) {
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    const el = watch ? document.querySelector(watch) : null
    if (!el || typeof IntersectionObserver === 'undefined') return
    // 지켜보는 버튼이 거의 다 보일 때만 숨긴다 (화면 아래 끝에 조금 걸친 정도로는 숨기지 않게)
    const io = new IntersectionObserver(([e]) => setHidden(e.isIntersecting && e.intersectionRatio >= 0.9), { threshold: [0, 0.9, 1] })
    io.observe(el)
    return () => io.disconnect()
  }, [watch])

  return (
    <div className={`sticky-cta${hidden ? ' off' : ''}`} aria-hidden={hidden}>
      <div className="sticky-cta-price">
        <b className="num">{price}</b>
        {note && <small>{note}</small>}
      </div>
      <a className="btn-primary" href={href} target="_blank" rel="noopener noreferrer" tabIndex={hidden ? -1 : undefined}>
        {label}
      </a>
    </div>
  )
}
