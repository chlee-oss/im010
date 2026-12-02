import type { ServiceMenuItem } from '../lib/serviceMenu'

/**
 * 서비스 메뉴 이름 — PC 는 긴 이름(label), 모바일(760px 이하)은 짧은 이름(short).
 * 둘 다 넣고 CSS(global.css .lbl-long / .lbl-short)로 하나만 보인다 (display:none 이라 화면읽기도 하나만 읽음).
 */
export function MenuLabel({ item }: { item: ServiceMenuItem }) {
  return (
    <>
      <span className="lbl-long">{item.label}</span>
      <span className="lbl-short">{item.short}</span>
    </>
  )
}
