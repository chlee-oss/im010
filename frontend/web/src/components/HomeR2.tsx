import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import gongThink from '../assets/mascot/gong-think.webp'
import gongWow from '../assets/mascot/gong-wow.webp'
import yangHi from '../assets/mascot/yang-hi.webp'
import yangThink from '../assets/mascot/yang-think.webp'
import { dotDate } from '../lib/format'
import { usePartners } from '../lib/partners'
import { seasonCopy } from '../lib/season'
import { useApi } from '../lib/useApi'
import Icon from './Icon'

/**
 * 메인 리뉴얼 R2 조각: 바로가기 카드 · 통신비 점검 띠 · 두 친구 소개 · 제휴사 띠.
 * 같은 목록 요청은 api 에서 30초 동안 나눠 쓴다 (배너 · 금주의 요금과 같은 요청).
 */

function usePlanCounts() {
  const postpaid = useApi((signal) => api.plans('POSTPAID', undefined, signal), [])
  const prepaid = useApi((signal) => api.plans('PREPAID', undefined, signal), [])
  const internet = useApi((signal) => api.internetProducts(undefined, signal), [])
  return { postpaid: postpaid.data, prepaid: prepaid.data, internet: internet.data }
}

const QUICK_ICON: Record<string, string> = { postpaid: 'smartphone', prepaid: 'credit_card', internet: 'wifi', used: 'phone_android' }

/** 배너 아래 겹쳐 올린 바로가기 카드 4개 (찾기 탭과 같은 이름) */
export function QuickCards() {
  const { postpaid, prepaid, internet } = usePlanCounts()
  const cards = [
    { key: 'postpaid', to: '/postpaid', title: '알뜰폰 요금제', sub: postpaid ? `후불 ${postpaid.length}개` : '후불 요금제' },
    { key: 'prepaid', to: '/prepaid', title: '선불 요금제', sub: prepaid ? `선불 ${prepaid.length}개` : '선불 요금제' },
    { key: 'internet', to: '/internet', title: '인터넷', sub: internet ? `${internet.length}개 상품` : '인터넷 상품' },
  ]
  return (
    <nav className="wrap quick lift" aria-label="바로가기">
      {cards.map((c) => (
        <Link key={c.key} className="qcard" to={c.to}>
          <span className="ico">
            <Icon name={QUICK_ICON[c.key]} />
          </span>
          <span>
            <span className="t">{c.title}</span>
            <br />
            <span className="s">{c.sub}</span>
          </span>
          <Icon name="chevron_right" className="arr" />
        </Link>
      ))}
      {/* 중고폰 마켓: 요금제 찾기의 중고폰 탭(오픈 준비 안내)으로 */}
      <Link className="qcard" to="/#used">
        <span className="ico">
          <Icon name={QUICK_ICON.used} />
        </span>
        <span>
          <span className="t">중고폰 마켓</span>
          <br />
          <span className="s">오픈 준비 중</span>
        </span>
        <Icon name="chevron_right" className="arr" />
      </Link>
    </nav>
  )
}

/** 통신비 점검 띠: 점검 세 가지 (제목은 시즌에 따라 — lib/season) */
export function BillCheck() {
  const { postpaid, internet } = usePlanCounts()
  const [title] = useState(() => seasonCopy(new Date()).checkTitle)
  // 할인이 끝나면 요금이 오르는 후불 요금제 수
  const rise = (postpaid ?? []).filter(
    (p) => p.discountMonths && p.discountMonths < 24 && p.priceAfterDiscount != null && p.monthlyPrice != null && p.priceAfterDiscount > p.monthlyPrice,
  ).length
  const items = [
    {
      to: '/postpaid',
      title: '할인이 끝나는 달 확인',
      body: postpaid
        ? `후불 ${postpaid.length}개 중 ${rise}개는 할인 기간이 끝나면 요금이 올라요. 지금 요금제의 할인 종료 달을 확인해 보세요.`
        : '할인 기간이 끝나면 요금이 오르는 요금제가 많아요. 지금 요금제의 할인 종료 달을 확인해 보세요.',
      go: '요금제 찾기',
    },
    {
      to: '/postpaid',
      title: '실제로 쓰는 데이터로 다시 고르기',
      body: '최근 몇 달 쓴 데이터만큼 조건을 골라 비교해 보세요. 지금 요금제보다 싼 요금제가 보일 수 있어요.',
      go: '조건으로 요금제 찾기',
    },
    {
      to: '/internet',
      title: '인터넷 약정 끝나는 때 확인',
      body: `약정이 끝났다면 갈아탈 때예요. 인터넷${internet ? ` ${internet.length}개` : ''} 상품을 같은 기준으로 비교해요.`,
      go: '인터넷 상품 보기',
    },
  ]
  return (
    <section className="bill" aria-labelledby="billTitle">
      <div className="wrap">
        <div className="bill-head">
          <h2 id="billTitle">
            {title[0]}
            <br />
            {title[1]}
          </h2>
          <p>공일이와 양공이가 함께 챙겨 드릴게요.</p>
          <Link to="/ai">알뜰AI 통신비 절약 글 보기 →</Link>
          <img className="yang" src={yangThink} alt="" loading="lazy" />
          <img className="gong" src={gongThink} alt="" loading="lazy" />
        </div>
        <div className="bill-list">
          {items.map((it) => (
            <Link key={it.title} className="bill-item" to={it.to}>
              <span className="ck">
                <Icon name="check" />
              </span>
              <span>
                <b>{it.title}</b>
                <span className="d">{it.body}</span>
              </span>
              <span className="go">{it.go} →</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

const FACEBOOK_URL = 'https://www.facebook.com/profile.php?id=61597403531022'

/** im010 홍보대사 공일이와 친구 양공이 소개 + im010 페이스북 */
export function Friends() {
  const [yang] = useState(() => seasonCopy(new Date()).yang)
  return (
    <section className="friends" aria-labelledby="friendsTitle">
      <div className="wrap">
        <h2 id="friendsTitle">im010을 소개하는 두 친구</h2>
        <div className="friend-list">
          <div className="friend">
            <img src={gongWow} alt="파란 안경을 쓴 흰 로봇 공일이" loading="lazy" />
            <div>
              <b>공일이</b>
              <p>im010 홍보대사예요. 페이스북에서 im010 소식을 전해요.</p>
            </div>
          </div>
          <div className="friend yang">
            <img src={yangHi} alt="헤드셋을 쓰고 손을 흔드는 붉은 양 양공이" loading="lazy" />
            <div>
              <b>양공이</b>
              <p>{yang}</p>
            </div>
          </div>
        </div>
        <a className="fb" href={FACEBOOK_URL} target="_blank" rel="noopener noreferrer">
          im010 페이스북에서 만나기 <Icon name="arrow_outward" />
        </a>
      </div>
    </section>
  )
}

/** 제휴사 · 기준일 띠 (예전 메인 소개 줄의 제휴사 표시를 옮김) */
export function PartnerStrip() {
  const partners = [...usePartners().values()]
  const { postpaid, prepaid } = usePlanCounts()
  const [today] = useState(() => dotDate(new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })))
  if (partners.length === 0) return null
  const total = (postpaid?.length ?? 0) + (prepaid?.length ?? 0)
  return (
    <section className="partners" aria-label="제휴사">
      <div className="wrap">
        <span className="stat">
          제휴사 <b>{partners.length}</b>곳{postpaid && prepaid ? <> · 요금제 <b>{total}</b>개를</> : '의 요금제를'} 같은 기준으로 비교해요{' '}
          <span className="muted">({today} 기준)</span>
        </span>
        <div className="logos">
          {partners.map((p) =>
            p.logoUrl ? (
              <img key={p.code} className="logo-box" src={p.logoUrl} alt={p.name} loading="lazy" />
            ) : (
              <span key={p.code} className="logo-chip" style={{ background: p.chipBg, color: p.chipFg }}>
                {p.name}
              </span>
            ),
          )}
        </div>
      </div>
    </section>
  )
}
