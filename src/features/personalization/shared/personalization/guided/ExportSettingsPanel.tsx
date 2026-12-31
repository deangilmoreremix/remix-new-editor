'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Download, Image as ImageIcon, Loader2, X } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import {
  EXPORT_CODEC_CHOICES, EXPORT_FORMATS_CHOICES, EXPORT_QUALITY_LABELS, EXPORT_RESOLUTIONS, MAX_BITRATE_KBPS, MIN_BITRATE_KBPS, exportOutputSize, formatHoldsCodec, formatLabel, formatsForCodec, getExportPrefs, scaleForResolution, setExportPrefs, subscribeExportPrefs,
  type ExportCodecChoice, type ExportFormatChoice, type ExportPrefs, type ExportQualityChoice,
} from '../exportPrefs'
import { TRANSPARENT_CONTAINERS, TRANSPARENT_MP4_MESSAGE, TRANSPARENT_VIDEO_CODECS } from '../finalOutput'
import { gifBlocker } from '../gifPlan'
import { canvasEncodesWebp, WEBP_UNSUPPORTED_MESSAGE } from '../webpAnim'
import { STILL_FORMATS, pngBlobToJpeg, stillFileName, type StillFormat } from '../preview/stillFormats'
import { captureCompositionFrame } from '../preview/webStill'
import type { PreviewInputProps } from '../preview/types'
import type { WebExportSupport } from '../webExport'
import { C, chipStyle, hintStyle, labelStyle, secondaryButtonStyle, softPanelStyle } from './tokens'

const FPS_CHOICES = [24, 30, 60] as const
const QUALITY_ORDER: ExportQualityChoice[] = ['default', 'very-low', 'low', 'medium', 'high', 'very-high']

/**
 * Export settings for the in-browser render (Simple Mode step 4 and the Advanced editor share it): size, frame rate, file format,
 * quality, and a still picture (PNG / JPEG) of the finished frame. The choice is stored once (`exportPrefs`) and read by the render
 * itself, so what the panel shows is what the file gets. Formats this browser cannot encode are disabled with the reason.
 */
export function ExportSettingsPanel({ inputProps, disabled = false }: { inputProps: PreviewInputProps; disabled?: boolean }): React.JSX.Element {
  const ctx = useDemoPersonalize()
  const { updatePreviewComposition } = ctx
  const prefs = useSyncExternalStore(subscribeExportPrefs, getExportPrefs, getExportPrefs)
  const settings = inputProps.settings
  const [support, setSupport] = useState<WebExportSupport | null>(null)
  useEffect(() => {
    let live = true
    void import('../webExport').then((m) => m.probeWebExportSupport()).then((s) => { if (live) setSupport(s) })
    return () => { live = false }
  }, [])

  const kbpsNow = prefs.bitrateKbps
  const [bitrateText, setBitrateText] = useState<string>(kbpsNow === undefined ? '' : kbpsNow >= 1000 && kbpsNow % 1000 === 0 ? String(kbpsNow / 1000) : String(kbpsNow))
  const [bitrateUnit, setBitrateUnit] = useState<'kbps' | 'mbps'>(kbpsNow !== undefined && kbpsNow >= 1000 && kbpsNow % 1000 === 0 ? 'mbps' : 'kbps')
  const size = exportOutputSize(prefs, settings)
  if (!settings || !size) return null // no project settings yet (nothing to export)
  const gifReason = gifBlocker(settings)
  const isGif = prefs.format === 'gif' || prefs.format === 'webp'
  // Transparent needs VP9/VP8 in WebM or MKV: any other chosen format or codec (MP4, MOV, H.264, HEVC, AV1) cannot carry alpha.
  const transparentFormatOk = prefs.format === 'auto' || (TRANSPARENT_CONTAINERS as readonly string[]).includes(prefs.format)
  const transparentCodecOk = !prefs.codec || TRANSPARENT_VIDEO_CODECS.includes(prefs.codec)
  const transparentOk = transparentFormatOk && transparentCodecOk
  const seconds = settings.durationInFrames / Math.max(1, settings.fps)
  const noEncoder = support && !support.mp4.ok && !support.webm.ok
  // GIF needs no video encoder (frames are drawn by the renderer and written by a small JavaScript encoder), only a project that fits in one.
  // Animated WebP also needs a canvas that can save WebP (Safari cannot): the choice is greyed out with the reason instead of failing after the render.
  const webpReason = gifReason ?? (canvasEncodesWebp() ? null : WEBP_UNSUPPORTED_MESSAGE)
  const videoFormat = (id: ExportFormatChoice): id is 'mp4' | 'webm' | 'mkv' | 'mov' => id === 'mp4' || id === 'webm' || id === 'mkv' || id === 'mov'
  const formatOk = (id: ExportFormatChoice) => (id === 'webp' ? !webpReason : id === 'gif' ? !gifReason : !support || id === 'auto' || (videoFormat(id) ? (support[id]?.ok ?? true) : true))
  const formatReason = (id: ExportFormatChoice) => (id === 'webp' ? webpReason : id === 'gif' ? gifReason : !support || id === 'auto' ? null : videoFormat(id) ? support[id]?.reason ?? null : null)
  const unsupported = (['mp4', 'webm', 'mkv', 'mov'] as const).filter((id) => !formatOk(id)).map((id) => formatReason(id)).filter(Boolean) as string[]
  // Codec choices come from the browser's real encoder probe: one it cannot encode is greyed out with the compatibility message.
  const codecOk = (id: ExportCodecChoice) => id === 'auto' || !support?.codecs || support.codecs[id].ok
  const codecReason = (id: ExportCodecChoice) => (id === 'auto' || !support?.codecs ? null : support.codecs[id].reason)
  const chosenCodecMissing = !!prefs.codec && !codecOk(prefs.codec) && !isGif
  const kbps = prefs.bitrateKbps
  const applyBitrate = (text: string, unit: 'kbps' | 'mbps') => {
    setBitrateText(text)
    const n = Number(text.replace(',', '.'))
    if (!text.trim() || !Number.isFinite(n) || n <= 0) { setExportPrefs({ bitrateKbps: undefined }); return }
    setExportPrefs({ bitrateKbps: Math.round(unit === 'mbps' ? n * 1000 : n) })
  }
  const bitrateInvalid = bitrateText.trim() !== '' && (() => { const n = Number(bitrateText.replace(',', '.')); const k = bitrateUnit === 'mbps' ? n * 1000 : n; return !Number.isFinite(n) || k < MIN_BITRATE_KBPS || k > MAX_BITRATE_KBPS })()
  const estimatedMb = kbps !== undefined ? (kbps * 1000 * seconds) / 8 / 1_000_000 : null
  // An explicitly chosen format this browser cannot make: say so before the render, not after.
  const chosenMissing = prefs.format !== 'auto' && !formatOk(prefs.format)
  const missingReason = prefs.format === 'webp' ? webpReason : isGif ? gifReason : null

  return (
    <div data-testid="export-settings" style={{ ...softPanelStyle, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ ...labelStyle, margin: 0 }}>Export settings</div>

      <div>
        <div style={labelStyle}>Size</div>
        <div role="group" aria-label="Export size" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {EXPORT_RESOLUTIONS.map((r) => (
            <button key={r.id} type="button" data-testid={`export-res-${r.id}`} aria-pressed={prefs.resolution === r.id} disabled={disabled} onClick={() => setExportPrefs({ resolution: r.id })} style={chipStyle(prefs.resolution === r.id)}>{r.label}</button>
          ))}
        </div>
        <p data-testid="export-size-note" style={{ ...hintStyle, margin: '4px 0 0' }}>
          File size in pixels: {size.width} × {size.height}.{prefs.resolution === '1080p' && size.width === settings.width ? ' (The project is already 1080p or smaller; it is never enlarged.)' : ''}
          {isGif ? ' An animated GIF is at most 480 pixels wide, whatever size is chosen.' : ''}
        </p>
      </div>

      <div>
        <label style={labelStyle} htmlFor="export-fps">Frame rate</label>
        <div role="group" aria-label="Frame rate" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {FPS_CHOICES.map((f) => (
            <button key={f} id={f === 30 ? 'export-fps' : undefined} type="button" data-testid={`export-fps-${f}`} aria-pressed={settings.fps === f} disabled={disabled} onClick={() => updatePreviewComposition({ fps: f })} style={chipStyle(settings.fps === f)}>{f} fps</button>
          ))}
        </div>
        <p style={{ ...hintStyle, margin: '4px 0 0' }}>The same setting as “Smoothness” in the project, so the preview matches the file. The video is {seconds.toFixed(1)} s long at {settings.fps} fps; changing the rate keeps the length in seconds (the frame count scales with it){isGif ? '; a GIF always plays at 12.5 frames a second' : ''}.</p>
      </div>

      <div>
        <div style={labelStyle}>File format</div>
        <div role="group" aria-label="File format" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {EXPORT_FORMATS_CHOICES.map((f) => {
            const ok = formatOk(f.id)
            return (
              <button key={f.id} type="button" data-testid={`export-format-${f.id}`} aria-pressed={prefs.format === f.id} disabled={disabled || !ok} title={ok ? undefined : formatReason(f.id) ?? undefined} onClick={() => setExportPrefs({ format: f.id, ...(prefs.codec && !formatHoldsCodec(f.id, prefs.codec) ? { codec: undefined } : {}) })} style={{ ...chipStyle(prefs.format === f.id), opacity: ok ? 1 : 0.45 }}>{f.label}</button>
            )
          })}
        </div>
        {!support && <p style={{ ...hintStyle, margin: '4px 0 0' }}>Checking what this browser can encode…</p>}
        {support && unsupported.length > 0 && (
          <p data-testid="export-format-unsupported" role="status" style={{ ...hintStyle, margin: '4px 0 0', color: noEncoder ? C.danger : '#fcd34d' }}>{unsupported[0]}</p>
        )}
        {chosenMissing && <p data-testid="export-format-missing" role="alert" style={{ ...hintStyle, margin: '4px 0 0', color: C.danger }}>{missingReason ?? 'The chosen format is not available in this browser. Choose Automatic or the other format.'}</p>}
        {!chosenMissing && gifReason && <p data-testid="export-gif-unavailable" style={{ ...hintStyle, margin: '4px 0 0' }}>Animated GIF: {gifReason}</p>}
        {isGif && !gifReason && <p data-testid="export-gif-note" style={{ ...hintStyle, margin: '4px 0 0' }}>{prefs.format === 'webp' ? 'Animated WebP' : 'Animated GIF'}: no sound, 480 pixels wide at most, 12.5 frames a second, up to 32 seconds. Files are larger than MP4 for the same length.</p>}
        {support && !unsupported.length && <p style={{ ...hintStyle, margin: '4px 0 0' }}>Automatic gives MP4 (H.264) when this browser can encode it, otherwise WebM. MKV and MOV hold the same codecs; pick the codec below.</p>}
      </div>

      {!isGif && (
        <div>
          <label style={labelStyle} htmlFor="export-codec">Video codec</label>
          <select id="export-codec" data-testid="export-codec" value={prefs.codec ?? 'auto'} disabled={disabled} onChange={(e) => {
            const codec = e.target.value === 'auto' ? undefined : (e.target.value as NonNullable<ExportPrefs['codec']>)
            // Keep the chosen file format when it can hold the codec; otherwise let the codec pick its normal format.
            setExportPrefs({ codec, ...(codec && !formatHoldsCodec(prefs.format, codec) ? { format: 'auto' as const } : {}) })
          }} style={{ ...softPanelStyle, width: '100%', maxWidth: 260, color: C.text, fontSize: 12, padding: '6px 8px' }}>
            {EXPORT_CODEC_CHOICES.map((c) => {
              const holds = formatHoldsCodec(prefs.format, c.id === 'auto' ? undefined : c.id)
              return <option key={c.id} value={c.id} disabled={!codecOk(c.id)} title={codecReason(c.id) ?? undefined}>{c.label}{codecOk(c.id) ? '' : ' (not available in this browser)'}{codecOk(c.id) && !holds ? ' (switches the format)' : ''}</option>
            })}
          </select>
          {prefs.codec && <p data-testid="export-codec-note" style={{ ...hintStyle, margin: '4px 0 0' }}>{EXPORT_CODEC_CHOICES.find((c) => c.id === prefs.codec)?.label} can be saved as {formatsForCodec(prefs.codec).map(formatLabel).join(', ')}.{prefs.codec === 'h265' ? ' HEVC plays on Apple devices, recent Windows and most TVs, but not in every browser.' : prefs.codec === 'av1' ? ' AV1 gives the smallest files; older devices and some editors cannot play it.' : ''}</p>}
          {support?.codecs && (['h265', 'av1', 'vp9', 'vp8', 'h264'] as const).filter((c) => !support.codecs![c].ok).length > 0 && (
            <p data-testid="export-codec-unsupported" role="status" style={{ ...hintStyle, margin: '4px 0 0', color: '#fcd34d' }}>
              Not available in this browser: {(['h264', 'h265', 'vp9', 'vp8', 'av1'] as const).filter((c) => !support.codecs![c].ok).map((c) => EXPORT_CODEC_CHOICES.find((x) => x.id === c)?.label).join(', ')}. {support.codecs.h265.ok ? '' : support.codecs.h265.reason}
            </p>
          )}
          {chosenCodecMissing && <p data-testid="export-codec-missing" role="alert" style={{ ...hintStyle, margin: '4px 0 0', color: C.danger }}>{codecReason(prefs.codec!)} The export will stop with this message; it never swaps in another codec silently.</p>}
        </div>
      )}

      <div>
        <label style={labelStyle} htmlFor="export-quality">Quality (video bitrate)</label>
        <select id="export-quality" data-testid="export-quality" value={prefs.quality} disabled={disabled || kbps !== undefined} onChange={(e) => setExportPrefs({ quality: e.target.value as ExportQualityChoice })} style={{ ...softPanelStyle, width: '100%', maxWidth: 260, color: C.text, fontSize: 12, padding: '6px 8px' }}>
          {QUALITY_ORDER.map((q) => <option key={q} value={q}>{EXPORT_QUALITY_LABELS[q]}</option>)}
        </select>
        {!isGif && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
            <label style={{ ...hintStyle, margin: 0 }} htmlFor="export-bitrate">Or an exact bitrate</label>
            <input id="export-bitrate" data-testid="export-bitrate" inputMode="decimal" placeholder="e.g. 4000" value={bitrateText} disabled={disabled} aria-invalid={bitrateInvalid} onChange={(e) => applyBitrate(e.target.value, bitrateUnit)} style={{ ...softPanelStyle, width: 90, color: C.text, fontSize: 12, padding: '6px 8px' }} />
            <select aria-label="Bitrate unit" data-testid="export-bitrate-unit" value={bitrateUnit} disabled={disabled} onChange={(e) => { const u = e.target.value as 'kbps' | 'mbps'; setBitrateUnit(u); applyBitrate(bitrateText, u) }} style={{ ...softPanelStyle, color: C.text, fontSize: 12, padding: '6px 8px' }}>
              <option value="kbps">kbps</option>
              <option value="mbps">Mbps</option>
            </select>
            {kbps !== undefined && <button type="button" data-testid="export-bitrate-clear" disabled={disabled} onClick={() => { setBitrateText(''); setExportPrefs({ bitrateKbps: undefined }) }} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>Use the preset</button>}
          </div>
        )}
        {bitrateInvalid && <p data-testid="export-bitrate-invalid" role="alert" style={{ ...hintStyle, margin: '4px 0 0', color: C.danger }}>Enter a bitrate from {MIN_BITRATE_KBPS} kbps to {MAX_BITRATE_KBPS / 1000} Mbps. Until then the preset is used.</p>}
        <p data-testid="export-bitrate-note" style={{ ...hintStyle, margin: '4px 0 0' }}>
          {kbps !== undefined && estimatedMb !== null ? `Video at ${kbps >= 1000 ? `${(kbps / 1000).toFixed(kbps % 1000 === 0 ? 0 : 1)} Mbps` : `${kbps} kbps`}: about ${estimatedMb < 10 ? estimatedMb.toFixed(1) : Math.round(estimatedMb)} MB for ${seconds.toFixed(1)} s, before sound. The encoder spends less on a simple picture, so the real file can be smaller. ` : 'Lower quality gives a smaller file. '}
          {isGif ? 'Not used for an animated GIF.' : 'Timeline library animations follow the same size and quality.'}
        </p>
      </div>

      <div>
        <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 8 }} htmlFor="export-transparent">
          <input id="export-transparent" data-testid="export-transparent" type="checkbox" checked={Boolean(prefs.transparent) && transparentOk} disabled={disabled || !transparentOk} onChange={(e) => setExportPrefs({ transparent: e.target.checked })} />
          Transparent background (WebM with alpha)
        </label>
        <p data-testid="export-transparent-note" style={{ ...hintStyle, margin: '4px 0 0' }}>
          {transparentOk
            ? 'Leaves the footage, backdrop and dimming out so only your text, logo and shapes are in the file (VP9 with an alpha channel in WebM, or MKV; no footage sound). Opening and closing scenes keep their own background.'
            : <>{prefs.format === 'mp4' || prefs.format === 'mov' || prefs.codec === 'h264' || prefs.codec === 'h265' ? TRANSPARENT_MP4_MESSAGE : prefs.format === 'gif' || prefs.format === 'webp' ? 'Animated GIF and WebP made here have no transparency.' : 'AV1 cannot carry a transparent picture in this renderer; only VP9 and VP8 can.'}{' '}
              <button type="button" data-testid="export-transparent-switch" disabled={disabled} onClick={() => setExportPrefs({ format: 'webm', codec: undefined, transparent: true })} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Switch to transparent WebM</button></>}
        </p>
      </div>

      <StillExport inputProps={inputProps} disabled={disabled} />
      <p style={{ ...hintStyle, margin: 0 }}>The GIF button under the video preview still makes a quick 2-second GIF preview of one section.</p>
    </div>
  )
}

/** One finished frame as PNG or JPEG, with a thumbnail of what will be saved. */
function StillExport({ inputProps, disabled }: { inputProps: PreviewInputProps; disabled: boolean }): React.JSX.Element {
  const settings = inputProps.settings
  const prefs = useSyncExternalStore(subscribeExportPrefs, getExportPrefs, getExportPrefs)
  const [busy, setBusy] = useState(false)
  const [format, setFormat] = useState<StillFormat>('png')
  const [thumb, setThumb] = useState<{ url: string; w: number; h: number; bytes: number; format: StillFormat; blob: Blob; frame: number } | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => { abortRef.current?.abort() }, [])
  useEffect(() => () => { if (thumb) URL.revokeObjectURL(thumb.url) }, [thumb])

  const frame = Math.max(0, Math.min(settings.durationInFrames - 1, Math.round(settings.durationInFrames * 0.4)))
  const make = async () => {
    if (busy) return
    const ac = new AbortController(); abortRef.current = ac
    setBusy(true); setNote(null)
    try {
      const scale = prefs.resolution === 'source' ? 1 : scaleForResolution(settings, prefs.resolution)
      const shot = await captureCompositionFrame({ inputProps, frame, scale, signal: ac.signal })
      if (!shot.ok) { setNote(shot.reason === 'cancelled' ? 'Cancelled.' : shot.error); return }
      let blob = shot.blob
      if (format === 'jpeg') {
        const jpeg = await pngBlobToJpeg(shot.blob)
        if (!jpeg.ok) { setNote(jpeg.error); return }
        blob = jpeg.blob
      }
      setThumb({ url: URL.createObjectURL(blob), w: shot.width, h: shot.height, bytes: blob.size, format, blob, frame: shot.frame })
    } finally { setBusy(false); abortRef.current = null }
  }
  const save = () => {
    if (!thumb) return
    const a = document.createElement('a')
    a.href = thumb.url; a.download = stillFileName(thumb.frame, thumb.format); a.rel = 'noopener'
    document.body.appendChild(a); a.click(); a.remove()
  }
  return (
    <div data-testid="export-still">
      <div style={labelStyle}>Still picture (one finished frame)</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <div role="group" aria-label="Still format" style={{ display: 'flex', gap: 6 }}>
          {STILL_FORMATS.map((f) => <button key={f.id} type="button" data-testid={`export-still-${f.id}`} aria-pressed={format === f.id} disabled={busy} onClick={() => { setFormat(f.id); setThumb(null) }} style={chipStyle(format === f.id)}>{f.label}</button>)}
        </div>
        <button type="button" data-testid="export-still-make" disabled={disabled || busy} onClick={() => void make()} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {busy ? <Loader2 size={12} className="animate-spin" /> : <ImageIcon size={12} />} {busy ? 'Drawing the frame…' : 'Make still'}
        </button>
        {busy && <button type="button" data-testid="export-still-cancel" onClick={() => abortRef.current?.abort()} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 6 }}><X size={12} /> Cancel</button>}
        {thumb && <button type="button" data-testid="export-still-save" onClick={save} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 6 }}><Download size={12} /> Save {thumb.format.toUpperCase()}</button>}
      </div>
      {thumb && (
        <div data-testid="export-still-thumb" style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
          <img src={thumb.url} alt="Thumbnail of the saved frame" style={{ width: 120, height: 'auto', borderRadius: 6, border: `1px solid ${C.border}` }} />
          <span style={hintStyle}>{thumb.w} × {thumb.h} {thumb.format.toUpperCase()}, {(thumb.bytes / 1024).toFixed(0)} KB, frame {thumb.frame + 1}. Same renderer as the video.</span>
        </div>
      )}
      {note && <p role="status" data-testid="export-still-note" style={{ ...hintStyle, margin: '6px 0 0', color: C.danger }}>{note}</p>}
    </div>
  )
}
