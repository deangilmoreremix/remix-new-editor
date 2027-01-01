/**
 * Live preview audio for one mix channel (music, voiceover, the video's own sound) whose gain follows the mix plan.
 *
 * Why it exists: `@remotion/media`'s <Audio volume={fn}> writes `gain.value` once per rendered React frame, so a main-thread stall turns a
 * ducking/fade ramp into ONE step (the sound keeps playing on the audio thread at the stale gain, then jumps). Here the file is decoded once,
 * played by an AudioBufferSourceNode on the Player's own shared AudioContext (same clock anchor, same master gain and mute as every other
 * Remotion audio), and its gain is a per-frame hold envelope (`setValueAtTime` steps) sampled per frame from the SAME pure gain functions the export uses.
 * The audio thread plays the ramp; a stalled main thread cannot collapse it.
 *
 * Only the live Player uses this. While rendering/exporting, with no audio context, with `window.__PZ_LEGACY_LIVE_AUDIO__`, with a file that
 * will not decode or is too large, `fallback` (the plain Remotion <Audio>) is rendered instead, so nothing regresses.
 */
import React from 'react'
import * as RemotionNs from 'remotion'
import { contextTimeFor, holdSteps, planEnvelope, planSource, timelineSecondsAt } from './audioEnvelope'

type SharedCtx = {
  audioContext: AudioContext | null
  gainNode: GainNode | null
  audioSyncAnchor: { value: number }
  audioSyncAnchorEmitter: { subscribe: (l: (e: string) => void) => { remove: () => void } }
}
type InternalsLike = {
  SharedAudioContext?: React.Context<SharedCtx | null>
  usePlaying?: () => boolean
  usePlaybackRate?: () => { playbackRate?: number } | number
  useBuffering?: () => boolean
  useMediaVolumeState?: () => readonly [number, (v: number) => void]
}
const internals = (): InternalsLike => { try { return (RemotionNs as unknown as { Internals?: InternalsLike }).Internals ?? {} } catch { return {} } }

/** Strict test mocks of `remotion` throw on a missing export, so read it defensively. */
function useIsRenderingSafe(): boolean {
  let hook: (() => { isRendering?: boolean }) | undefined
  try { hook = (RemotionNs as unknown as { useRemotionEnvironment?: () => { isRendering?: boolean } }).useRemotionEnvironment } catch { hook = undefined }
  return hook ? Boolean(hook().isRendering) : false
}

const DEFAULT_MAX_BYTES = 80 * 1024 * 1024
/** Files above this are not decoded into memory; they stream through a media element instead (same audio-thread gain envelope). */
function maxDecodeBytes(): number {
  const o = typeof globalThis !== 'undefined' ? (globalThis as { __PZ_AUDIO_MAX_BYTES__?: number }).__PZ_AUDIO_MAX_BYTES__ : undefined
  return typeof o === 'number' && o >= 0 ? o : DEFAULT_MAX_BYTES
}
const decoded = new Map<string, { ctx: BaseAudioContext; promise: Promise<AudioBuffer> }>()
function decode(ctx: AudioContext, src: string): Promise<AudioBuffer> {
  const hit = decoded.get(src)
  if (hit && hit.ctx === ctx) return hit.promise
  const promise = (async () => {
    const res = await fetch(src)
    if (!res.ok) throw new Error(`audio fetch ${res.status}`)
    const max = maxDecodeBytes()
    const len = Number(res.headers.get('content-length') ?? 0)
    if (len > max) { void res.body?.cancel().catch(() => undefined); throw new Error('audio too large to decode') }
    // No (or a wrong) content-length: count while reading and stop as soon as the limit is crossed, so a huge file is never held in memory.
    const reader = res.body?.getReader()
    if (!reader) return ctx.decodeAudioData(await res.arrayBuffer())
    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > max) { void reader.cancel().catch(() => undefined); throw new Error('audio too large to decode') }
      chunks.push(value)
    }
    const all = new Uint8Array(total)
    let at = 0
    for (const c of chunks) { all.set(c, at); at += c.byteLength }
    return ctx.decodeAudioData(all.buffer)
  })()
  decoded.set(src, { ctx, promise })
  promise.catch(() => { if (decoded.get(src)?.promise === promise) decoded.delete(src) })
  return promise
}

// Sources the engine could not use (fetch/decode failed, too large): everything that mutes its own element for the engine must see this.
const failedSrcs = new Set<string>()
const failListeners = new Set<() => void>()
function markFailed(src: string) { if (!failedSrcs.has(src)) { failedSrcs.add(src); failListeners.forEach((l) => l()) } }

function useEngineAvailable(): boolean {
  const I = internals()
  const shared = I.SharedAudioContext ? React.useContext(I.SharedAudioContext) : null
  const rendering = useIsRenderingSafe()
  const legacy = typeof globalThis !== 'undefined' && (globalThis as { __PZ_LEGACY_LIVE_AUDIO__?: boolean }).__PZ_LEGACY_LIVE_AUDIO__ === true
  return !rendering && !legacy && Boolean(shared?.audioContext && shared.gainNode)
}

/** True when `src` is played by the envelope engine, so an element that also carries this sound must stay silent (never while exporting). */
export function useEnvelopeEngineFor(src: string | null | undefined): boolean {
  const available = useEngineAvailable()
  const failed = React.useSyncExternalStore((l) => { failListeners.add(l); return () => { failListeners.delete(l) } }, () => (src ? failedSrcs.has(src) : false), () => false)
  return available && Boolean(src) && !failed
}

export interface LiveEnvelopeAudioProps {
  src: string
  fps: number
  /** Composition frame where the channel starts sounding. */
  startFrame: number
  /** Composition frame where it stops (exclusive). */
  endFrame: number
  /** Frames of the FILE to skip. */
  trimFrames?: number
  loop?: boolean
  /** Media playback rate (cut segments). */
  mediaRate?: number
  /** The plan's gain at a composition frame (the same function the export uses). */
  gainAt: (frame: number) => number
  /** Changes whenever the plan changes, so the envelope is re-sampled. */
  planKey: string
  /** Plain Remotion audio, used when the envelope engine cannot be (rendering, no context, decode failure). */
  fallback: React.ReactNode
}

/** A media element routed into the shared audio graph: used for files that are too large to decode (or that decodeAudioData rejects). */
interface MediaPath { el: HTMLAudioElement; env: GainNode; duration: number }

export const LiveEnvelopeAudio: React.FC<LiveEnvelopeAudioProps> = (p) => {
  const I = internals()
  const shared = I.SharedAudioContext ? React.useContext(I.SharedAudioContext) : null
  const playing = I.usePlaying ? I.usePlaying() : false
  const bufferingNow = I.useBuffering ? I.useBuffering() : false
  // A buffering flicker shorter than this (a picture frame arriving late after a main-thread stall) must not cut the sound: that is an audible dropout.
  const [buffering, setBuffering] = React.useState(false)
  React.useEffect(() => {
    if (!bufferingNow) { setBuffering(false); return }
    const id = window.setTimeout(() => setBuffering(true), 150)
    return () => window.clearTimeout(id)
  }, [bufferingNow])
  const rawRate = I.usePlaybackRate ? I.usePlaybackRate() : 1
  const rate = typeof rawRate === 'number' ? rawRate : rawRate?.playbackRate ?? 1
  const rendering = useIsRenderingSafe()
  const ctx = shared?.audioContext ?? null
  const legacy = typeof globalThis !== 'undefined' && (globalThis as { __PZ_LEGACY_LIVE_AUDIO__?: boolean }).__PZ_LEGACY_LIVE_AUDIO__ === true
  const engine = !rendering && !legacy && Boolean(ctx && shared?.gainNode)
  const [buffer, setBuffer] = React.useState<AudioBuffer | null>(null)
  // Too large / not decodable: stream through a media element instead (still an audio-thread gain envelope).
  const [streamed, setStreamed] = React.useState(false)
  const [media, setMedia] = React.useState<MediaPath | null>(null)
  const [failed, setFailed] = React.useState(false)
  // The Player's own volume slider (`mediaVolume`): Remotion's <Audio> multiplies it into its volume, so the envelope must too.
  const mediaVolume = I.useMediaVolumeState ? I.useMediaVolumeState()[0] : 1
  const volumeRef = React.useRef(mediaVolume)
  volumeRef.current = Number.isFinite(mediaVolume) ? Math.max(0, mediaVolume) : 1
  const gainAtRef = React.useRef((f: number) => p.gainAt(f) * volumeRef.current)
  gainAtRef.current = (f: number) => p.gainAt(f) * volumeRef.current
  const handleRef = React.useRef<{ reschedule: () => void; resync: () => boolean } | null>(null)
  const [tick, setTick] = React.useState(0)
  const retireRef = React.useRef<{ fn: () => void; timer: number } | null>(null)
  const flushRetire = () => { const r = retireRef.current; if (r) { retireRef.current = null; window.clearTimeout(r.timer); r.fn() } }
  React.useEffect(() => () => flushRetire(), []) // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!engine || !ctx) return
    let live = true
    setFailed(false); setStreamed(false); setBuffer(null)
    decode(ctx, p.src).then((b) => { if (live) setBuffer(b) }, () => { if (live) setStreamed(true) })
    return () => { live = false }
  }, [engine, ctx, p.src])

  // Streaming path: one media element per source, created once and kept across seeks (a MediaElementAudioSourceNode can only be made once per element).
  React.useEffect(() => {
    if (!engine || !ctx || !shared?.gainNode || !streamed) { setMedia(null); return }
    let live = true
    const el = document.createElement('audio')
    el.crossOrigin = 'anonymous' // without CORS the browser would route the sound as silence: a load error is the honest signal, handled below
    el.preload = 'auto'
    el.muted = false
    el.src = p.src
    const env = ctx.createGain()
    env.gain.value = 0
    const node = ctx.createMediaElementSource(el)
    node.connect(env)
    env.connect(shared.gainNode)
    const onMeta = () => { if (live && Number.isFinite(el.duration) && el.duration > 0) setMedia({ el, env, duration: el.duration }) }
    const onError = () => { markFailed(p.src); if (live) setFailed(true) }
    el.addEventListener('loadedmetadata', onMeta)
    el.addEventListener('error', onError)
    if (el.readyState >= 1) onMeta()
    return () => {
      live = false
      el.removeEventListener('loadedmetadata', onMeta)
      el.removeEventListener('error', onError)
      try { el.pause(); el.removeAttribute('src'); el.load(); node.disconnect(); env.disconnect() } catch { /* gone */ }
      setMedia(null)
    }
  }, [engine, ctx, shared, streamed, p.src])

  // A re-anchor (seek, drift, resume) means the sound must be re-planned against the new clock. When the running sound is still where the new
  // clock wants it (a main-thread stall re-anchors without moving anything), keep it running and only re-sample the envelope: restarting the
  // source would cut it for a moment. A real jump (seek) or a context state change restarts it.
  React.useEffect(() => {
    if (!engine || !shared) return
    const sub = shared.audioSyncAnchorEmitter.subscribe(() => { if (!handleRef.current?.resync()) setTick((t) => t + 1) })
    const onState = () => setTick((t) => t + 1)
    ctx?.addEventListener('statechange', onState)
    return () => { sub.remove(); ctx?.removeEventListener('statechange', onState) }
  }, [engine, shared, ctx])

  React.useEffect(() => {
    handleRef.current = null
    if (!engine || !ctx || !shared?.gainNode || !playing || buffering || ctx.state !== 'running') return
    if (!(buffer || media)) return
    const fps = p.fps, trimSec = (p.trimFrames ?? 0) / fps, startSec = p.startFrame / fps
    const mediaRate = p.mediaRate ?? 1
    let anchor = shared.audioSyncAnchor.value
    const now = ctx.currentTime
    const nowSec = timelineSecondsAt(now, anchor, rate)
    const fileSec = buffer ? buffer.duration : media!.duration
    if (nowSec >= p.endFrame / fps) return
    const sp = planSource({ nowSec, startSec, trimSec, fileSec, loop: p.loop === true, mediaRate })
    if (!sp) return
    const endTime = Math.max(now + 0.01, contextTimeFor(p.endFrame / fps, anchor, rate))
    const when = sp.delay > 0 ? contextTimeFor(startSec, anchor, rate) : now
    const env = media ? media.env : ctx.createGain()
    if (!media) { env.gain.value = 0; env.connect(shared.gainNode) }
    let node: AudioBufferSourceNode | null = null
    const timers: number[] = []
    const el = media?.el ?? null
    let endedHandler: (() => void) | null = null
    if (buffer && !media) {
      node = ctx.createBufferSource()
      node.buffer = buffer
      node.playbackRate.value = rate * mediaRate
      if (p.loop) { node.loop = true; node.loopStart = trimSec; node.loopEnd = buffer.duration }
      node.connect(env)
      node.start(Math.max(now, when), sp.offset)
      node.stop(endTime)
    } else if (el) {
      const playable = fileSec - trimSec
      el.playbackRate = Math.min(16, Math.max(0.0625, rate * mediaRate))
      el.loop = p.loop === true && trimSec === 0
      el.currentTime = sp.offset
      const begin = () => { void el.play().catch(() => undefined) }
      if (sp.delay > 0) timers.push(window.setTimeout(begin, (when - now) * 1000)); else begin()
      timers.push(window.setTimeout(() => { try { el.pause() } catch { /* gone */ } }, Math.max(0, (endTime - now) * 1000)))
      // A loop that skips the start of the file cannot use the element's own loop: jump back to the trim point instead.
      const onEnded = () => { if (p.loop && trimSec > 0) { el.currentTime = trimSec; begin() } }
      el.addEventListener('ended', onEnded)
      endedHandler = onEnded
      // The element's clock is not the audio clock: pull it back when it has drifted more than 150 ms.
      const drift = window.setInterval(() => {
        const sec = timelineSecondsAt(ctx.currentTime, anchor, rate)
        if (sec < startSec || el.paused || el.seeking) return
        const into = (sec - startSec) * mediaRate
        const want = trimSec + (p.loop ? into % playable : Math.min(into, playable))
        if (Math.abs(el.currentTime - want) > 0.15 && !(p.loop && Math.abs(el.currentTime - want) > playable - 0.15)) el.currentTime = want
      }, 1000)
      timers.push(drift)
    }
    const startedAt = Math.max(now, when)
    const resync = (): boolean => {
      if (!buffer || media) return false // a media element has its own drift correction
      const t = ctx.currentTime
      const next = shared.audioSyncAnchor.value
      const sec = timelineSecondsAt(t, next, rate)
      const want = planSource({ nowSec: sec, startSec, trimSec, fileSec, loop: p.loop === true, mediaRate })
      if (!want || want.delay > 0 || t < startedAt || sec >= p.endFrame / fps) return false
      const playable = fileSec - trimSec
      let have = sp.offset + (t - startedAt) * rate * mediaRate
      if (p.loop === true) have = trimSec + ((have - trimSec) % playable)
      let diff = Math.abs(have - want.offset)
      if (p.loop === true) diff = Math.min(diff, playable - diff)
      if (diff > 0.04) return false
      anchor = next
      reschedule()
      return true
    }
    const reschedule = () => {
      const t = ctx.currentTime
      const sec = timelineSecondsAt(t, anchor, rate)
      env.gain.cancelScheduledValues(0)
      const initial = sec >= startSec ? gainAtRef.current(Math.floor(sec * fps)) : 0
      env.gain.setValueAtTime(Number.isFinite(initial) ? Math.max(0, initial) : 0, t)
      const plan = planEnvelope({ gainAt: gainAtRef.current, fps, startFrame: p.startFrame, endFrame: p.endFrame, nowSec: sec, anchor, rate })
      // One gain per frame, held for the frame, scheduled up front on the audio thread (parity with the export; see holdSteps).
      if (plan && plan.curve.length >= 2) for (const step of holdSteps(plan, fps, anchor, rate)) env.gain.setValueAtTime(step.value, Math.max(step.time, t))
      // A media element is paused at the window's end by a timer; make sure nothing can leak through before then.
      if (el) env.gain.setValueAtTime(0, Math.max(endTime, plan ? plan.startTime + plan.duration + 1 / fps : endTime) + 0.001)
    }
    reschedule()
    handleRef.current = { reschedule, resync }
    flushRetire() // the new sound is running: now the old one may go (it kept playing meanwhile, so a restart leaves no gap)
    return () => {
      handleRef.current = null
      timers.forEach((id) => { window.clearTimeout(id); window.clearInterval(id) })
      const retire = () => {
        const t = ctx.currentTime
        try {
          env.gain.cancelScheduledValues(0)
          env.gain.setTargetAtTime(0, t, 0.004)
          if (node) node.stop(t + 0.03)
          if (el) {
            if (endedHandler) el.removeEventListener('ended', endedHandler)
            window.setTimeout(() => { try { el.pause() } catch { /* gone */ } }, 30)
          }
        } catch { /* already stopped */ }
        if (!media) window.setTimeout(() => { try { node?.disconnect(); env.disconnect() } catch { /* gone */ } }, 80)
      }
      // React runs every cleanup before every effect, and the main thread may be busy in between (a heavy commit after a stall): stopping the
      // old sound here would leave a hole until the new one starts. A buffer source stays up until the replacement is running, or 50 ms.
      if (media) { retire(); return }
      flushRetire()
      const timer = window.setTimeout(() => { if (retireRef.current?.timer === timer) { retireRef.current = null; retire() } }, 50)
      retireRef.current = { fn: retire, timer }
    }
  }, [engine, ctx, shared, buffer, media, playing, buffering, rate, tick, p.fps, p.startFrame, p.endFrame, p.trimFrames, p.loop, p.mediaRate])

  // The plan changed while playing (a slider, a new duck window): re-sample the envelope, keep the sound running.
  React.useEffect(() => { handleRef.current?.reschedule() }, [p.planKey, mediaVolume])

  if (!engine || failed) return <>{p.fallback}</>
  return null
}
