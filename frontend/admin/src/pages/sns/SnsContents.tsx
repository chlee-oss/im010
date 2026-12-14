import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Badge, Empty, Loading, PageHead, Pager, Tabs } from '../../components/ui'
import { get, post, qs } from '../../lib/api'
import { SNS_CHANNEL, SNS_KIND, SNS_SEASON_TAB, SNS_STATUS, SNS_THEME, dateTime } from '../../lib/format'
import { useMe } from '../../lib/me'
import { useNotify } from '../../lib/notice'
import type { SnsGenerateResult, SnsPage } from '../../lib/types'
import { useLoad } from '../../lib/useLoad'

export const SNS_STATUS_TONE: Record<string, 'green' | 'coral' | 'gray'> = { PENDING: 'coral', APPROVED: 'green', REJECTED: 'gray' }

/** CT-03 SNS 콘텐츠관리 — 목록 (자동으로 만든 초안 → 승인 → 내려받아 게시) */
export default function SnsContents() {
  const navigate = useNavigate()
  const notify = useNotify()
  const [params, setParams] = useSearchParams()
  const { can } = useMe()
  const status = params.get('status') ?? 'PENDING'
  const kind = params.get('kind') ?? ''
  const page = Number(params.get('page') ?? 1)
  const [genKind, setGenKind] = useState('WEEKLY')
  const [genTheme, setGenTheme] = useState('XMAS_SANTA')
  const [genTab, setGenTab] = useState('VIDEO')
  const [busy, setBusy] = useState(false)
  const { data, error, reload } = useLoad(() => get<SnsPage>('/contents/sns' + qs({ status: status === 'ALL' ? '' : status, kind, page })), [status, kind, page])

  const set = (key: string, value: string) => {
    const n = new URLSearchParams(params)
    if (value) n.set(key, value)
    else n.delete(key)
    if (key !== 'page') n.delete('page')
    setParams(n)
  }

  const generate = async () => {
    setBusy(true)
    try {
      const r = await post<SnsGenerateResult>('/contents/sns/generate', genKind === 'SEASON' ? { kind: genKind, theme: genTheme, tab: genTab } : { kind: genKind })
      if (r.id) {
        notify('ok', `${SNS_KIND[genKind]} 초안을 만들었습니다`)
        navigate(`/contents/sns/${r.id}`)
      } else {
        notify('error', r.message ?? '만들지 못했습니다')
        void reload()
      }
    } catch (e) {
      notify('error', e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHead title="SNS 콘텐츠관리">
        {can('CT-03', 'EDIT') && (
          <>
            <select value={genKind} onChange={(e) => setGenKind(e.target.value)} aria-label="만들 종류">
              {Object.entries(SNS_KIND).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            {genKind === 'SEASON' && (
              <>
                <select value={genTheme} onChange={(e) => setGenTheme(e.target.value)} aria-label="시즌 테마">
                  {Object.entries(SNS_THEME).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <select value={genTab} onChange={(e) => setGenTab(e.target.value)} aria-label="요금제 탭">
                  {Object.entries(SNS_SEASON_TAB).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </>
            )}
            <button className="primary" disabled={busy} onClick={generate}>
              지금 만들기
            </button>
          </>
        )}
      </PageHead>

      <div className="filters">
        <Tabs
          value={status}
          onChange={(v) => set('status', v)}
          tabs={[
            ['PENDING', `승인 대기${data ? ` (${data.pending})` : ''}`],
            ['APPROVED', '승인'],
            ['REJECTED', '반려'],
            ['ALL', '전체'],
          ]}
        />
        <div className="filter-row">
          <label>
            종류{' '}
            <select value={kind} onChange={(e) => set('kind', e.target.value)}>
              <option value="">전체</option>
              {Object.entries(SNS_KIND).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <span className="muted">
            매일 07:00 자동으로 초안을 만듭니다 (월요일 이번 주 추천 · 목요일 선불폰 · 매일 전날 새 요금제 · 가격 인하). 승인한 콘텐츠만 내려받아 게시합니다.
          </span>
        </div>
      </div>

      {!data ? (
        <Loading error={error} />
      ) : data.items.length === 0 ? (
        <Empty>해당하는 콘텐츠가 없습니다.</Empty>
      ) : (
        <>
          <table className="grid">
            <thead>
              <tr>
                <th>종류</th>
                <th>표지 제목</th>
                <th className="num">요금제</th>
                <th>가격 기준일</th>
                <th>상태</th>
                <th>게시 완료</th>
                <th>만든 일시</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map(({ content: c, slideCount, postedChannels }) => (
                <tr key={c.id} className="clickable" onClick={() => navigate(`/contents/sns/${c.id}`)}>
                  <td>
                    {SNS_KIND[c.kind]}
                    {c.theme && <div className="small muted">{SNS_THEME[c.theme]}</div>}
                  </td>
                  <td>
                    <b>{c.title}</b>
                    {c.subtitle && <div className="small muted">{c.subtitle}</div>}
                  </td>
                  <td className="num">
                    {slideCount}
                    {c.moreCount > 0 && <span className="muted small"> 외 {c.moreCount}</span>}
                  </td>
                  <td>{c.basisDate}</td>
                  <td>
                    <Badge tone={SNS_STATUS_TONE[c.status]}>{SNS_STATUS[c.status]}</Badge>
                  </td>
                  <td className="small">{postedChannels.length ? postedChannels.map((ch) => SNS_CHANNEL[ch]).join(' · ') : <span className="muted">-</span>}</td>
                  <td className="muted">
                    {c.createdBy === 'batch' ? '자동' : c.createdBy} · {dateTime(c.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={data.page} total={data.total} size={30} onChange={(p) => set('page', String(p))} />
        </>
      )}
    </>
  )
}
