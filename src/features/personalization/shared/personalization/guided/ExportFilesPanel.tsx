'use client'

import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { C, hintStyle, labelStyle, secondaryButtonStyle, softPanelStyle } from './tokens'
import { EXPORT_RESOLUTIONS, getExportResolution, scaleForResolution, setExportResolution, type ExportResolution } from '../exportResolution'
import { getCompositionDimensions } from '../preview/presets'
import { browserVideoProbe } from '../../../../../lib/export/exportCapabilities'
import { cuesForSpeech, cuesToJson, cuesToSrt, cuesToVtt, downloadText, timingMetadata, type Cue, type PlacedItem } from '../../../../../lib/export/sidecars'
import { renderNarrationWav, type NarrationSettings } from '../localAI/audio/narrationWav'
import type { AudioTrack } from '../preview/audioMix'

/**
 * REN-019..021, REN-031..033 in the Personalization Modal: the picture size of the finished video, the narration as a WAV, caption files and
 * the timing metadata. Everything is written from the same settings (audio tracks, caption cues, layers) the preview plays and the render reads.
 */
export function ExportFilesPanel(): React.JSX.Element {
  const { previewSettings: s } = useDemoPersonalize()
  const [res, setRes] = useState<ExportResolution>(getExportResolution())
  const [support, setSupport] = useState<Record<ExportResolution, { ok: boolean; note?: string }> | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const dims = getCompositionDimensions(s.aspectRatio)
  const fps = s.fps || 30

  // The frame size is asked of the browser's encoder: H.264 first, WebM (VP9) as the fallback, otherwise the size is switched off with the reason.
  useEffect(() => {
    let live = true
    void (async () => {
      const out = {} as Record<ExportResolution, { ok: boolean; note?: string }>
      for (const r of EXPORT_RESOLUTIONS) {
        const k = scaleForResolution(r.id, Math.min(dims.width, dims.height))
        const w = Math.round((dims.width * k) / 2) * 2, h = Math.round((dims.height * k) / 2) * 2
        const avc = await browserVideoProbe('avc', w, h, fps).catch(() => false)
        const vp9 = avc ? true : await browserVideoProbe('vp9', w, h, fps).catch(() => false)
        out[r.id] = avc ? { ok: true } : vp9 ? { ok: true, note: `${w}x${h}: no H.264 encoder here, WebM will be written.` } : { ok: false, note: `This browser's encoder does not accept ${w}x${h}.` }
      }
      if (live) setSupport(out)
    })()
    return () => { live = false }
  }, [dims.width, dims.height, fps])
  useEffect(() => { if (support && !support[res].ok) { setRes('1080p'); setExportResolution('1080p') } }, [support, res])

  const tracks = (s.audioTracks ?? []) as AudioTrack[]
  const cues: Cue[] = s.captions?.cues?.length
    ? s.captions.cues.map((c) => ({ id: c.id, start: c.start, end: c.end, text: c.text, words: c.words?.map((w) => ({ text: (w as { text?: string; word?: string }).text ?? (w as { word?: string }).word ?? '', start: (w as { start: number }).start, end: (w as { end: number }).end })) }))
    : tracks.filter((t) => t.speech).flatMap((t) => cuesForSpeech({ ...t.speech!, text: t.speech!.script }, t.start - t.trimStart, `speech-${t.id}`))
  const base = 'personalized'
  const placed = (): PlacedItem[] => [
    ...tracks.map((t) => ({ id: t.id, kind: t.kind, name: t.name, start: t.start, end: t.length !== undefined ? t.start + t.length : s.durationInFrames / fps, track: 'audio', gainDb: t.gainDb ?? 0, ...(t.speech ? { text: t.speech.script, language: t.speech.language, timingSource: t.speech.source, timingVerified: t.speech.verified, timingConfidence: t.speech.confidence, wordCount: t.speech.words.length } : {}) })),
    ...s.layers.filter((l) => l.visible).map((l) => ({ id: l.id, kind: l.kind, start: l.startFrame / fps, end: (l.endFrame ?? s.durationInFrames) / fps, track: 'layer', text: l.text })),
  ]
  const wav = async () => {
    setMsg('Preparing the narration…')
    const r = await renderNarrationWav({ ...(s as unknown as NarrationSettings), fps, durationInFrames: s.durationInFrames, audioTracks: tracks })
    if ('error' in r) { setMsg(r.error); return }
    const url = URL.createObjectURL(r.blob); const a = document.createElement('a'); a.href = url; a.download = `${base}-narration.wav`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000)
    setMsg(`Narration saved as WAV (${r.tracks} track${r.tracks === 1 ? '' : 's'}, ${(r.blob.size / 1024 / 1024).toFixed(1)} MB).`)
  }
  const btn = { ...secondaryButtonStyle, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 } as const
  return (
    <div data-testid="export-files-panel" style={{ ...softPanelStyle, padding: 12, marginTop: 12 }}>
      <div className="grid grid-cols-1 md:grid-cols-3" style={{ gap: 12 }}>
        <div>
          <label style={labelStyle} htmlFor="guided-resolution">Video size</label>
          <select id="guided-resolution" data-testid="modal-export-resolution" data-help="video size" value={res}
            onChange={(e) => { const r = e.target.value as ExportResolution; setRes(r); setExportResolution(r) }}
            style={{ ...softPanelStyle, width: '100%', color: C.text, fontSize: 12 }}>
            {EXPORT_RESOLUTIONS.map((r) => <option key={r.id} value={r.id} disabled={!!support && !support[r.id].ok}>{r.label}{support && !support[r.id].ok ? ' (not available in this browser)' : ''}</option>)}
          </select>
          {support && Object.entries(support).filter(([, v]) => v.note).map(([k, v]) => <p key={k} data-testid={`modal-resolution-note-${k}`} style={hintStyle}>{v.note}</p>)}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <button type="button" data-help="export narration wav" data-testid="modal-export-wav" style={btn} onClick={() => { void wav() }}><Download size={13} />Narration (.wav)</button>
        <button type="button" data-help="export captions srt" data-testid="modal-export-srt" disabled={!cues.length} style={btn} onClick={() => downloadText(`${base}.srt`, cuesToSrt(cues), 'application/x-subrip')}><Download size={13} />Captions (.srt)</button>
        <button type="button" data-help="export captions vtt" data-testid="modal-export-vtt" disabled={!cues.length} style={btn} onClick={() => downloadText(`${base}.vtt`, cuesToVtt(cues), 'text/vtt')}><Download size={13} />Captions (.vtt)</button>
        <button type="button" data-help="export captions json" data-testid="modal-export-captions-json" disabled={!cues.length} style={btn} onClick={() => downloadText(`${base}.captions.json`, cuesToJson(cues, { source: 'personalization-modal' }), 'application/json')}><Download size={13} />Captions (.json)</button>
        <button type="button" data-help="export timing metadata" data-testid="modal-export-timing" style={btn} onClick={() => downloadText(`${base}.timing.json`, timingMetadata({ generatedBy: 'personalization-modal', fps, durationSec: s.durationInFrames / fps, items: placed() }), 'application/json')}><Download size={13} />Timing (.json)</button>
      </div>
      {msg && <p data-testid="modal-export-files-note" style={hintStyle}>{msg}</p>}
    </div>
  )
}
