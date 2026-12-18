/** Business video templates (Remotion): data-driven preview with the Remotion Player, MP4 export and email GIF export in the browser. */
import React, { Suspense, useMemo, useState } from 'react'
import { NEUTRAL_BRAND, type BrandSlots } from '../../../lib/bizintel/visual/brandSlots'
import { VIDEO_FORMATS, VIDEO_META, buildStoryboard, validateVideoProps, videoExportStatus, type VideoFormat, type VideoId } from '../../../lib/bizintel/video/storyboard'
import type { GifDeps } from '../../../lib/bizintel/video/gifExport'
import { Notice, OutlineButton, download, input, kb, labelStyle, surface } from './ui'

const LazyPlayer = React.lazy(async () => {
  const [{ Player }, { StoryboardVideo }] = await Promise.all([import('@remotion/player'), import('../../../lib/bizintel/video/StoryboardVideo')])
  return { default: function BizPlayer(p: { storyboard: ReturnType<typeof buildStoryboard>; brand: BrandSlots }) {
    return <Player component={StoryboardVideo as any} inputProps={{ storyboard: p.storyboard, brand: p.brand }} durationInFrames={Math.max(1, p.storyboard.durationInFrames)} fps={p.storyboard.fps} compositionWidth={p.storyboard.width} compositionHeight={p.storyboard.height} controls acknowledgeRemotionLicense style={{ width: '100%', maxWidth: 560 }} />
  } }
})

const FIELD_HELP: Record<VideoId, string> = {
  'business-audit': 'Props JSON: businessName, findings [{title}], score {value,max,kind,source}, cta',
  'business-intro': 'Props JSON: businessName, tagline, offerings [], location, logoUrl, cta',
  promo: 'Props JSON: name, offerKind, benefit, points [], price, imageUrl, cta',
  'website-demo': 'Props JSON: siteName, currentImageUrl, proposedImageUrl, improvements [], cta',
  'competitor-comparison': 'Props JSON: title, metrics [{label, unit, kind, source, rows [{label, value, highlight}]}]',
  'business-stats': 'Props JSON: businessName, stats [{value, label, kind, source}], cta',
  proposal: 'Props JSON: businessName, preparedFor, summary, deliverables [], timeline [{step, when}], price, cta',
  'intro-outro': 'Props JSON: mode, businessName, tagline, website, cta',
  'animated-infographic': 'Props JSON: title, bars [{label, value, unit, highlight}], kind, source, takeaway',
}

export function BizVideoPanel({ accent = '#22d3ee', brand = NEUTRAL_BRAND, gifDeps }: { accent?: string; brand?: BrandSlots; gifDeps?: GifDeps }) {
  const [id, setId] = useState<VideoId>('business-intro')
  const [format, setFormat] = useState<VideoFormat>('landscape')
  const [json, setJson] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ tone: 'warn' | 'ok'; text: string } | null>(null)
  const text = json[id] ?? '{}'
  const parsed = useMemo(() => { try { return { ok: true as const, value: JSON.parse(text) } } catch (e) { return { ok: false as const, error: (e as Error).message } } }, [text])
  const validation = parsed.ok ? validateVideoProps(id, parsed.value) : null
  const storyboard = useMemo(() => (parsed.ok && validation?.ok ? buildStoryboard(id, parsed.value, format) : null), [id, parsed, validation, format])
  const status = storyboard ? videoExportStatus(storyboard) : { ok: false, reason: 'Fix the props first' }

  const exportMp4 = async () => {
    if (!storyboard) return
    setBusy('mp4'); setMsg(null)
    try {
      const [{ compositionFor }, { exportBizVideo }] = await Promise.all([import('../../../lib/bizintel/video/registry'), import('../../../lib/bizintel/video/videoExport')])
      const r = await exportBizVideo(compositionFor(id, parsed.value, brand, format), { container: 'mp4' })
      if (r.ok) { download(r.blob, `${id}.mp4`); setMsg({ tone: 'ok', text: `Exported ${kb(r.blob.size)} MP4.` }) } else setMsg({ tone: 'warn', text: r.error })
    } finally { setBusy('') }
  }
  const exportGif = async () => {
    if (!storyboard || !gifDeps) return
    setBusy('gif'); setMsg(null)
    try {
      const [{ compositionFor }, { exportBizGif }] = await Promise.all([import('../../../lib/bizintel/video/registry'), import('../../../lib/bizintel/video/gifExport')])
      const r = await exportBizGif(compositionFor(id, parsed.value, brand, format), gifDeps)
      if (r.ok) { download(new Blob([r.bytes as BlobPart], { type: 'image/gif' }), `${id}.gif`); setMsg({ tone: r.fits ? 'ok' : 'warn', text: `GIF ${kb(r.bytes.length)} at ${r.settings.width}px, ${r.settings.fps} fps${r.fits ? '' : ' (still above the email size budget)'}.` }) } else setMsg({ tone: 'warn', text: r.error })
    } finally { setBusy('') }
  }

  return (
    <div style={{ ...surface, display: 'grid', gridTemplateColumns: 'minmax(240px, 1fr) minmax(260px, 580px)', gap: 16 }}>
      <div>
        <strong>Business videos</strong>
        <div style={{ color: '#9ca3af' }}>Built from the data you give it. Missing items show as placeholders and block export. Rendered in your browser.</div>
        <label style={labelStyle}>Template<select style={input} value={id} onChange={(e) => setId(e.target.value as VideoId)}>{VIDEO_META.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
        <label style={labelStyle}>Format<select style={input} value={format} onChange={(e) => setFormat(e.target.value as VideoFormat)}>{(Object.keys(VIDEO_FORMATS) as VideoFormat[]).map((f) => <option key={f} value={f}>{f} {VIDEO_FORMATS[f].width}x{VIDEO_FORMATS[f].height}</option>)}</select></label>
        <label style={labelStyle}>{FIELD_HELP[id]}<textarea style={{ ...input, minHeight: 180, fontFamily: 'ui-monospace, monospace', fontSize: 12 }} value={text} onChange={(e) => setJson((s) => ({ ...s, [id]: e.target.value }))} spellCheck={false} /></label>
        {!parsed.ok && <Notice tone="warn">Not valid JSON: {parsed.error}</Notice>}
        {validation?.errors.map((e) => <Notice key={e} tone="warn">{e}</Notice>)}
      </div>
      <div>
        {storyboard ? <Suspense fallback={<div>Loading player...</div>}><LazyPlayer storyboard={storyboard} brand={brand} /></Suspense> : <Notice tone="info">Preview appears when the props are valid.</Notice>}
        {storyboard?.disclosures.map((d) => <Notice key={d} tone="info">{d}</Notice>)}
        {!status.ok && storyboard && <Notice tone="info">{status.reason}</Notice>}
        <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <OutlineButton accent={accent} disabled={!status.ok || !!busy} onClick={exportMp4}>{busy === 'mp4' ? 'Exporting...' : 'Export MP4'}</OutlineButton>
          {gifDeps && <OutlineButton accent={accent} disabled={!status.ok || !!busy} onClick={exportGif}>{busy === 'gif' ? 'Making GIF...' : 'Export GIF for email'}</OutlineButton>}
        </div>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      </div>
    </div>
  )
}
