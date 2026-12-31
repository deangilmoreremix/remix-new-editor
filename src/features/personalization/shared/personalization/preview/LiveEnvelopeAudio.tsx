/**
 * Live preview audio for one mix channel (music, voiceover, the video's own sound) whose gain follows the mix plan.
 *
 * Why it exists: `@remotion/media`'s <Audio volume={fn}> writes `gain.value` once per rendered React frame, so a main-thread stall turns a
 * ducking/fade ramp into ONE step (the sound keeps playing on the audio thread at the stale gain, then jumps). Here the file is decoded once,
 * played by an AudioBufferSourceNode on the Player's own shared AudioContext (same clock anchor, same master gain and mute as every other
 * Remotion audio), and its gain is one `setValueCurveAtTime` envelope sampled per frame from the SAME pure gain functions the export uses.
 * The audio thread plays the ramp; a stalled main thread cannot collapse it.
 *
 * Only the live Player uses this. While rendering/exporting, with no audio context, with `window.__PZ_LEGACY_LIVE_AUDIO__`, with a file that
 * will not decode or is too large, `fallback` (the plain Remotion <Audio>) is rendered instead, so nothing regresses.
 */
import React from 'react'
import * as RemotionNs from 'remotion'
import { contextTimeFor, planEnvelope, planSource, timelineSecondsAt } from './audioEnvelope'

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
}
const internals = (): InternalsLike => { try { return (RemotionNs as unknown as { Internals?: InternalsLike }).Internals ?? {} } catch { return {} } }

/** Strict test mocks of `remotion` throw on a missing export, so read it defensively. */
function useIsRenderingSafe(): boolean {
  let hook: (() => { isRendering?: boolean }) | undefined
  try { hook = (RemotionNs as unknown as { useRemotionEnvironment?: () => { isRendering?: boolean } }).useRemotionEnvironment } catch { hook = undefined }
  return hook ? Boolean(hook().isRendering) : false
}

const MAX_BYTES = 80 * 1024 * 1024
const decoded = new Map<string, { ctx: BaseAudioContext; promise: Promise<AudioBuffer> }>()
function decode(ctx: AudioContext, src: string): Promise<AudioBuffer> {
  const hit = decoded.get(src)
  if (hit && hit.ctx === ctx) return hit.promise
  const promise = (async () => {
    const res = await fetch(src)
    if (!res.ok) throw new Error(`audio fetch ${res.status}`)
    const len = Number(res.headers.get('content-length') ?? 0)
    if (len > MAX_BYTES) throw new Error('audio too large for the envelope engine')
    return ctx.decodeAudioData(await res.arrayBuffer())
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

export const LiveEnvelopeAudio: React.FC<LiveEnvelopeAudioProps> = (p) => {
  const I = internals()
  const shared = I.SharedAudioContext ? React.useContext(I.SharedAudioContext) : null
  const playing = I.usePlaying ? I.usePlaying() : false
  const buffering = I.useBuffering ? I.useBuffering() : false
  const rawRate = I.usePlaybackRate ? I.usePlaybackRate() : 1
  const rate = typeof rawRate === 'number' ? rawRate : rawRate?.playbackRate ?? 1
  const rendering = useIsRenderingSafe()
  const ctx = shared?.audioContext ?? null
  const legacy = typeof globalThis !== 'undefined' && (globalThis as { __PZ_LEGACY_LIVE_AUDIO__?: boolean }).__PZ_LEGACY_LIVE_AUDIO__ === true
  const engine = !rendering && !legacy && Boolean(ctx && shared?.gainNode)
  const [buffer, setBuffer] = React.useState<AudioBuffer | null>(null)
  const [failed, setFailed] = React.useState(false)
  const gainAtRef = React.useRef(p.gainAt)
  gainAtRef.current = p.gainAt
  const handleRef = React.useRef<{ reschedule: () => void } | null>(null)
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    if (!engine || !ctx) return
    let live = true
    setFailed(false)
    decode(ctx, p.src).then((b) => { if (live) setBuffer(b) }, () => { markFailed(p.src); if (live) setFailed(true) })
    return () => { live = false }
  }, [engine, ctx, p.src])

  // A re-anchor (seek, drift, resume) means the sound must be re-planned against the new clock.
  React.useEffect(() => {
    if (!engine || !shared) return
    const sub = shared.audioSyncAnchorEmitter.subscribe(() => setTick((t) => t + 1))
    const onState = () => setTick((t) => t + 1)
    ctx?.addEventListener('statechange', onState)
    return () => { sub.remove(); ctx?.removeEventListener('statechange', onState) }
  }, [engine, shared, ctx])

  React.useEffect(() => {
    handleRef.current = null
    if (!engine || !ctx || !shared?.gainNode || !buffer || !playing || buffering || ctx.state !== 'running') return
    const fps = p.fps, trimSec = (p.trimFrames ?? 0) / fps, startSec = p.startFrame / fps
    const mediaRate = p.mediaRate ?? 1
    const anchor = shared.audioSyncAnchor.value
    const now = ctx.currentTime
    const nowSec = timelineSecondsAt(now, anchor, rate)
    if (nowSec >= p.endFrame / fps) return
    const sp = planSource({ nowSec, startSec, trimSec, fileSec: buffer.duration, loop: p.loop === true, mediaRate })
    if (!sp) return
    const env = ctx.createGain()
    env.gain.value = 0
    env.connect(shared.gainNode)
    const node = ctx.createBufferSource()
    node.buffer = buffer
    node.playbackRate.value = rate * mediaRate
    if (p.loop) { node.loop = true; node.loopStart = trimSec; node.loopEnd = buffer.duration }
    node.connect(env)
    const when = sp.delay > 0 ? contextTimeFor(startSec, anchor, rate) : now
    node.start(Math.max(now, when), sp.offset)
    node.stop(Math.max(now + 0.01, contextTimeFor(p.endFrame / fps, anchor, rate)))
    const reschedule = () => {
      const t = ctx.currentTime
      const sec = timelineSecondsAt(t, anchor, rate)
      env.gain.cancelScheduledValues(0)
      const initial = sec >= startSec ? gainAtRef.current(Math.floor(sec * fps)) : 0
      env.gain.setValueAtTime(Number.isFinite(initial) ? Math.max(0, initial) : 0, t)
      const plan = planEnvelope({ gainAt: gainAtRef.current, fps, startFrame: p.startFrame, endFrame: p.endFrame, nowSec: sec, anchor, rate })
      if (plan && plan.curve.length >= 2 && plan.duration > 0) env.gain.setValueCurveAtTime(plan.curve, Math.max(plan.startTime, t), plan.duration)
    }
    reschedule()
    handleRef.current = { reschedule }
    return () => {
      handleRef.current = null
      const t = ctx.currentTime
      try {
        env.gain.cancelScheduledValues(0)
        env.gain.setTargetAtTime(0, t, 0.004)
        node.stop(t + 0.03)
      } catch { /* already stopped */ }
      window.setTimeout(() => { try { node.disconnect(); env.disconnect() } catch { /* gone */ } }, 80)
    }
  }, [engine, ctx, shared, buffer, playing, buffering, rate, tick, p.fps, p.startFrame, p.endFrame, p.trimFrames, p.loop, p.mediaRate])

  // The plan changed while playing (a slider, a new duck window): re-sample the envelope, keep the sound running.
  React.useEffect(() => { handleRef.current?.reschedule() }, [p.planKey])

  if (!engine || failed) return <>{p.fallback}</>
  return null
}
