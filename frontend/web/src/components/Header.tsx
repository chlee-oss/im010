import { Fragment, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../lib/useApi'
import { usePartners } from '../lib/partners'
import { useToast } from '../lib/toast'
import BrandMark from './BrandMark'
import Icon from './Icon'

// 1차: 마이페이지 · 로그인 · 선불 충전 메뉴 없음.
// 금주의 요금 · 요금제 · 선불요금제 · 인터넷은 서비스별 랜딩 주소(검색 결과에 따로 보이게), 나머지는 메인(/)의 앵커
const SECTIONS = [
  { href: '/weekly', label: '금주의 요금을 추천해요' },
  { href: '/postpaid', label: '요금제', dropdown: true },
  { href: '/prepaid', label: '선불요금제' },
  { href: '/internet', label: '인터넷' },
  { href: '/#analysis', label: '요금제분석' },
]

/** 제휴사별 후불 페이지 주소 (검색용 고유 주소 — 미리 렌더링 postpaid/<코드>/) */
const partnerPath = (code: string) => `/postpaid/${encodeURIComponent(code)}#partners`

export default function Header() {
  const [open, setOpen] = useState(false)
  const partners = usePartners()
  const toast = useToast()
  const aiOn = useLocation().pathname.startsWith('/ai')
  const aiCategories = useApi((signal) => api.aiCategories(signal), [])
  const navigate = useNavigate()
  // 요금제 드롭다운: 같은 페이지(/postpaid…) 안에서 눌러도 조건을 초기화하고 그 제휴사로 바뀌게,
  // 누를 때마다 새 값(state.pick)을 실어 화면 안에서 옮긴다 (ServiceLandingPage 가 이 값으로 찾기 영역을 새로 그린다)
  const pick = (to: string) => (e: React.MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return // 새 탭 열기 등은 브라우저에 맡김
    e.preventDefault()
    setOpen(false)
    navigate(to, { state: { pick: Date.now() } })
  }
  const pending = (e: React.MouseEvent) => {
    e.preventDefault()
    toast('이벤트 페이지는 준비 중이에요')
  }

  return (
    <header>
      <div className="wrap nav-row">
        <Link className="logo" to="/">
          <BrandMark />
          im010
        </Link>
        <nav className="main-nav" aria-label="주 메뉴">
          {SECTIONS.map((s) => (
            <div className="nav-item" key={s.href}>
              <a className="top-link" href={s.href}>
                {s.label}
                {s.dropdown && <Icon name="expand_more" />}
              </a>
              {s.dropdown && (
                <div className="dropdown">
                  <a href="/postpaid#partners" onClick={pick('/postpaid#partners')}>
                    전체 비교
                  </a>
                  {[...partners.values()].map((p) => (
                    <a key={p.code} href={partnerPath(p.code)} onClick={pick(partnerPath(p.code))}>
                      {p.name}
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
          {/* 알뜰AI: 업계 소식 · 정보 콘텐츠 (im010_알뜰AI_기획서.md) */}
          <div className="nav-item">
            <Link className={'top-link' + (aiOn ? ' on' : '')} to="/ai" aria-current={aiOn ? 'page' : undefined}>
              알뜰AI <Icon name="expand_more" /><span className="new-dot" role="img" aria-label="새 메뉴" />
            </Link>
            <div className="dropdown">
              <Link to="/ai">전체 보기</Link>
              {(aiCategories.data ?? []).map((c) => (
                <Link key={c.slug} to={`/ai/${c.slug}`}>
                  {c.name}
                </Link>
              ))}
            </div>
          </div>
          <div className="nav-item">
            <a className="top-link" href="#" onClick={pending}>
              이벤트
            </a>
          </div>
        </nav>
        <div className="header-actions">
          <a className="btn-primary" href="/postpaid">
            요금제 비교하기
          </a>
          <button
            className="menu-btn"
            type="button"
            aria-label={open ? '메뉴 닫기' : '메뉴 열기'}
            aria-expanded={open}
            aria-controls="mobileNav"
            onClick={() => setOpen(!open)}
          >
            <Icon name={open ? 'close' : 'menu'} />
          </button>
        </div>
      </div>
      {open && (
        <nav className="mobile-nav" id="mobileNav" aria-label="모바일 메뉴" onClick={() => setOpen(false)}>
          {SECTIONS.map((s) => (
            <Fragment key={s.href}>
              <a href={s.href}>{s.label === '요금제' ? '요금제 전체 비교' : s.label}</a>
              {s.dropdown &&
                [...partners.values()].map((p) => (
                  <a key={p.code} className="sub" href={partnerPath(p.code)} onClick={pick(partnerPath(p.code))}>
                    {p.name}
                  </a>
                ))}
            </Fragment>
          ))}
          <Link to="/ai">알뜰AI</Link>
          {(aiCategories.data ?? []).map((c) => (
            <Link key={c.slug} className="sub" to={`/ai/${c.slug}`}>
              {c.name}
            </Link>
          ))}
          <a href="#" onClick={pending}>
            이벤트
          </a>
        </nav>
      )}
    </header>
  )
}
