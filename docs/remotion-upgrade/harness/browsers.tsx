/**
 * Cross-browser probe (Firefox / WebKitGTK / Chromium). Re-uses the fx harness (Player preview, captureCompositionFrame still, real
 * exportPersonalizedVideo) and adds `__probe()`: raw API presence, WebCodecs config support, Remotion `canRenderMediaOnWeb`, the product's
 * own `probeWebExportSupport` / `webExportCompatibility`, and font loading. Driven by browsers/run-browser.mjs (WebDriver).
 */
import './fx-main'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { PersonalizationPlayer } from '../../../src/features/personalization/shared/personalization/preview/PersonalizationPlayer'
import { previewPlayerRef } from '../../../src/features/personalization/shared/personalization/preview/PreviewControls'
import { buildFx } from './fx-main'
import { PersonalizationComposition } from '../../../src/features/personalization/shared/personalization/preview/PersonalizationComposition'
import { totalDurationInFrames } from '../../../src/features/personalization/shared/personalization/preview/presets'
import { trackGainAt, duckGainAt } from '../../../src/features/personalization/shared/personalization/preview/audioMix'
import * as WR from '@remotion/web-renderer'
import { probeWebExportSupport } from '../../../src/features/personalization/shared/personalization/webExport'

const w = window as unknown as Record<string, unknown>
const g = globalThis as unknown as Record<string, any>
const tryP = async <T,>(f: () => Promise<T> | T): Promise<T | { error: string }> => { try { return await f() } catch (e) { return { error: String((e as Error)?.message ?? e).slice(0, 300) } } }

w.__probe = async () => {
  const api: Record<string, boolean> = {}
  for (const n of ['VideoEncoder', 'AudioEncoder', 'VideoDecoder', 'AudioDecoder', 'ImageDecoder', 'VideoFrame', 'AudioData', 'OffscreenCanvas', 'MediaRecorder', 'AudioContext', 'webkitAudioContext', 'CompressionStream', 'Worker', 'SharedArrayBuffer', 'FontFace', 'requestVideoFrameCallback']) {
    api[n] = n === 'requestVideoFrameCallback' ? 'requestVideoFrameCallback' in HTMLVideoElement.prototype : typeof g[n] !== 'undefined'
  }
  api['Intl.Segmenter'] = typeof (Intl as any).Segmenter === 'function'
  api['crossOriginIsolated'] = !!g.crossOriginIsolated
  const venc: Record<string, unknown> = {}
  if (g.VideoEncoder) for (const [k, codec] of Object.entries({ h264: 'avc1.42001f', h264High: 'avc1.640028', vp8: 'vp8', vp9: 'vp09.00.10.08', av1: 'av01.0.04M.08' })) {
    venc[k] = await tryP(async () => { const r = await g.VideoEncoder.isConfigSupported({ codec, width: 1280, height: 720, bitrate: 2_000_000, framerate: 30 }); return !!r.supported })
  }
  const aenc: Record<string, unknown> = {}
  if (g.AudioEncoder) for (const [k, codec] of Object.entries({ aac: 'mp4a.40.2', opus: 'opus' })) {
    aenc[k] = await tryP(async () => { const r = await g.AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }); return !!r.supported })
  }
  const vdec: Record<string, unknown> = {}
  if (g.VideoDecoder) for (const [k, codec] of Object.entries({ h264: 'avc1.42001f', vp9: 'vp09.00.10.08' })) {
    vdec[k] = await tryP(async () => !!(await g.VideoDecoder.isConfigSupported({ codec })).supported)
  }
  const mr: Record<string, boolean> = {}
  if (g.MediaRecorder) for (const t of ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm;codecs=av1']) mr[t] = g.MediaRecorder.isTypeSupported(t)
  const remotion: Record<string, unknown> = {}
  for (const [k, o] of Object.entries({ 'mp4-h264-aac': { container: 'mp4', videoCodec: 'h264', audioCodec: 'aac' }, 'mp4-h264-muted': { container: 'mp4', videoCodec: 'h264', muted: true }, 'webm-vp9-opus': { container: 'webm', videoCodec: 'vp9', audioCodec: 'opus' }, 'webm-vp8-opus': { container: 'webm', videoCodec: 'vp8', audioCodec: 'opus' } })) {
    remotion[k] = await tryP(async () => { const r: any = await (WR as any).canRenderMediaOnWeb({ width: 1280, height: 720, ...o }); return { canRender: r.canRender, issues: (r.issues ?? []).map((i: any) => `${i.severity}:${i.type}:${i.message}`.slice(0, 220)) } })
  }
  const encodable: Record<string, unknown> = {}
  for (const c of ['mp4', 'webm']) {
    encodable[`video-${c}`] = await tryP(() => (WR as any).getEncodableVideoCodecs(c))
    encodable[`audio-${c}`] = await tryP(() => (WR as any).getEncodableAudioCodecs(c))
  }
  const support = await tryP(() => probeWebExportSupport())
  // Fonts: does the product's brand font (Inter 800) resolve, and is the measured width the same as a fallback font's (= not loaded)?
  const fonts = await tryP(async () => {
    const f1 = await document.fonts.load('800 40px Inter'); await document.fonts.ready
    const cv = document.createElement('canvas').getContext('2d')!
    const m = (fam: string) => { cv.font = `800 40px ${fam}`; return Math.round(cv.measureText('Same-day AC repair').width * 100) / 100 }
    return { loadedInter: f1.length, status: document.fonts.status, inter: m('Inter'), dejavu: m("'DejaVu Sans'"), monospace: m('monospace'), sansSerif: m('sans-serif') }
  })
  return { ua: navigator.userAgent, api, videoEncoder: venc, audioEncoder: aenc, videoDecoder: vdec, mediaRecorder: mr, remotionCanRender: remotion, encodable, probeWebExportSupport: support, fonts }
}
w.__probeReady = true

// ── Live audio run: the production Player WITH controls (a real click starts it) and the product's own gain math for the same settings ──
let liveRoot: ReturnType<typeof createRoot> | null = null
w.__mountLive = (spec: unknown) => new Promise<void>((resolve) => {
  const props = buildFx(spec as never)
  const st = props.settings
  const host = document.getElementById('root')!
  liveRoot?.unmount(); host.innerHTML = ''
  const el = document.createElement('div'); el.id = 'stage'; host.appendChild(el)
  liveRoot = createRoot(el)
  const ref = React.createRef<import('@remotion/player').PlayerRef>()
  w.__playerRef = ref
  w.__pev = [] as unknown[]
  setTimeout(() => { const r = (w.__playerRef as React.RefObject<import('@remotion/player').PlayerRef>).current; if (r) for (const n of ['waiting', 'resume', 'play', 'pause', 'seeked'] as const) r.addEventListener(n as never, (() => (w.__pev as unknown[]).push([n, Math.round(performance.now()), r.getCurrentFrame()])) as never) }, 100)
  if (new URLSearchParams(location.search).has('product')) {
    w.__playerRef = previewPlayerRef
    liveRoot.render(<div style={{ width: 640, height: 360 }}><PersonalizationPlayer inputProps={props as never} muted={false} loop={false} /></div>)
  } else liveRoot.render(<Player ref={ref} component={PersonalizationComposition as never} inputProps={props as never} compositionWidth={st.width} compositionHeight={st.height} fps={st.fps} durationInFrames={totalDurationInFrames(st)} controls style={{ width: 640, aspectRatio: `${st.width}/${st.height}` }} acknowledgeRemotionLicense />)
  setTimeout(resolve, 2500)
})
w.__playerState = () => { const r = (w.__playerRef as React.RefObject<import('@remotion/player').PlayerRef>)?.current; return r ? { playing: r.isPlaying(), frame: r.getCurrentFrame() } : null }
/** Gain per frame for every track, from the same functions the Player's <Audio volume> and the export call. */
w.__gains = (spec: unknown) => {
  const st = buildFx(spec as never).settings as any
  const dur = totalDurationInFrames(st)
  const mix = { audioTracks: st.audioTracks, audioDuck: st.audioDuck, audioSolo: st.audioSolo }
  const out: Record<string, number[]> = {}
  for (const t of st.audioTracks as any[]) {
    out[t.id] = Array.from({ length: dur }, (_, f) => trackGainAt(t, f, st.fps, st.durationInFrames, st.audioSolo, mix))
    out[t.id + ':duck'] = Array.from({ length: dur }, (_, f) => duckGainAt(mix as never, t, f, st.fps, st.durationInFrames))
  }
  return { fps: st.fps, frames: dur, gains: out }
}
