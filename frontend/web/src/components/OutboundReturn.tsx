import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon'

/**
 * 제휴사 이동(새 탭) 뒤 im010 탭으로 돌아왔을 때 보여 주는 안내.
 * 이 화면의 /out 링크(개통하기 · 상담 신청)를 누른 뒤 탭이 다시 보이면 한 번 나타난다. 닫으면 이 화면에서는 다시 나오지 않는다.
 */
export function OutboundReturn({ what = '개통', similarId }: { what?: '개통' | '신청'; similarId?: string }) {
  const left = useRef(false)
  const [show, setShow] = useState(false)
  const [closed, setClosed] = useState(false)

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="/out?"]')
      if (a) left.current = true
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible' && left.current) setShow(true)
    }
    document.addEventListener('click', onClick, true)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  if (!show || closed) return null
  return (
    <div className="notice outbound-return" role="status">
      <span>
        {what} 페이지는 <b>새 탭</b>에 열려 있어요. {what}을 마치셨다면 다른 {what === '개통' ? '요금제' : '상품'}도 비교해 보세요.
      </span>
      {what === '개통' && (
        <span className="outbound-return-links">
          {similarId && <a href={`#${similarId}`}>비슷한 요금제</a>}
          <Link to="/postpaid">조건으로 찾기</Link>
        </span>
      )}
      <button type="button" className="outbound-return-x" aria-label="안내 닫기" onClick={() => setClosed(true)}>
        <Icon name="close" />
      </button>
    </div>
  )
}
