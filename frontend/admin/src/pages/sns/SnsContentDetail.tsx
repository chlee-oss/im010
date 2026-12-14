import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Badge, Loading, Modal, PageHead } from '../../components/ui'
import { get, post, put, upload } from '../../lib/api'
import { SNS_CHANNEL, SNS_KIND, SNS_STATUS, SNS_THEME, dateTime } from '../../lib/format'
import { useMe } from '../../lib/me'
import { useNotify } from '../../lib/notice'
import {
  INSTAGRAM_PROFILE_LINK,
  channelCaption,
  download,
  mp4Type,
  recordShort,
  renderDeck,
  shortDuration,
  toPng,
  youtubeTitle,
  zip,
  type DeckInput,
} from '../../lib/snsRender'
import type { SnsChannel, SnsDetail } from '../../lib/types'
import { useLoad } from '../../lib/useLoad'
import { SNS_STATUS_TONE } from './SnsContents'

interface Form {
  title: string
  subtitle: string
  caption: string
  hashtags: string
}

const CHANNELS: SnsChannel[] = ['INSTAGRAM', 'FACEBOOK', 'YOUTUBE']
const CHECK_TEXT: Record<string, string> = { SAME: '같음', CHANGED: '달라짐', ENDED: '게시 중 아님' }

const toForm = (d: SnsDetail): Form => ({
  title: d.content.title,
  subtitle: d.content.subtitle ?? '',
  caption: d.content.caption,
  hashtags: d.hashtags.map((t) => '#' + t).join(' '),
})

const parseTags = (s: string) =>
  s
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, '').trim())
    .filter(Boolean)

/** CT-03 SNS 콘텐츠 — 미리보기 · 문구 수정 · 승인(카드 · 쇼츠를 만들어 올림) · 반려 · 내려받기 · 게시 완료 표시 */
export default function SnsContentDetail() {
  const id = Number(useParams().id)
  const { can } = useMe()
  const notify = useNotify()
  const { data: detail, error, setData } = useLoad(() => get<SnsDetail>(`/contents/sns/${id}`), [id])
  const [form, setForm] = useState<Form | null>(null)
  const [previews, setPreviews] = useState<string[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [shortUrl, setShortUrl] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const recordCanvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (detail) setForm(toForm(detail))
  }, [detail])

  const pending = detail?.content.status === 'PENDING'
  const canEdit = can('CT-03', 'EDIT') && pending
  const canApprove = can('CT-03', 'APPROVE') && pending
  const dirty = !!detail && !!form && JSON.stringify(form) !== JSON.stringify(toForm(detail))
  const blocked = detail?.checks.filter((c) => c.state !== 'SAME') ?? []

  const deck: DeckInput | null = useMemo(
    () =>
      detail && form
        ? {
            kind: detail.content.kind,
            theme: detail.content.theme,
            prepaid: detail.content.kind === 'PREPAID' || detail.content.linkPath === '/prepaid',
            title: form.title,
            subtitle: form.subtitle || null,
            basisDate: detail.content.basisDate,
            moreCount: detail.content.moreCount,
            slides: detail.slides,
            prepaidChargeText: detail.prepaidChargeText,
          }
        : null,
    [detail, form?.title, form?.subtitle], // eslint-disable-line react-hooks/exhaustive-deps
  )

  // 카드 미리보기 (표지 제목 · 부제를 고치면 다시 그린다)
  useEffect(() => {
    if (!deck || detail?.content.status === 'APPROVED') return
    let alive = true
    let urls: string[] = []
    const t = setTimeout(async () => {
      const canvases = await renderDeck(deck)
      const blobs = await Promise.all(canvases.map(toPng))
      urls = blobs.map((b) => URL.createObjectURL(b))
      if (alive) setPreviews(urls)
      else urls.forEach((u) => URL.revokeObjectURL(u))
    }, 250)
    return () => {
      alive = false
      clearTimeout(t)
      setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 1000)
    }
  }, [deck, detail?.content.status])

  useEffect(() => () => void (shortUrl && URL.revokeObjectURL(shortUrl)), [shortUrl])

  if (!detail || !form || !deck) return <Loading error={error} />
  const c = detail.content
  const hashtags = parseTags(form.hashtags)

  const act = async (label: string, task: () => Promise<SnsDetail | void>, done?: string) => {
    setBusy(label)
    try {
      const r = await task()
      if (r) setData(r)
      if (done) notify('ok', done)
    } catch (e) {
      notify('error', e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const save = () =>
    act('저장 중…', () => put<SnsDetail>(`/contents/sns/${id}`, { title: form.title, subtitle: form.subtitle, caption: form.caption, hashtags }), '저장했습니다')

  const previewShort = () =>
    act('쇼츠 미리보기 녹화 중…', async () => {
      const blob = await recordShort(deck, await renderDeck(deck), recordCanvas.current!, (s, total) => setBusy(`쇼츠 녹화 중… ${Math.floor(s)} / ${Math.round(total)}초 (이 탭을 벗어나지 마세요)`))
      setShortUrl(URL.createObjectURL(blob))
    })

  const approve = () => {
    if (!window.confirm(`카드 이미지와 쇼츠 영상을 만들어 올리고 승인합니다. 쇼츠 녹화에 약 ${Math.round(shortDuration(deck))}초 걸리며, 그동안 이 탭을 벗어나지 마세요.`)) return
    void act(
      '승인 준비 중…',
      async () => {
        const canvases = await renderDeck(deck)
        const cardUrls: string[] = []
        for (let i = 0; i < canvases.length; i++) {
          setBusy(`카드 올리는 중… ${i + 1} / ${canvases.length}`)
          const png = await toPng(canvases[i])
          cardUrls.push((await upload<{ url: string }>(`/contents/sns/${id}/assets`, new File([png], `card-${i + 1}.png`, { type: 'image/png' }))).url)
        }
        const video = await recordShort(deck, canvases, recordCanvas.current!, (s, total) => setBusy(`쇼츠 녹화 중… ${Math.floor(s)} / ${Math.round(total)}초 (이 탭을 벗어나지 마세요)`))
        setBusy('쇼츠 올리는 중…')
        const videoUrl = (await upload<{ url: string }>(`/contents/sns/${id}/assets`, new File([video], 'shorts.mp4', { type: 'video/mp4' }))).url
        setBusy('승인 중…')
        return post<SnsDetail>(`/contents/sns/${id}/approve`, { cardUrls, videoUrl })
      },
      '승인했습니다. 내려받아 게시해 주세요',
    )
  }

  const reject = () =>
    act('반려 중…', async () => {
      const r = await post<SnsDetail>(`/contents/sns/${id}/reject`, { reason })
      setRejecting(false)
      return r
    }, '반려했습니다')

  const downloadZip = () =>
    act('내려받기 준비 중…', async () => {
      const fetchBytes = async (url: string) => new Uint8Array(await (await fetch(url, { credentials: 'same-origin' })).arrayBuffer())
      const enc = new TextEncoder()
      const files = []
      for (let i = 0; i < detail.cardUrls.length; i++) files.push({ name: `card-${i + 1}.png`, data: await fetchBytes(detail.cardUrls[i]) })
      if (c.videoUrl) files.push({ name: 'shorts.mp4', data: await fetchBytes(c.videoUrl) })
      files.push({ name: 'instagram.txt', data: enc.encode(channelCaption(c, detail.hashtags, 'INSTAGRAM')) })
      files.push({ name: 'facebook.txt', data: enc.encode(channelCaption(c, detail.hashtags, 'FACEBOOK')) })
      files.push({ name: 'youtube.txt', data: enc.encode(`제목: ${youtubeTitle(c)}\n\n설명:\n${channelCaption(c, detail.hashtags, 'YOUTUBE')}`) })
      download(zip(files), `im010-sns-${c.id}-${c.basisDate}.zip`)
    })

  const copy = async (channel: SnsChannel) => {
    const text = channel === 'YOUTUBE' ? `${youtubeTitle(c)}\n\n${channelCaption(c, detail.hashtags, channel)}` : channelCaption(c, detail.hashtags, channel)
    await navigator.clipboard.writeText(text)
    notify('ok', `${SNS_CHANNEL[channel]} 게시글을 복사했습니다`)
  }

  const togglePosted = (ch: SnsChannel, on: boolean) => {
    const next = on ? [...detail.postedChannels, ch] : detail.postedChannels.filter((x) => x !== ch)
    void act('저장 중…', () => post<SnsDetail>(`/contents/sns/${id}/posted`, { channels: next }))
  }

  const set = (k: keyof Form, v: string) => setForm({ ...form, [k]: v })
  const approved = c.status === 'APPROVED'

  return (
    <>
      <PageHead title="SNS 콘텐츠">
        <Link to="/contents/sns">← 목록</Link>
      </PageHead>

      <div className="ai-editor sns-detail">
        <div>
          <section className="panel">
            <div className="panel-head">
              <h2>
                카드 {approved ? `(${detail.cardUrls.length}장)` : '미리보기'} <span className="muted small">1080×1350 · 인스타그램 4:5</span>
              </h2>
            </div>
            <div className="sns-cards">
              {(approved ? detail.cardUrls : previews).map((src, i) => (
                <a key={src} href={src} target="_blank" rel="noreferrer">
                  <img src={src} alt={`카드 ${i + 1}`} />
                </a>
              ))}
              {!approved && previews.length === 0 && <p className="muted">카드를 그리는 중…</p>}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>
                쇼츠 <span className="muted small">1080×1920 · 약 {Math.round(shortDuration(deck))}초 · 소리 없음</span>
              </h2>
              {!approved && (
                <button disabled={!!busy} onClick={previewShort}>
                  쇼츠 미리보기
                </button>
              )}
            </div>
            {!mp4Type() && <p className="hint">이 브라우저는 MP4 녹화를 지원하지 않습니다. 승인은 최신 Chrome에서 해 주세요.</p>}
            <div className="sns-shorts">
              <canvas ref={recordCanvas} className={busy?.startsWith('쇼츠 녹화') ? '' : 'hidden'} />
              {approved && c.videoUrl ? <video src={c.videoUrl} controls playsInline /> : shortUrl && !busy && <video src={shortUrl} controls playsInline />}
            </div>
            <p className="hint">음악은 게시할 때 인스타그램 · 유튜브 앱의 무료 음원을 붙여 주세요 (저작권 걱정 없음).</p>
          </section>

          <section className="panel">
            <h2>요금제 가격 대조</h2>
            <p className="muted small">카드에 넣은 가격과 지금 게시 중인 가격입니다. 달라진 요금제가 있으면 승인할 수 없습니다 — 반려한 뒤 [지금 만들기]로 다시 만들어 주세요.</p>
            <table className="grid">
              <thead>
                <tr>
                  <th>요금제</th>
                  <th>카드 가격</th>
                  <th>지금 가격</th>
                  <th>대조</th>
                </tr>
              </thead>
              <tbody>
                {detail.checks.map((k) => (
                  <tr key={k.planId}>
                    <td>
                      <Link to={`/plans/${k.planId}`}>{k.label}</Link>
                    </td>
                    <td>{k.cardPrice}</td>
                    <td>{k.currentPrice ?? '-'}</td>
                    <td>
                      <Badge tone={k.state === 'SAME' ? 'green' : 'red'}>{CHECK_TEXT[k.state]}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {detail.excluded.length > 0 && (
              <>
                <h3 className="sns-sub">초안에서 뺀 요금제</h3>
                <ul className="sns-excluded">
                  {detail.excluded.map((x) => (
                    <li key={x.planId}>
                      <Link to={`/plans/${x.planId}`}>{x.label}</Link> — {x.reason}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>

        <aside className="ai-side">
          <section className="panel">
            <div className="panel-head">
              <h2>
                {SNS_KIND[c.kind]}
                {c.theme && <span className="muted small"> · {SNS_THEME[c.theme]}</span>}
              </h2>
              <Badge tone={SNS_STATUS_TONE[c.status]}>{SNS_STATUS[c.status]}</Badge>
            </div>
            <dl className="history">
              <dt>가격 기준일</dt>
              <dd>{c.basisDate}</dd>
              <dt>연결 페이지</dt>
              <dd>{c.linkPath}</dd>
              <dt>만든 곳</dt>
              <dd>
                {c.createdBy === 'batch' ? '자동 (배치)' : c.createdBy} · {dateTime(c.createdAt)}
              </dd>
              {c.approvedAt && (
                <>
                  <dt>승인</dt>
                  <dd>
                    {c.approvedBy} · {dateTime(c.approvedAt)}
                  </dd>
                </>
              )}
              {c.status === 'REJECTED' && (
                <>
                  <dt>반려</dt>
                  <dd>
                    {c.updatedBy} · {c.rejectReason}
                  </dd>
                </>
              )}
            </dl>
            {pending && (
              <div className="ai-publish">
                {canEdit && (
                  <button disabled={!!busy || !dirty} onClick={save}>
                    {dirty ? '변경 저장' : '저장됨'}
                  </button>
                )}
                {canApprove && (
                  <>
                    <button
                      className="primary"
                      disabled={!!busy || dirty || blocked.length > 0 || !mp4Type()}
                      title={dirty ? '먼저 저장해 주세요' : blocked.length ? '가격이 달라진 요금제가 있습니다' : ''}
                      onClick={approve}
                    >
                      승인
                    </button>
                    <button className="danger" disabled={!!busy} onClick={() => setRejecting(true)}>
                      반려
                    </button>
                  </>
                )}
              </div>
            )}
            {busy && <p className="hint sns-busy">{busy}</p>}
            {dirty && <p className="hint">저장하지 않은 변경이 있습니다. 승인은 저장한 뒤에 할 수 있습니다.</p>}
          </section>

          {approved && (
            <section className="panel">
              <h2>게시하기</h2>
              <div className="actions left">
                <button className="primary" disabled={!!busy} onClick={downloadZip}>
                  ZIP 내려받기
                </button>
              </div>
              <p className="muted small">카드 이미지 · 쇼츠 영상 · 채널별 게시글(txt)이 들어 있습니다.</p>
              <div className="sns-channels">
                {CHANNELS.map((ch) => (
                  <div key={ch} className="sns-channel">
                    <b>{SNS_CHANNEL[ch]}</b>
                    <button onClick={() => copy(ch)}>게시글 복사</button>
                    <label className="inline">
                      <input
                        type="checkbox"
                        checked={detail.postedChannels.includes(ch)}
                        disabled={!!busy || !can('CT-03', 'EDIT')}
                        onChange={(e) => togglePosted(ch, e.target.checked)}
                      />{' '}
                      게시 완료
                    </label>
                  </div>
                ))}
              </div>
              <p className="hint">
                인스타그램은 본문 링크를 누를 수 없어 프로필 링크로 안내합니다. 프로필 링크: <code>{INSTAGRAM_PROFILE_LINK}</code>
              </p>
            </section>
          )}

          <section className="panel">
            <h2>문구</h2>
            <div className="form-grid one">
              <label>
                표지 제목 <span className="muted small">{form.title.length} / 40</span>
                <input value={form.title} maxLength={40} onChange={(e) => set('title', e.target.value)} disabled={!canEdit} />
              </label>
              <label>
                표지 부제 <span className="muted small">{form.subtitle.length} / 40</span>
                <input value={form.subtitle} maxLength={40} onChange={(e) => set('subtitle', e.target.value)} disabled={!canEdit} />
              </label>
              <label>
                캡션 (게시글 본문) <span className="muted small">{form.caption.length} / 1800 · 링크 안내와 해시태그는 채널별로 붙습니다</span>
                <textarea rows={12} value={form.caption} maxLength={1800} onChange={(e) => set('caption', e.target.value)} disabled={!canEdit} />
              </label>
              <label>
                해시태그 <span className="muted small">띄어쓰기로 구분 · 첫 번째 #광고는 항상 붙습니다</span>
                <input value={form.hashtags} onChange={(e) => set('hashtags', e.target.value)} disabled={!canEdit} />
              </label>
            </div>
            <p className="hint">요금제 카드의 가격 · 사양 문구는 데이터로 만들어 고칠 수 없습니다. 바뀌어야 하면 반려한 뒤 다시 만들어 주세요.</p>
          </section>

          <section className="panel">
            <h2>인스타그램 게시글 미리보기</h2>
            <pre className="sns-caption">{channelCaption({ ...c, caption: form.caption }, ['광고', ...hashtags.filter((t) => t !== '광고')], 'INSTAGRAM')}</pre>
          </section>
        </aside>
      </div>

      {rejecting && (
        <Modal title="반려" onClose={() => setRejecting(false)}>
          <div className="form-grid one">
            <label>
              반려 사유 <span className="muted small">{reason.length} / 300</span>
              <textarea rows={4} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
            </label>
          </div>
          <div className="actions">
            <button onClick={() => setRejecting(false)}>취소</button>
            <button className="danger" disabled={!!busy || !reason.trim()} onClick={reject}>
              반려
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
