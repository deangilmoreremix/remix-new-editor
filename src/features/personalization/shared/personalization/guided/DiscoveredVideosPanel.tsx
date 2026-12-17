'use client'
/**
 * "Videos" in What we found: the business's own published videos, with what each one is and which product or service it is about.
 * A plain video file can be previewed and, once the customer confirms they have the right to use it, brought in as the video's source
 * footage through the same path an uploaded video takes (so preview, trim, volume and export work as they do for any uploaded video).
 * Embedded (YouTube / Vimeo) and streaming videos are shown as references only. Nothing is downloaded until the customer asks.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { firstFeaturedItem, usePlanSelection } from '../planUiStore'
import type { BeamBusinessProfile } from '../beamProfileContent'
import { approvalFor, discoveredVideos, recommendVideo, videoFit, videosForSelection, type DiscoveredVideo, type VideoPurpose } from '../discoveredVideos'
import { checkDecoding, importVideo, probeVideo, type DecodeCheck, type VideoProbe } from '../videoImport'
import { CLIP_MODE_HINT, CLIP_MODE_LABEL, MAX_CLIPS, newClip, registerClipBlob, type ClipMode, type PreviewClip } from '../preview/clipLayers'
import { ClipsPanel } from './ClipsPanel'
import { C, labelStyle } from './tokens'
import { displayHost } from '../displayUrl'
import { FoundEmpty, FoundGroup } from './FoundRows'

type Filter = 'suggested' | 'all' | 'background' | VideoPurpose
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'suggested', label: 'For this video' }, { id: 'all', label: 'All' }, { id: 'product_demo', label: 'Product demos' },
  { id: 'service_demo', label: 'Service demos' }, { id: 'promotional', label: 'Promotional' }, { id: 'background', label: 'Background footage' },
]
const PURPOSE_LABEL: Record<VideoPurpose, string> = {
  product_demo: 'Product demonstration', service_demo: 'Service demonstration', promotional: 'Promotional', facility: 'Facility', testimonial: 'Testimonial', other: 'Video',
}
const kindLabel = (v: DiscoveredVideo) => (v.kind === 'direct' ? 'Video file' : v.kind === 'embed' ? `Hosted on ${v.provider === 'vimeo' ? 'Vimeo' : 'YouTube'} · reference only` : 'Reference only')

const btn = (on = false, disabled = false) => ({
  border: `1px solid ${on ? C.cyanBorder : C.border}`, borderRadius: 9, padding: '4px 12px', minHeight: 30, fontSize: 12, fontWeight: 700,
  background: on ? C.cyanSoft : 'transparent', color: on ? C.cyan : C.text, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, flexShrink: 0,
} as const)

export function DiscoveredVideosPanel({ profile }: { profile: BeamBusinessProfile }) {
  const ctx = useDemoPersonalize() as ReturnType<typeof useDemoPersonalize> & { fitPreviewToVideo?: (url: string, fallback?: { durationSec?: number; aspectRatio?: string }) => void }
  const { clientForm, previewVideo, setPreviewVideo, approvedFootage, setApprovedFootage, previewSettings, addPreviewClip, updatePreviewClip, removePreviewClip } = ctx
  const all = useMemo(() => discoveredVideos(profile), [profile])
  // The item this video is about: what the customer featured, else the form's value. One clip is recommended, so the first featured item.
  const [featured] = usePlanSelection()
  const productService = firstFeaturedItem(featured, (clientForm as { productService?: string }).productService)
  const selection = useMemo(() => videosForSelection(all, productService), [all, productService])
  const rec = useMemo(() => recommendVideo(profile, productService), [profile, productService])
  const [filter, setFilter] = useState<Filter>('suggested')
  const [open, setOpen] = useState<string | null>(null)
  const [rights, setRights] = useState<Record<string, boolean>>({})
  const [probes, setProbes] = useState<Record<string, VideoProbe>>({})
  const [decodes, setDecodes] = useState<Record<string, DecodeCheck>>({})
  const [clipBusy, setClipBusy] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ id: string; text: string } | null>(null)
  const importedUrl = useRef<string | null>(null)
  const abort = useRef<AbortController | null>(null)

  // The approval stands for the footage that is in use: choosing another video elsewhere replaces it.
  useEffect(() => {
    if (approvedFootage && previewVideo && importedUrl.current && previewVideo.url !== importedUrl.current) { setApprovedFootage(null); importedUrl.current = null }
  }, [approvedFootage, previewVideo, setApprovedFootage])
  useEffect(() => () => abort.current?.abort(), [])

  const shown = useMemo(() => {
    if (filter === 'suggested') return [...selection.own, ...selection.general]
    if (filter === 'all') return all
    // Footage of the business's premises and general scenes: it suits behind or beside a message better than as the demonstration of one item.
    if (filter === 'background') return all.filter((v) => v.purpose === 'facility' || v.purpose === 'other')
    return all.filter((v) => v.purpose === filter)
  }, [all, filter, selection])

  const compAspect = previewSettings?.width && previewSettings?.height ? previewSettings.width / previewSettings.height : null
  const inUse = Boolean(approvedFootage && previewVideo && importedUrl.current && previewVideo.url === importedUrl.current)

  const bringIn = async (v: DiscoveredVideo, approvedAlready = false) => {
    if (!v.importEligible || (!approvedAlready && !rights[v.id])) return
    setMessage(null); setBusy(v.id)
    abort.current?.abort(); abort.current = new AbortController()
    const r = await importVideo(v.url, { signal: abort.current.signal })
    if (!r.ok) { setBusy(null); if (r.reason !== 'aborted') setMessage({ id: v.id, text: r.message }); return }
    const probe = await probeVideo(r.objectUrl)
    if (!probe.playable) { URL.revokeObjectURL(r.objectUrl); setBusy(null); setMessage({ id: v.id, text: probe.message ?? 'This browser cannot play this video.' }); return }
    if (importedUrl.current) URL.revokeObjectURL(importedUrl.current)
    importedUrl.current = r.objectUrl
    setPreviewVideo({ url: r.objectUrl, poster: v.posterUrl ?? null, title: v.title, kind: 'uploaded' })
    ctx.fitPreviewToVideo?.(r.objectUrl, { durationSec: probe.durationSeconds, aspectRatio: probe.width && probe.height ? `${probe.width}:${probe.height}` : undefined })
    setApprovedFootage(approvalFor(v, probe))
    setProbes((p) => ({ ...p, [v.id]: probe }))
    void checkDecoding(v.url, { width: probe.width, height: probe.height, durationSeconds: probe.durationSeconds }).then((d) => setDecodes((x) => ({ ...x, [v.id]: d })))
    setBusy(null)
  }

  const videoSeconds = previewSettings?.fps && previewSettings?.durationInFrames ? previewSettings.durationInFrames / previewSettings.fps : undefined
  const clips = previewSettings?.clips ?? []

  /** Brings a file in and places it inside the video as a picture-in-picture inset, a framed window or a full-screen cut-in. */
  const bringInClip = async (v: DiscoveredVideo, mode: ClipMode) => {
    if (!v.importEligible || !rights[v.id]) return
    if (clips.length >= MAX_CLIPS) { setMessage({ id: v.id, text: `A video holds up to ${MAX_CLIPS} clips. Remove one first.` }); return }
    setMessage(null); setBusy(v.id)
    abort.current?.abort(); abort.current = new AbortController()
    const r = await importVideo(v.url, { signal: abort.current.signal })
    if (!r.ok) { setBusy(null); if (r.reason !== 'aborted') setMessage({ id: v.id, text: r.message }); return }
    const probe = await probeVideo(r.objectUrl)
    if (!probe.playable) { URL.revokeObjectURL(r.objectUrl); setBusy(null); setMessage({ id: v.id, text: probe.message ?? 'This browser cannot play this video.' }); return }
    const clip = newClip({
      id: `clip-${v.id}-${Date.now().toString(36)}`, mediaUrl: v.url, url: r.objectUrl, title: v.title, sourceUrl: v.sourceUrl, videoId: v.id, mode,
      aspect: compAspect, videoSeconds, clipSeconds: probe.durationSeconds,
    })
    if (!addPreviewClip?.(clip)) { URL.revokeObjectURL(r.objectUrl); setBusy(null); setMessage({ id: v.id, text: `A video holds up to ${MAX_CLIPS} clips. Remove one first.` }); return }
    setProbes((p) => ({ ...p, [v.id]: probe }))
    void checkDecoding(v.url, { width: probe.width, height: probe.height, durationSeconds: probe.durationSeconds }).then((d) => setDecodes((x) => ({ ...x, [v.id]: d })))
    setBusy(null)
  }

  /** After a reload the clip's settings are saved but its file is not loaded: bring it in again from its website address. */
  const bringClipBack = async (c: PreviewClip) => {
    setClipBusy(c.id)
    const r = await importVideo(c.mediaUrl)
    if (!r.ok) { setClipBusy(null); setMessage({ id: c.videoId ?? c.id, text: r.message }); return }
    registerClipBlob(r.objectUrl)
    updatePreviewClip?.(c.id, { url: r.objectUrl })
    setClipBusy(null)
  }

  const remove = () => {
    if (importedUrl.current) { URL.revokeObjectURL(importedUrl.current); importedUrl.current = null }
    if (inUse) setPreviewVideo(null)
    setApprovedFootage(null)
  }

  const reimport = approvedFootage && !inUse ? all.find((v) => v.id === approvedFootage.videoId) ?? null : null

  if (all.length === 0) return <FoundEmpty>This website published no videos we could read.</FoundEmpty>
  return (
    <div data-testid="discovered-videos">
      {approvedFootage && (
        <div data-testid="approved-footage" style={{ marginTop: 14, padding: '10px 12px', borderRadius: 12, background: C.cyanSoft, border: `1px solid ${C.cyanBorder}`, display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0, fontSize: 13 }}>
            <strong>{inUse ? 'In your video' : 'Approved footage'}:</strong> {approvedFootage.title}
            {(approvedFootage.product || approvedFootage.service) ? <span style={{ color: C.muted }}> · {approvedFootage.product ?? approvedFootage.service}</span> : null}
            {!inUse && <div style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>The file is not loaded in this tab. Bring it in again to see it in your video.</div>}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {!inUse && reimport && <button type="button" data-testid="footage-reimport" disabled={busy !== null} onClick={() => void bringIn(reimport, true)} style={btn(true, busy !== null)}>{busy === reimport.id ? 'Bringing in…' : 'Bring it in again'}</button>}
            <button type="button" data-testid="footage-remove" onClick={remove} style={btn()}>Remove</button>
          </div>
        </div>
      )}

      <ClipsPanel clips={clips} videoSeconds={videoSeconds} busyId={clipBusy} onChange={(id, patch) => updatePreviewClip?.(id, patch)} onRemove={(id) => removePreviewClip?.(id)} onBringBack={(c) => void bringClipBack(c)} />

      <div style={{ marginTop: 14, display: 'flex', gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="Video filter">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} data-testid={`video-filter-${f.id}`} onClick={() => setFilter(f.id)} style={btn(filter === f.id)}>{f.label}</button>
        ))}
      </div>
      <div data-testid="video-recommendation" style={{ marginTop: 10, fontSize: 12, color: C.muted, lineHeight: 1.5 }}>
        {rec.status === 'missing' ? `No usable footage to suggest. ${rec.reason}` : `Suggested: ${rec.video?.title}. ${rec.reason}`}
        {selection.unavailableFor && <> <strong style={{ color: C.text }}>No demonstration of {selection.unavailableFor} was found</strong>; business footage below is an alternative, not its demonstration.</>}
      </div>

      <FoundGroup title={filter === 'suggested' ? 'Videos for this video' : 'Videos'} count={shown.length}>
        {shown.length === 0 && <FoundEmpty>No videos in this group.</FoundEmpty>}
        {shown.map((v) => {
          const probe = probes[v.id]
          const w = probe?.width ?? v.width, h = probe?.height ?? v.height
          const fit = compAspect && w && h ? videoFit({ width: w, height: h }, compAspect) : null
          const isOwn = selection.own.includes(v)
          return (
            <li key={v.id} data-testid="video-row" style={{ padding: '12px 0', borderBottom: `1px solid ${C.border}` }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                {v.posterUrl && <img src={v.posterUrl} alt="" loading="lazy" style={{ width: 96, height: 60, objectFit: 'cover', borderRadius: 8, flexShrink: 0, background: C.field }} />}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{v.title}</div>
                  <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
                    {PURPOSE_LABEL[v.purpose]}{(v.product || v.service) ? ` · ${v.product ?? v.service}` : ''}{isOwn ? ' · for your chosen item' : ''}
                  </div>
                  <div data-testid="video-kind" style={{ ...labelStyle, marginTop: 4, color: v.importEligible ? C.green : C.muted2 }}>{kindLabel(v)}</div>
                  <div style={{ fontSize: 11, color: C.muted2, marginTop: 2 }}>
                    Found on {displayHost(v.sourceUrl)}{v.durationSeconds || probe?.durationSeconds ? ` · ${Math.round(probe?.durationSeconds ?? v.durationSeconds ?? 0)} s` : ''}{w && h ? ` · ${w}×${h}` : ''}
                  </div>
                  {fit && <div data-testid="video-fit" style={{ fontSize: 11, color: fit.fits ? C.green : C.muted, marginTop: 2 }}>{fit.text}</div>}
                  {v.note && !v.importEligible && <div style={{ fontSize: 11, color: C.muted2, marginTop: 2 }}>{v.note}</div>}
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {v.kind === 'direct'
                    ? <button type="button" data-testid="video-preview" onClick={() => setOpen(open === v.id ? null : v.id)} style={btn(open === v.id)}>{open === v.id ? 'Hide' : 'Preview'}</button>
                    : <a href={v.url} target="_blank" rel="noopener noreferrer" data-testid="video-open" style={{ ...btn(), textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>Open</a>}
                </div>
              </div>
              {open === v.id && v.kind === 'direct' && (
                // Playing a file from another website needs no permission; nothing is saved by previewing.
                <video data-testid="video-player" src={v.url} controls preload="metadata" playsInline poster={v.posterUrl}
                  onLoadedMetadata={(e) => { const el = e.currentTarget; setProbes((p) => ({ ...p, [v.id]: { playable: true, hasAudio: null, durationSeconds: Number.isFinite(el.duration) ? el.duration : undefined, width: el.videoWidth || undefined, height: el.videoHeight || undefined } })) }}
                  onError={() => setProbes((p) => ({ ...p, [v.id]: { playable: false, hasAudio: null, message: 'This browser cannot play this video.' } }))}
                  style={{ width: '100%', maxHeight: 260, marginTop: 10, borderRadius: 10, background: '#000' }} />
              )}
              {probe && !probe.playable && <div data-testid="video-problem" style={{ fontSize: 12, color: C.danger, marginTop: 6 }}>{probe.message}</div>}
              {v.importEligible && (
                <div style={{ marginTop: 10, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: C.muted }}>
                    <input type="checkbox" data-testid="video-rights" checked={Boolean(rights[v.id])} onChange={(e) => setRights((r) => ({ ...r, [v.id]: e.target.checked }))} />
                    I have the right to use this video
                  </label>
                  <button type="button" data-testid="video-use" disabled={!rights[v.id] || busy !== null} onClick={() => void bringIn(v)} style={btn(true, !rights[v.id] || busy !== null)}>
                    {busy === v.id ? 'Bringing in…' : approvedFootage?.videoId === v.id && inUse ? 'In use' : 'Use as source footage'}
                  </button>
                  {(['pip', 'window', 'broll'] as ClipMode[]).map((m) => (
                    <button key={m} type="button" data-testid={`video-add-${m}`} disabled={!rights[v.id] || busy !== null || !addPreviewClip} title={CLIP_MODE_HINT[m]} onClick={() => void bringInClip(v, m)} style={btn(false, !rights[v.id] || busy !== null || !addPreviewClip)}>
                      Add as {CLIP_MODE_LABEL[m].toLowerCase()}
                    </button>
                  ))}
                </div>
              )}
              {decodes[v.id]?.message && <div data-testid="video-decode-note" style={{ fontSize: 12, color: decodes[v.id].supported === false ? C.danger : C.muted, marginTop: 6, lineHeight: 1.5 }}>{decodes[v.id].message}</div>}
              {message?.id === v.id && <div data-testid="video-import-error" role="alert" style={{ fontSize: 12, color: C.danger, marginTop: 8, lineHeight: 1.5 }}>{message.text}</div>}
            </li>
          )
        })}
      </FoundGroup>
      <p style={{ fontSize: 11, color: C.muted2, marginTop: 10, lineHeight: 1.5 }}>
        A video being public does not mean it may be reused. Only use footage you own or have permission to use. Imported footage stays in this browser tab; nothing is uploaded to a server.
      </p>
    </div>
  )
}
