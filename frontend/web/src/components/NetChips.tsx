/** 통신망(SKT · KT · LGU+) · 세대(LTE · 5G) 색 배지. 색은 styles/global.css 의 .net-chip */
export function NetChips({ network, label, generation }: { network: string; label: string; generation: string }) {
  return (
    <>
      <span className={`net-chip net-${network.toLowerCase()}`}>{label}</span>
      <span className={`net-chip gen-${generation.toLowerCase()}`}>{generation}</span>
    </>
  )
}
