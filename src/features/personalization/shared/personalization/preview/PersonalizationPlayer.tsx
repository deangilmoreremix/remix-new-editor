'use client'

import { useMixLimiter } from './useMixLimiter'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Player, Thumbnail } from '@remotion/player'
import type { PlayerRef } from '@remotion/player'
import { Sequence } from 'remotion'
import { AlertTriangle, ChevronLeft, ChevronRight, Pause, Play, Repeat, RotateCcw, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react'
import {
  clampFrame, frameLabel, isEditableTarget, loadPrefs, savePrefs, stepFrame, validateFrameRange,
} from '../../../../../lib/playback/playbackCore.js'
import { attachMediaSession } from '../../../../../lib/playback/mediaSession.js'
import { PersonalizationComposition } from './PersonalizationComposition'
import { LibraryAnimationsLayer } from './LibraryAnimationsLayer'
import { hasLibraryAnimations, planLibraryTimeline, toVideoFrame } from './libraryAnimations'
import { totalDurationInFrames } from './presets'
import { previewPlayerRef, setPreviewFrameOffset } from './PreviewControls'
import {
  isFailureForVideo,
  previewMediaLabel,
  subscribePreviewMediaFailure,
} from './previewMediaEvents'
import type { PreviewMediaFailure } from './previewMediaEvents'
import type { PreviewInputProps } from './types'
import { ViewerAdjustPanel, pictureOverrideCss } from './ViewerAdjustPanel'
import type { ViewerCaptionOverride, ViewerCover, ViewerOverride } from './viewerOverride'
import { CORNERS, clampMiniWidth, clampPosition, cornerPosition, nearestCorner } from '../../../../../lib/playback/miniPlayer.js'
import { buildTransform, clampPan, isViewDefault, normalizePicture, normalizeView, pinchZoom, VIEW_DEFAULTS } from '../../../../../lib/playback/viewAdjust.js'
import type { ViewState } from './ViewerAdjustPanel'
import { useViewerMirror } from './viewerMirror'
import { captureCompositionFrame } from './webStill'
import { setIncludedViewerOverride } from './viewerAdjustStore'
import { GifError, blobToRgba, encodeFrames, gifFileName, planGifFrames } from '../../../../../lib/playback/gifPreview.js'

import { clampPlaybackRate } from './playbackRate'

export interface PersonalizationPlayerProps {
  inputProps: PreviewInputProps
  /** CSS width of the player element. Defaults to '100%'. */
  width?: number | string
  /** CSS height of the player element. Defaults to '100%'. */
  height?: number | string
  autoPlay?: boolean
  loop?: boolean
  className?: string
  ariaLabel?: string
  /** When true, render only the Player (used for side-by-side followers). */
  hideTransport?: boolean
  /** When provided, drive this ref instead of the shared previewPlayerRef. */
  playerRefOverride?: React.RefObject<PlayerRef | null>
  onFrameChange?: (frame: number) => void
  onPlayingChange?: (playing: boolean) => void
  /** Preview speed (0.25x to 2x). Preview only: the export is unaffected. Default 1. */
  playbackRate?: number
  /** Controlled mute state; uncontrolled internal state when undefined. */
  muted?: boolean
  onMutedChange?: (muted: boolean) => void
  /** A follower (hideTransport) inside a ViewerMirrorProvider shows the full player's viewing-only picture filter and zoom. */
  mirrorViewer?: boolean
}

function formatTimecode(frame: number, fps: number): string {
  const safeFps = fps > 0 ? fps : 30
  const safeFrame = Number.isFinite(frame) ? Math.max(0, Math.floor(frame)) : 0
  const totalSeconds = safeFrame / safeFps
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds - minutes * 60
  return `${minutes}:${seconds.toFixed(1).padStart(4, '0')}`
}

/**
 * Personalization preview player: a free, browser-based Remotion Player that
 * renders the customer's selected video with their branding overlays.
 */
export function PersonalizationPlayer(
  props: PersonalizationPlayerProps,
): React.JSX.Element {
  const {
    inputProps,
    width = '100%',
    height = '100%',
    autoPlay = false,
    loop = true,
    className,
    ariaLabel = 'Personalized video preview',
    hideTransport = false,
    playerRefOverride,
    onFrameChange,
    onPlayingChange,
    playbackRate,
    muted,
    onMutedChange,
    mirrorViewer = false,
  } = props

  const settings = inputProps.settings
  // Opening scene + the video itself + closing scene.
  const baseFrames = Math.max(1, totalDurationInFrames(settings))
  // Library intros come before all of that and library outros after it: the same order the export uses.
  const libraryPlan = useMemo(() => planLibraryTimeline(settings.libraryAnimations ?? [], baseFrames), [settings.libraryAnimations, baseFrames])
  const { introFrames } = libraryPlan
  const durationInFrames = libraryPlan.totalFrames
  // External seeks (smart tools, quality checks) speak in frames of the personalized video: tell them where it starts. Only the
  // main player publishes this, not the follower or the mini copies.
  useEffect(() => {
    if (hideTransport) return undefined
    setPreviewFrameOffset(introFrames)
    return () => setPreviewFrameOffset(0)
  }, [introFrames, hideTransport])
  const compositionWidth = settings.width
  const compositionHeight = settings.height
  const fps = settings.fps
  const videoUrl = inputProps.videoUrl

  const ref = playerRefOverride ?? previewPlayerRef
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [internalMuted, setInternalMuted] = useState(muted ?? true)
  const [mediaFailure, setMediaFailure] = useState<PreviewMediaFailure | null>(null)
  const didMountRef = useRef(false)
  // Simple view is the default; the choice is remembered per browser.
  const [advanced, setAdvanced] = useState(() => loadPrefs(null).view === 'advanced')
  const [section, setSection] = useState<{ start: number | null; end: number | null; on: boolean }>({ start: null, end: null, on: false })
  const sectionRange = validateFrameRange(section.start ?? NaN, section.end ?? NaN, durationInFrames)
  const sectionOn = section.on && sectionRange.ok
  // Hover on the seek bar: the time under the pointer, and (after the pointer settles) that frame of the composition.
  const [hover, setHover] = useState<{ pct: number; frame: number } | null>(null)
  const [thumbFrame, setThumbFrame] = useState<number | null>(null)
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Viewing-only adjustments: local to this player, never saved and never exported (see viewerOverride.ts).
  // Remembered only when the person switched "Remember my choices" on (per browser; off by default).
  const savedViewer = useRef(loadPrefs(null).viewer as { remember?: boolean; picture?: Record<string, number>; captions?: ViewerCaptionOverride; cover?: ViewerCover } | undefined)
  const [remember, setRemember] = useState<boolean>(() => !hideTransport && savedViewer.current?.remember === true)
  const [includeInDownload, setIncludeInDownload] = useState(false)
  const [picture, setPicture] = useState<Record<string, number>>(() => normalizePicture(!hideTransport && savedViewer.current?.remember ? savedViewer.current?.picture : {}))
  const [viewerCaptions, setViewerCaptions] = useState<ViewerCaptionOverride>(() => (!hideTransport && savedViewer.current?.remember ? savedViewer.current?.captions ?? {} : {}))
  const [comparing, setComparing] = useState(false)
  const [viewerCover, setViewerCover] = useState<ViewerCover>(() => (!hideTransport && savedViewer.current?.remember ? savedViewer.current?.cover ?? {} : {}))
  // Zoom & View: a transform on a wrapper around the Player (the Player itself is untouched). Never offered on followers/editors.
  const [view, setView] = useState<ViewState>({ ...VIEW_DEFAULTS })
  const stageRef = useRef<HTMLDivElement | null>(null)
  const mirror = useViewerMirror()
  // A follower inside a ViewerMirrorProvider shows what the full player publishes; nothing otherwise.
  const mirrored = hideTransport && mirrorViewer && mirror ? mirror.value : null
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ startZoom: number; startDist: number; panX: number; panY: number; x: number; y: number } | null>(null)
  const zoomed = !hideTransport && view.zoom > 1
  const viewBox = () => { const r = stageRef.current?.getBoundingClientRect(); return { width: r?.width || 0, height: r?.height || 0 } }
  const viewTransform = !hideTransport && !isViewDefault(view)
    ? buildTransform(view, viewBox())
    : (mirrored?.view && !isViewDefault(mirrored.view) ? buildTransform(mirrored.view, viewBox()) : undefined)
  const dist = () => { const [a, b] = [...pointers.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
  const onStageDown = (e: React.PointerEvent) => {
    if (!zoomed) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    gesture.current = { startZoom: view.zoom, startDist: pointers.current.size === 2 ? dist() : 0, panX: view.panX, panY: view.panY, x: e.clientX, y: e.clientY }
    try { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId) } catch { /* not capturable in this environment */ }
  }
  const onStageMove = (e: React.PointerEvent) => {
    const g = gesture.current
    if (!g || !pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2 && g.startDist > 0) {
      const zoom = pinchZoom(g.startZoom, g.startDist, dist())
      setView((v) => normalizeView({ ...v, zoom, ...clampPan(v.panX, v.panY, zoom, viewBox()) }))
      return
    }
    const next = clampPan(g.panX + (e.clientX - g.x), g.panY + (e.clientY - g.y), view.zoom, viewBox())
    setView((v) => ({ ...v, ...next }))
  }
  // Capture complete composition: the finished frame (overlays, logo, captions) rendered like the download, as a PNG.
  const [capture, setCapture] = useState<{ busy: boolean; message: string }>({ busy: false, message: '' })
  const captureAbort = useRef<AbortController | null>(null)
  useEffect(() => () => captureAbort.current?.abort(), [])
  // A capture matches what a download would be: the project's design, plus the person's changes only if they chose to include them.
  const includedNow = () => includeInDownload && !!viewerOverride
  const captureProps = (): PreviewInputProps => (includedNow() ? { ...inputProps, viewerOverride } : inputProps)
  const captureFrame = async (mode: 'download' | 'copy') => {
    if (capture.busy) return
    const controller = new AbortController()
    captureAbort.current = controller
    setCapture({ busy: true, message: 'Capturing the finished frame…' })
    // The project's own inputProps, never the viewing-only adjustments: the capture matches the download.
    const result = await captureCompositionFrame({ inputProps: captureProps(), applyViewerAdjustments: includedNow(), frame: toVideoFrame(ref.current?.getCurrentFrame?.() ?? frame, introFrames, baseFrames), signal: controller.signal })
    if (!result.ok) { setCapture({ busy: false, message: result.error }); return }
    // A cancel that arrived while the frame was drawing must not still copy or download it.
    if (controller.signal.aborted) { setCapture({ busy: false, message: 'Capture cancelled.' }); return }
    try {
      if (mode === 'copy') {
        const ClipItem = (globalThis as { ClipboardItem?: new (items: Record<string, Blob>) => unknown }).ClipboardItem
        if (!ClipItem || !navigator.clipboard?.write) throw new Error('copy-unsupported')
        await navigator.clipboard.write([new ClipItem({ 'image/png': result.blob }) as never])
        setCapture({ busy: false, message: 'Copied the finished frame.' })
      } else {
        const url = URL.createObjectURL(result.blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `personalized-frame-${result.frame + 1}.png`
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 60_000)
        setCapture({ busy: false, message: `Saved frame ${result.frame + 1} (${result.width} × ${result.height}).` })
      }
    } catch {
      setCapture({ busy: false, message: mode === 'copy' ? 'This browser could not copy an image. Use the PNG download instead.' : 'The frame could not be saved.' })
    }
  }
  // Animated GIF of the finished composition: a few frames rendered like the capture above, then encoded in the browser.
  const [gif, setGif] = useState<{ busy: boolean; message: string }>({ busy: false, message: '' })
  const gifAbort = useRef<AbortController | null>(null)
  useEffect(() => () => gifAbort.current?.abort(), [])
  const makeGif = async () => {
    if (gif.busy || capture.busy) return
    const controller = new AbortController()
    gifAbort.current = controller
    const startFrame = toVideoFrame(ref.current?.getCurrentFrame?.() ?? frame, introFrames, baseFrames)
    // Each frame is a real render (about a second), so the player's GIF is short and light: 2 s at 8 frames a second.
    const plan = planGifFrames(baseFrames / (fps || 30), startFrame / (fps || 30), { seconds: 2, fps: 8 })
    setGif({ busy: true, message: 'Making the GIF… 0%' })
    try {
      const frames: Uint8ClampedArray[] = []
      let size = { width: 0, height: 0 }
      for (let i = 0; i < plan.times.length; i += 1) {
        if (controller.signal.aborted) throw new GifError('cancelled', 'GIF cancelled.')
        const shot = await captureCompositionFrame({ inputProps: captureProps(), applyViewerAdjustments: includedNow(), frame: Math.round(plan.times[i] * (fps || 30)), signal: controller.signal, scale: Math.min(1, 480 / (compositionWidth || 480)) })
        if (!shot.ok) throw new GifError(shot.reason, shot.error)
        const px = await blobToRgba(shot.blob)
        if (i === 0) size = { width: px.width, height: px.height }
        if (px.width !== size.width || px.height !== size.height) throw new GifError('render-failed', 'The frames came out at different sizes.')
        frames.push(px.rgba)
        setGif({ busy: true, message: `Making the GIF… ${Math.round(((i + 1) / plan.times.length) * 90)}%` })
      }
      // A cancel during the last frame must not still produce a download.
      if (controller.signal.aborted) throw new GifError('cancelled', 'GIF cancelled.')
      const blob = await encodeFrames(frames, size.width, size.height, plan.fps)
      // Cancelling while the GIF was encoding must not still download it.
      if (controller.signal.aborted) throw new GifError('cancelled', 'GIF cancelled.')
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = gifFileName('personalized-preview', startFrame / (fps || 30))
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setGif({ busy: false, message: `GIF saved (${plan.seconds.toFixed(1)} s, ${(blob.size / 1024).toFixed(0)} KB).` })
    } catch (error) {
      const reason = error instanceof GifError ? error.reason : ''
      setGif({ busy: false, message: reason === 'cancelled' ? 'GIF cancelled.' : error instanceof Error ? error.message : "The GIF couldn't be made." })
    } finally {
      gifAbort.current = null
    }
  }
  // Document Picture-in-Picture (Chrome, Edge): the SAME stage element is moved into a small always-on-top window, so the
  // captions, overlays, picture adjustments and playback are exactly what the page shows. Elsewhere the button is not offered.
  type PipApi = { requestWindow: (o?: { width?: number; height?: number }) => Promise<Window> }
  const pipApi = (): PipApi | null => (typeof window !== 'undefined' ? (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture ?? null : null)
  const [pipOn, setPipOn] = useState(false)
  const [pipNote, setPipNote] = useState('')
  const pipWin = useRef<Window | null>(null)
  const pipHome = useRef<HTMLElement | null>(null)
  const bringBack = () => {
    const stage = stageRef.current
    const home = pipHome.current
    if (stage && home && stage.parentElement !== home) home.insertBefore(stage, home.firstChild)
    const w = pipWin.current
    pipWin.current = null
    pipHome.current = null
    setPipOn(false)
    try { if (w && !w.closed) w.close() } catch { /* already closed */ }
  }
  const popOut = async () => {
    const api = pipApi()
    const stage = stageRef.current
    if (!api || !stage || pipWin.current) return
    try {
      const aspect = (compositionHeight || 9) / (compositionWidth || 16)
      const w = await api.requestWindow({ width: 480, height: Math.round(480 * aspect) + 4 })
      w.document.title = ariaLabel
      for (const node of Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))) w.document.head.appendChild(node.cloneNode(true))
      w.document.body.style.cssText = 'margin:0;background:#000;overflow:hidden;'
      pipHome.current = stage.parentElement
      pipWin.current = w
      setMini((m) => ({ ...m, on: false, drag: null }))
      w.document.body.appendChild(stage)
      w.addEventListener('pagehide', () => { if (pipWin.current === w) bringBack() })
      setPipNote('')
      setPipOn(true)
    } catch {
      pipWin.current = null
      pipHome.current = null
      setPipNote("The browser didn't open the floating window. Try the mini player instead.")
    }
  }
  useEffect(() => () => { if (pipWin.current) bringBack() }, [])
  // Mini-player: the same stage turns position:fixed (no remount, so playback and audio carry on). View-only screens only.
  const [mini, setMini] = useState<{ on: boolean; corner: string; width: number; drag: { left: number; top: number } | null }>({ on: false, corner: 'br', width: 320, drag: null })
  const miniOn = !hideTransport && mini.on
  const miniDrag = useRef<{ dx: number; dy: number } | null>(null)
  const miniW = typeof window === 'undefined' ? mini.width : clampMiniWidth(mini.width, window.innerWidth)
  const miniH = Math.round((miniW * (compositionHeight || 9)) / (compositionWidth || 16))
  const miniPos = (() => {
    if (typeof window === 'undefined') return { left: 16, top: 16 }
    return mini.drag ?? cornerPosition(mini.corner, miniW, miniH, window.innerWidth, window.innerHeight)
  })()
  const closeMini = () => setMini((m) => ({ ...m, on: false, drag: null }))
  useEffect(() => {
    if (!miniOn) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closeMini() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [miniOn])
  const onMiniDown = (e: React.PointerEvent) => {
    e.stopPropagation()
    miniDrag.current = { dx: e.clientX - miniPos.left, dy: e.clientY - miniPos.top }
    try { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId) } catch { /* not capturable here */ }
  }
  const onMiniMove = (e: React.PointerEvent) => {
    const d = miniDrag.current
    if (!d) return
    e.stopPropagation()
    setMini((m) => ({ ...m, drag: clampPosition(e.clientX - d.dx, e.clientY - d.dy, miniW, miniH, window.innerWidth, window.innerHeight) }))
  }
  const onMiniUp = (e: React.PointerEvent) => {
    if (!miniDrag.current) return
    e.stopPropagation()
    miniDrag.current = null
    setMini((m) => (m.drag ? { ...m, corner: nearestCorner(m.drag.left, m.drag.top, miniW, miniH, window.innerWidth, window.innerHeight), drag: null } : m))
  }
  const onStageUp = (e: React.PointerEvent) => { pointers.current.delete(e.pointerId); if (pointers.current.size === 0) gesture.current = null }

  // Latest callbacks without re-subscribing the emitter listeners on every
  // render: inline arrow props from the parent (e.g. the Before/After sync
  // handlers) would otherwise remove and re-add the listeners each render.
  const onFrameChangeRef = useRef(onFrameChange)
  const onPlayingChangeRef = useRef(onPlayingChange)
  onFrameChangeRef.current = onFrameChange
  onPlayingChangeRef.current = onPlayingChange

  useEffect(() => {
    const player = ref.current
    if (!player || typeof player.addEventListener !== 'function') return
    const onFrameUpdate = (event: { detail: { frame: number } }) => {
      const next = typeof event?.detail?.frame === 'number' ? event.detail.frame : 0
      setFrame(next)
      onFrameChangeRef.current?.(next)
    }
    const onPlay = () => {
      setPlaying(true)
      onPlayingChangeRef.current?.(true)
    }
    const onPause = () => {
      setPlaying(false)
      onPlayingChangeRef.current?.(false)
    }
    player.addEventListener('frameupdate', onFrameUpdate)
    player.addEventListener('play', onPlay)
    player.addEventListener('pause', onPause)
    return () => {
      player.removeEventListener('frameupdate', onFrameUpdate)
      player.removeEventListener('play', onPlay)
      player.removeEventListener('pause', onPause)
    }
  }, [ref])

  // Media failures are reported by the composition on a module-level channel
  // (the Player instantiates the composition, so props cannot bubble up).
  // Failures belonging to a different source are ignored: in Before/After
  // split mode two compositions share the channel.
  useEffect(
    () =>
      subscribePreviewMediaFailure((failure) => {
        setMediaFailure(isFailureForVideo(failure, videoUrl) ? failure : null)
      }),
    [videoUrl],
  );

  // `initiallyMuted` is only applied on mount; controlled toggling after mount
  // is driven imperatively through the ref.
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true
      return
    }
    if (muted === undefined) return
    const player = ref.current
    if (!player) return
    try {
      if (muted) player.mute()
      else player.unmute()
    } catch {
      // A player without an attached media element cannot (un)mute yet.
    }
  }, [muted, ref])

  const isMuted = muted ?? internalMuted

  // Hardware media keys: only a player with a visible transport owns them, and only while playing.
  useEffect(() => {
    if (hideTransport || !playing) return
    const seekBy = (sec: number) => {
      const p = ref.current
      if (p) p.seekTo(stepFrame(p.getCurrentFrame(), Math.round(sec * fps), durationInFrames))
    }
    return attachMediaSession({
      title: ariaLabel,
      onPlay: () => ref.current?.play(),
      onPause: () => ref.current?.pause(),
      onSeekBy: seekBy,
    })
  }, [playing, hideTransport, ref, fps, durationInFrames, ariaLabel])

  // Frame-accurate review: pause first so the shown frame is the one stepped to.
  const goToFrame = (target: number) => {
    const player = ref.current
    if (!player) return
    player.pause()
    player.seekTo(clampFrame(target, durationInFrames))
  }
  const stepBy = (delta: number) => {
    const player = ref.current
    if (player) goToFrame(stepFrame(player.getCurrentFrame(), delta, durationInFrames))
  }
  const setSectionEdge = (edge: 'start' | 'end') => {
    const at = ref.current?.getCurrentFrame() ?? 0
    setSection((prev) => {
      const next = { ...prev, [edge]: at }
      const check = validateFrameRange(next.start ?? NaN, next.end ?? NaN, durationInFrames)
      return { ...next, on: check.ok ? true : false }
    })
  }
  const toggleAdvanced = () => {
    setAdvanced((v) => {
      savePrefs(null, { view: v ? 'simple' : 'advanced' })
      return !v
    })
  }
  // Starting a section from outside it would play nothing: jump to its start.
  useEffect(() => {
    if (sectionOn && sectionRange.ok) {
      const p = ref.current
      if (p) {
        const f = p.getCurrentFrame()
        if (f < sectionRange.inFrame || f > sectionRange.outFrame) p.seekTo(sectionRange.inFrame)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionOn, sectionRange.ok ? sectionRange.inFrame : -1, sectionRange.ok ? sectionRange.outFrame : -1])

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey || isEditableTarget(event.target)) return
    const onButton = (event.target as HTMLElement).closest?.('button')
    const key = event.key
    let handled = true
    if (key === ',') stepBy(-1)
    else if (key === '.') stepBy(1)
    else if (key === 'k' || key === 'K' || (key === ' ' && !onButton)) handleTogglePlay()
    else if (key === 'j' || key === 'J') stepBy(-Math.round(10 * fps))
    else if (key === 'l' || key === 'L') stepBy(Math.round(10 * fps))
    else if (key === 'm' || key === 'M') handleToggleMute()
    else handled = false
    if (handled) event.preventDefault()
  }

  const handleTogglePlay = () => {
    const player = ref.current
    if (!player) return
    let currentlyPlaying = false
    try {
      currentlyPlaying = player.isPlaying()
    } catch {
      currentlyPlaying = playing
    }
    try {
      if (currentlyPlaying) player.pause()
      else player.play()
    } catch {
      // Autoplay policies can reject play(); the transport stays usable.
    }
  }

  const handleSeek = (value: number) => {
    const player = ref.current
    if (!player) return
    const target = Number.isFinite(value) ? Math.round(value) : 0
    player.seekTo(Math.max(0, Math.min(durationInFrames - 1, target)))
  }

  const handleReplay = () => {
    const player = ref.current
    if (!player) return
    player.seekTo(0)
    try {
      player.play()
    } catch {
      // Autoplay policies can reject play(); the seek still applied.
    }
  }

  const handleToggleMute = () => {
    const nextMuted = !isMuted
    if (muted === undefined) setInternalMuted(nextMuted)
    const player = ref.current
    if (player) {
      try {
        if (nextMuted) player.mute()
        else player.unmute()
      } catch {
        // A player without an attached media element cannot (un)mute yet.
      }
    }
    onMutedChange?.(nextMuted)
  }

  // `Player` infers loose component/inputProps types; the composition's props
  // are an interface (no implicit index signature), so both are widened here.
  const BasePreviewComposition = PersonalizationComposition as unknown as React.ComponentType<
    Record<string, unknown>
  >
  // With library intros or outros the personalized video plays inside its own window of the longer timeline: it starts after the
  // intros and is cut at its own end, so the outros follow it. Without them the composition is used as it is.
  const hasExtraScenes = libraryPlan.totalFrames !== baseFrames
  const PreviewComposition = useMemo<React.ComponentType<Record<string, unknown>>>(() => {
    if (!hasExtraScenes) return BasePreviewComposition
    const Shifted = (props: Record<string, unknown>) => (
      <Sequence from={introFrames} durationInFrames={baseFrames} layout="none" name="Your personalized video">
        <BasePreviewComposition {...props} />
      </Sequence>
    )
    return Shifted
  }, [BasePreviewComposition, hasExtraScenes, introFrames, baseFrames])
  const pictureCss = comparing ? undefined : pictureOverrideCss(picture)
  const hasViewerCaptions = Object.keys(viewerCaptions).length > 0
  const hasCover = !!viewerCover.on
  const viewerOverride: ViewerOverride | undefined = !hideTransport && (pictureCss || hasViewerCaptions || hasCover)
    ? { ...(pictureCss ? { pictureCss } : null), ...(hasViewerCaptions ? { captions: viewerCaptions } : null), ...(hasCover ? { cover: viewerCover } : null) }
    : undefined
  const mirroredOverride: ViewerOverride | undefined = mirrored?.pictureCss ? { pictureCss: mirrored.pictureCss } : undefined
  // Remember (when switched on) or forget; and publish what the person chose to include in the download (nothing otherwise).
  useEffect(() => {
    if (hideTransport) return
    savePrefs(null, { viewer: remember ? { remember: true, picture, captions: viewerCaptions, cover: viewerCover } : {} })
  }, [remember, picture, viewerCaptions, viewerCover, hideTransport])
  useEffect(() => {
    if (hideTransport) return undefined
    setIncludedViewerOverride(includeInDownload ? viewerOverride : null)
    return () => setIncludedViewerOverride(null)
  }, [includeInDownload, viewerOverride, hideTransport])
  // Side-by-side only (inside a ViewerMirrorProvider): the full player publishes its picture filter and zoom, the follower shows them.
  const viewKey = JSON.stringify(view)
  useEffect(() => {
    if (hideTransport || !mirror) return
    mirror.publish({ pictureCss, view })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hideTransport, mirror?.publish, pictureCss, viewKey])
  const shownOverride = viewerOverride ?? mirroredOverride
  const mixedInputProps = useMixLimiter(inputProps)
  const playerInputProps = (shownOverride ? { ...mixedInputProps, viewerOverride: shownOverride } : mixedInputProps) as unknown as Record<string, unknown>

  const errorBanner = mediaFailure ? (
    <div
      role="alert"
      data-testid="preview-media-error"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 8,
        padding: '8px 10px',
        background: 'rgba(69, 10, 10, 0.92)',
        borderTop: '1px solid rgba(248, 113, 113, 0.45)',
        color: '#fee2e2',
        fontSize: 12,
        lineHeight: 1.35,
      }}
    >
      <AlertTriangle size={14} style={{ flex: '0 0 auto', marginTop: 1 }} aria-hidden="true" />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontWeight: 700 }}>This video could not be played in your browser</span>
        <span data-testid="preview-media-error-source">
          Source: {mediaFailure.videoUrl || mediaFailure.label || previewMediaLabel(videoUrl)}
        </span>
        <span style={{ color: 'rgba(254, 226, 226, 0.75)' }}>
          {mediaFailure.posterUrl
            ? 'Its poster image is shown instead. Try another video, or re-encode it as MP4/H.264.'
            : 'No poster is available for this source. Try another video, or re-encode it as MP4/H.264.'}
        </span>
      </span>
    </div>
  ) : null

  const pillStyle: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: 999,
    border: '1px solid rgba(161,161,170, 0.35)', background: 'rgba(10,10,10, 0.8)', color: '#e4e4e7', cursor: 'pointer',
  }
  const textPill: React.CSSProperties = { width: 'auto', padding: '0 10px', fontSize: 11, borderRadius: 8 }

  const transportBar = (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 10px',
        background: 'rgba(5,5,5, 0.9)',
        borderTop: '1px solid rgba(161,161,170, 0.25)',
      }}
    >
      <button data-help={playing ? 'pause preview' : 'play preview'}
        type="button"
        onClick={handleTogglePlay}
        aria-label={playing ? 'Pause preview' : 'Play preview'}
        title={playing ? 'Pause' : 'Play'}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 32,
          height: 32,
          borderRadius: 999,
          border: '1px solid rgba(161,161,170, 0.35)',
          background: 'rgba(10,10,10, 0.8)',
          color: '#e4e4e7',
          cursor: 'pointer',
        }}
      >
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <span
        style={{
          fontSize: 12,
          fontVariantNumeric: 'tabular-nums',
          color: '#d4d4d8',
          minWidth: 78,
          textAlign: 'center',
        }}
      >
        {formatTimecode(frame, fps)} / {formatTimecode(durationInFrames, fps)}
      </span>
      <div
        style={{ position: 'relative', flex: '1 1 auto', minWidth: 80, display: 'flex', alignItems: 'center' }}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect()
          const pct = rect.width ? Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) : 0
          const hoverFrame = clampFrame(Math.round(pct * (durationInFrames - 1)), durationInFrames)
          setHover({ pct, frame: hoverFrame })
          if (hoverTimer.current) clearTimeout(hoverTimer.current)
          if (event.pointerType !== 'touch') hoverTimer.current = setTimeout(() => setThumbFrame(hoverFrame), 250)
        }}
        onPointerLeave={() => {
          if (hoverTimer.current) clearTimeout(hoverTimer.current)
          setHover(null)
          setThumbFrame(null)
        }}
      >
        <input
          type="range"
          min={0}
          max={Math.max(0, durationInFrames - 1)}
          value={Math.min(frame, Math.max(0, durationInFrames - 1))}
          onChange={(event) => handleSeek(Number(event.target.value))}
          aria-label="Seek preview"
          style={{ width: '100%', accentColor: '#d9ff00' }}
        />
        {hover ? (
          <div
            data-testid="preview-hover-tip"
            style={{
              position: 'absolute', bottom: '100%', left: `${Math.min(92, Math.max(8, hover.pct * 100))}%`, transform: 'translateX(-50%)',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: 4, borderRadius: 8,
              background: 'rgba(0,0,0,0.88)', color: '#fff', fontSize: 11, pointerEvents: 'none', zIndex: 5,
            }}
          >
            {thumbFrame !== null ? (
              <div style={{ width: 160, aspectRatio: `${compositionWidth} / ${compositionHeight}`, overflow: 'hidden', borderRadius: 4, background: '#000' }}>
                <Thumbnail
                  component={PreviewComposition}
                  inputProps={playerInputProps}
                  compositionWidth={compositionWidth}
                  compositionHeight={compositionHeight}
                  fps={fps}
                  durationInFrames={durationInFrames}
                  frameToDisplay={thumbFrame}
                  style={{ width: 160 }}
                />
              </div>
            ) : null}
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatTimecode(hover.frame, fps)}</span>
          </div>
        ) : null}
      </div>
      <button data-help={isMuted ? 'unmute preview' : 'mute preview'}
        type="button"
        onClick={handleToggleMute}
        aria-label={isMuted ? 'Unmute preview' : 'Mute preview'}
        title={isMuted ? 'Unmute' : 'Mute'}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 32,
          height: 32,
          borderRadius: 999,
          border: '1px solid rgba(161,161,170, 0.35)',
          background: 'rgba(10,10,10, 0.8)',
          color: '#e4e4e7',
          cursor: 'pointer',
        }}
      >
        {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
      </button>
      <button
        type="button"
        onClick={handleReplay}
        aria-label="Replay preview"
        title="Replay"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 32,
          height: 32,
          borderRadius: 999,
          border: '1px solid rgba(161,161,170, 0.35)',
          background: 'rgba(10,10,10, 0.8)',
          color: '#e4e4e7',
          cursor: 'pointer',
        }}
      >
        <RotateCcw size={16} />
      </button>
      <button data-help={advanced ? 'switch to simple view' : 'switch to advanced view'}
        type="button"
        onClick={toggleAdvanced}
        aria-pressed={advanced}
        aria-label={advanced ? 'Switch to simple view' : 'Switch to advanced view'}
        title={advanced ? 'Simple view' : 'Advanced view: frame stepping and loop section'}
        style={{ ...pillStyle, width: 'auto', padding: '0 10px', fontSize: 11 }}
      >
        {advanced ? 'Simple' : 'Advanced'}
      </button>
    </div>
  )

  const advancedBar = advanced ? (
    <div
      data-testid="preview-advanced-bar"
      style={{
        display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, padding: '6px 10px',
        background: 'rgba(5,5,5, 0.9)', borderTop: '1px solid rgba(161,161,170, 0.15)', color: '#d4d4d8', fontSize: 11,
      }}
    >
      <button type="button" style={pillStyle} onClick={() => goToFrame(0)} aria-label="Jump to first frame" title="First frame"><SkipBack size={14} /></button>
      <button type="button" style={pillStyle} onClick={() => stepBy(-1)} aria-label="Previous frame" title="Previous frame (,)"><ChevronLeft size={16} /></button>
      <button type="button" style={pillStyle} onClick={() => stepBy(1)} aria-label="Next frame" title="Next frame (.)"><ChevronRight size={16} /></button>
      <button type="button" style={pillStyle} onClick={() => goToFrame(durationInFrames - 1)} aria-label="Jump to last frame" title="Last frame"><SkipForward size={14} /></button>
      <span data-testid="preview-frame-label" style={{ fontVariantNumeric: 'tabular-nums', minWidth: 110 }}>{frameLabel(frame, durationInFrames)}</span>
      <span style={{ flex: '1 1 auto' }} />
      <Repeat size={13} aria-hidden="true" />
      <button type="button" style={{ ...pillStyle, ...textPill }} onClick={() => setSectionEdge('start')}>Set start</button>
      <button type="button" style={{ ...pillStyle, ...textPill }} onClick={() => setSectionEdge('end')}>Set end</button>
      <button
        type="button"
        style={{ ...pillStyle, ...textPill, ...(sectionOn ? { border: '1px solid #d9ff00', color: '#d9ff00' } : null) /* full shorthand: mixing it with borderColor makes React warn and restyle unreliably */ }}
        disabled={!sectionRange.ok}
        aria-pressed={sectionOn}
        onClick={() => setSection((prev) => ({ ...prev, on: !prev.on }))}
      >
        Loop section
      </button>
      <button
        type="button"
        style={{ ...pillStyle, ...textPill }}
        disabled={section.start === null && section.end === null}
        onClick={() => setSection({ start: null, end: null, on: false })}
      >
        Clear
      </button>
      <span data-testid="preview-section-readout" role="status" aria-live="polite">
        {sectionRange.ok
          ? `Frames ${sectionRange.inFrame + 1}–${sectionRange.outFrame + 1} (${((sectionRange.outFrame - sectionRange.inFrame) / (fps || 30)).toFixed(1)}s)`
          : section.start !== null && section.end !== null ? 'The end must be after the start.' : ''}
      </span>
      <ViewerAdjustPanel
        picture={picture}
        onPicture={setPicture}
        captions={viewerCaptions}
        onCaptions={setViewerCaptions}
        cover={viewerCover}
        onCover={setViewerCover}
        hasCaptions={!!settings.captions?.enabled}
        studioCaptions={!!settings.captions?.studio}
        onCompare={setComparing}
        view={view}
        onView={setView}
        options={{ remember, onRemember: () => setRemember((v) => !v), include: includeInDownload, onInclude: () => setIncludeInDownload((v) => !v), anyChange: !!viewerOverride }}
        capture={{ ...capture, gif: { ...gif, onMake: () => { void makeGif() }, onCancel: () => gifAbort.current?.abort() }, canCopy: typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof (globalThis as { ClipboardItem?: unknown }).ClipboardItem !== 'undefined', onDownload: () => { void captureFrame('download') }, onCopy: () => { void captureFrame('copy') } }}
        pip={pipApi() ? { on: pipOn, note: pipNote, onToggle: () => { if (pipOn) bringBack(); else void popOut() } } : undefined}
        miniOn={mini.on}
        onMini={(on) => { if (pipOn) return; setMini((m) => ({ ...m, on, drag: null })) }}
      />
    </div>
  ) : null

  return (
    <div
      className={className}
      role="region"
      aria-label={ariaLabel}
      tabIndex={hideTransport ? undefined : 0}
      onKeyDown={hideTransport ? undefined : handleKeyDown}
      style={{
        width,
        height,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
      }}
    >
      <div
        ref={stageRef}
        style={{
          position: 'relative', flex: '1 1 auto', minHeight: 0,
          ...(pipOn ? { position: 'fixed', left: 0, top: 0, width: '100%', height: '100%', flex: 'none', background: '#000' } : null),
          ...(miniOn ? { position: 'fixed', left: miniPos.left, top: miniPos.top, width: miniW, height: miniH, flex: 'none', zIndex: 2147483000, overflow: 'hidden', borderRadius: 10, border: '1px solid rgba(161,161,170,0.5)', boxShadow: '0 8px 30px rgba(0,0,0,0.6)', background: '#000' } : null),
          ...(viewTransform ? { overflow: 'hidden', ...(zoomed ? { cursor: 'grab', touchAction: 'none' } : null) } : null),
        }}
        data-mini={miniOn ? mini.corner : undefined}
        data-pip={pipOn ? '1' : undefined}
        onPointerDown={onStageDown}
        onPointerMove={onStageMove}
        onPointerUp={onStageUp}
        onPointerCancel={onStageUp}
        data-view-zoom={zoomed ? String(view.zoom) : undefined}
      >
        <div style={{ width: '100%', height: '100%', ...(viewTransform ? { transform: viewTransform, transformOrigin: 'center center' } : null) }} data-testid="player-view-wrapper">
        <Player
          ref={ref}
          component={PreviewComposition}
          inputProps={playerInputProps}
          durationInFrames={durationInFrames}
          compositionWidth={compositionWidth}
          compositionHeight={compositionHeight}
          fps={fps}
          loop={loop || sectionOn}
          inFrame={sectionOn && sectionRange.ok ? sectionRange.inFrame : undefined}
          outFrame={sectionOn && sectionRange.ok ? sectionRange.outFrame : undefined}
          controls={false}
          clickToPlay={!zoomed}
          numberOfSharedAudioTags={8}
          acknowledgeRemotionLicense
          autoPlay={autoPlay}
          style={{ width: '100%', height: '100%' }}
          initiallyMuted={muted ?? true}
          playbackRate={clampPlaybackRate(playbackRate)}
        />
        {hasLibraryAnimations(settings) ? (
          <LibraryAnimationsLayer animations={settings.libraryAnimations ?? []} width={compositionWidth} height={compositionHeight} fps={fps} frame={frame} durationInFrames={baseFrames} />
        ) : null}
        </div>
        {miniOn ? (
          <div data-testid="mini-toolbar" style={{ position: 'absolute', top: 0, left: 0, right: 0, display: 'flex', alignItems: 'center', gap: 4, padding: 4, background: 'linear-gradient(rgba(0,0,0,0.7), transparent)' }}>
            <span data-mini-drag aria-label="Drag the mini player" title="Drag to move" onPointerDown={onMiniDown} onPointerMove={onMiniMove} onPointerUp={onMiniUp} onPointerCancel={onMiniUp} style={{ flex: 1, height: 22, cursor: 'move', touchAction: 'none', color: '#d4d4d8', fontSize: 10 }}>⠿ Drag</span>
            <button type="button" data-mini-smaller aria-label="Smaller" style={{ ...pillStyle, width: 22, height: 22 }} onPointerDown={(e) => e.stopPropagation()} onClick={() => setMini((m) => ({ ...m, width: clampMiniWidth(m.width - 60, window.innerWidth) }))}>−</button>
            <button type="button" data-mini-larger aria-label="Larger" style={{ ...pillStyle, width: 22, height: 22 }} onPointerDown={(e) => e.stopPropagation()} onClick={() => setMini((m) => ({ ...m, width: clampMiniWidth(m.width + 60, window.innerWidth) }))}>+</button>
            <button type="button" data-mini-restore aria-label="Restore the player" style={{ ...pillStyle, width: 'auto', height: 22, padding: '0 8px', fontSize: 10 }} onPointerDown={(e) => e.stopPropagation()} onClick={closeMini}>Restore</button>
          </div>
        ) : null}
        {/* Follower players have no transport bar; keep the error visible as an
            overlay pinned to the bottom of the stage instead. */}
        {hideTransport && mediaFailure ? (
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>{errorBanner}</div>
        ) : null}
      </div>
      {pipOn ? (
        <div data-testid="pip-placeholder" role="status" style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16, color: '#d4d4d8', fontSize: 12, border: '1px dashed rgba(161,161,170,0.35)', borderRadius: 10 }}>
          Playing in a floating window.
          <button type="button" data-pip-restore style={{ ...pillStyle, width: 'auto', padding: '0 10px', fontSize: 11 }} onClick={bringBack}>Bring back</button>
        </div>
      ) : null}
      {miniOn ? <div data-testid="mini-placeholder" aria-hidden style={{ flex: '1 1 auto', minHeight: 0 }} /> : null}
      {hideTransport ? null : (
        <>
          {errorBanner}
          {transportBar}
          {advancedBar}
        </>
      )}
    </div>
  )
}
