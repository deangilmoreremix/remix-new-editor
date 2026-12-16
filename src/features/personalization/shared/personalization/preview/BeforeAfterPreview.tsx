'use client'

import React, { useCallback, useMemo, useRef, useState } from 'react'
import type { PlayerRef } from '@remotion/player'
import { PersonalizationPlayer } from './PersonalizationPlayer'
import { ViewerMirrorProvider } from './viewerMirror'
import type { PreviewInputProps } from './types'
import { sceneLengths, totalDurationInFrames } from './presets'
import { planLibraryTimeline } from './libraryAnimations'

export type BeforeAfterMode = 'toggle' | 'split'

export interface BeforeAfterPreviewProps {
  inputProps: PreviewInputProps
  defaultMode?: BeforeAfterMode
  /** Which side the single-view (toggle) mode opens on. Defaults to before. */
  initialSide?: 'before' | 'after'
  /**
   * The original video for BEFORE when the AFTER video itself was changed
   * (a Full Body Recast swaps the person, so BEFORE must show who was there).
   * Omitted, both panes render the same video and differ only by overlays.
   */
  beforeVideoUrl?: string | null
}

/**
 * Frame difference below which the two players are considered aligned. A
 * one- or two-frame drift is normal playback jitter; seeking on every such
 * event would visibly stutter the follower and fight the user's scrub.
 */
export const PREVIEW_SYNC_FRAME_THRESHOLD = 2

/** Minimal Player surface the sync logic needs (satisfied by `PlayerRef`). */
export interface PreviewSyncPlayer {
  getCurrentFrame(): number
  seekTo(frame: number): void
  isPlaying(): boolean
  play(): void
  pause(): void
}

export interface PreviewSyncPlayerRefs {
  before: React.RefObject<PreviewSyncPlayer | null>
  after: React.RefObject<PreviewSyncPlayer | null>
}

/**
 * Per-player record of the last frame this component pushed into that player.
 * The follower's own `frameupdate` echoes a frame equal to the last one we
 * sought it to; without this record that echo would be mirrored straight back
 * and the two players would ping-pong seeks forever.
 */
export interface PreviewSyncState {
  before: number | null
  after: number | null
}

export function createPreviewSyncState(): PreviewSyncState {
  return { before: null, after: null }
}

/** True when a frame echo should NOT be mirrored back to its origin. */
export function isPreviewSyncEcho(
  frame: number,
  lastSeekedIntoOrigin: number | null,
  threshold: number = PREVIEW_SYNC_FRAME_THRESHOLD,
): boolean {
  if (lastSeekedIntoOrigin === null) return false
  return Math.abs(frame - lastSeekedIntoOrigin) <= threshold
}

/**
 * Where the two timelines meet. A library intro makes AFTER start `afterOffset` frames earlier than the footage does
 * (BEFORE has no library animations), so BEFORE frame f shows the same moment as AFTER frame f + afterOffset.
 * `beforeFrames` is the length of BEFORE; AFTER's outro lies past it.
 */
export interface PreviewSyncTimeline {
  afterOffset: number
  beforeFrames: number
}

/** True while AFTER is showing the personalized footage itself (not a library intro or outro). */
export function afterFrameInVideo(afterFrame: number, timeline: PreviewSyncTimeline): boolean {
  return afterFrame >= timeline.afterOffset && afterFrame < timeline.afterOffset + timeline.beforeFrames
}

/** Mirrors one player's frame into the other, echo-guarded, across the intro shift. */
export function syncPreviewFrame(
  from: 'before' | 'after',
  frame: number,
  players: PreviewSyncPlayerRefs,
  state: PreviewSyncState,
  threshold: number = PREVIEW_SYNC_FRAME_THRESHOLD,
  timeline: PreviewSyncTimeline = { afterOffset: 0, beforeFrames: Number.POSITIVE_INFINITY },
): PreviewSyncState {
  if (!Number.isFinite(frame)) return state
  const echo = isPreviewSyncEcho(frame, state[from], threshold)
  if (echo) return state

  const targetKey = from === 'before' ? 'after' : 'before'
  const target = players[targetKey].current
  if (!target) return state

  // The same moment of the footage on the other player. Inside AFTER's intro BEFORE rests on its first frame; inside
  // AFTER's outro it rests on its last.
  const offset = Math.max(0, Math.round(timeline.afterOffset) || 0)
  const lastBefore = Math.max(0, (Number.isFinite(timeline.beforeFrames) ? Math.round(timeline.beforeFrames) : Number.MAX_SAFE_INTEGER) - 1)
  const mapped = from === 'before' ? frame + offset : Math.min(lastBefore, Math.max(0, frame - offset))
  let current = mapped
  try {
    current = target.getCurrentFrame()
  } catch {
    current = mapped
  }
  if (Math.abs(current - mapped) <= threshold) return state
  try {
    target.seekTo(mapped)
  } catch {
    return state
  }
  return { ...state, [targetKey]: mapped }
}

/** Mirrors one player's play/pause state into the other. */
export function syncPreviewPlaying(
  from: 'before' | 'after',
  playing: boolean,
  players: PreviewSyncPlayerRefs,
): void {
  const target = players[from === 'before' ? 'after' : 'before'].current
  if (!target) return
  let targetPlaying = false
  try {
    targetPlaying = target.isPlaying()
  } catch {
    targetPlaying = false
  }
  try {
    if (playing && !targetPlaying) target.play()
    else if (!playing && targetPlaying) target.pause()
  } catch {
    // Autoplay policies can reject play(); the mirror stays best-effort.
  }
}

/**
 * Builds the BEFORE input props from the AFTER input props. Both views MUST
 * render the exact same `videoUrl` — only overlay visibility and the end card
 * differ — so that switching Before/After is a pure overlay change on the very
 * same source media and never a different (or missing) video.
 */
export function buildBeforeInputProps(inputProps: PreviewInputProps, beforeVideoUrl?: string | null): PreviewInputProps {
  const beforeInputProps: PreviewInputProps = {
    ...inputProps,
    settings: {
      ...inputProps.settings,
      layers: inputProps.settings.layers.map((layer) => ({ ...layer, visible: false })),
      showEndCard: false,
      // "Before" is the footage as it was: no colour look, no background removal, no burned-in captions.
      look: undefined,
      cutout: undefined,
      captions: undefined,
      // ...and none of the library animations (overlays, intros, outros) either.
      libraryAnimations: undefined,
      shapes: undefined,
      lotties: undefined,
    },
  }
  // Guard: the comparison is only honest when both panes show one source —
  // unless the caller says the AFTER video replaced the original (a recast).
  beforeInputProps.videoUrl = beforeVideoUrl || inputProps.videoUrl
  return beforeInputProps
}

function resolveInitialMode(defaultMode?: BeforeAfterMode): BeforeAfterMode {
  if (defaultMode) return defaultMode
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(min-width: 900px)').matches ? 'split' : 'toggle'
  }
  return 'toggle'
}

/**
 * Before/after comparison for the personalization preview. The BEFORE player
 * renders the plain original video (all overlays hidden); the AFTER player
 * renders the personalized scene.
 */
export function BeforeAfterPreview(props: BeforeAfterPreviewProps): React.JSX.Element {
  const { inputProps, defaultMode, initialSide = 'before', beforeVideoUrl } = props
  const [mode, setMode] = useState<BeforeAfterMode>(() => resolveInitialMode(defaultMode))
  const [showingBefore, setShowingBefore] = useState(initialSide === 'before')
  const beforeRef = useRef<PlayerRef | null>(null)
  const afterRef = useRef<PlayerRef | null>(null)
  const syncStateRef = useRef<PreviewSyncState>(createPreviewSyncState())

  const beforeInputProps = useMemo<PreviewInputProps>(
    () => buildBeforeInputProps(inputProps, beforeVideoUrl),
    [inputProps, beforeVideoUrl],
  )

  // Both panes render the same source media; only overlays and the end card
  // differ, so `videoUrl` must never diverge between them.
  const players = useMemo<PreviewSyncPlayerRefs>(
    () => ({ before: beforeRef, after: afterRef }),
    [],
  )

  // A library intro shifts AFTER's timeline; BEFORE (the plain footage) is not shifted.
  // BEFORE hides every layer, native opening and closing scenes included, so it plays the footage alone: AFTER's footage
  // starts after the library intros AND the native opening scene.
  const syncTimeline = useMemo<PreviewSyncTimeline>(() => {
    const footageFrames = Math.max(1, Math.round(inputProps.settings.durationInFrames || 1))
    const nativeIntro = sceneLengths(inputProps.settings).intro
    const libraryIntro = planLibraryTimeline(inputProps.settings.libraryAnimations ?? [], totalDurationInFrames(inputProps.settings)).introFrames
    return { afterOffset: libraryIntro + nativeIntro, beforeFrames: footageFrames }
  }, [inputProps.settings])

  // While AFTER shows a library intro or outro, BEFORE is held (paused at its edge) and AFTER stays the only authority:
  // BEFORE's own playback must never seek AFTER past a scene that has no counterpart in the plain footage.
  const followerHeldRef = useRef(false)
  const currentFrameOf = (ref: React.RefObject<PlayerRef | null>): number | null => {
    try {
      return ref.current ? ref.current.getCurrentFrame() : null
    } catch {
      return null
    }
  }

  const handleBeforeFrame = useCallback(
    (frame: number) => {
      const after = currentFrameOf(afterRef)
      if (after !== null && !afterFrameInVideo(after, syncTimeline)) return
      syncStateRef.current = syncPreviewFrame('before', frame, players, syncStateRef.current, undefined, syncTimeline)
    },
    [players, syncTimeline],
  )

  const handleAfterFrame = useCallback(
    (frame: number) => {
      syncStateRef.current = syncPreviewFrame('after', frame, players, syncStateRef.current, undefined, syncTimeline)
      const before = beforeRef.current
      if (!before) return
      try {
        if (!afterFrameInVideo(frame, syncTimeline)) {
          // In an intro or outro: hold BEFORE where it is (no pause echo back to AFTER).
          if (before.isPlaying()) { followerHeldRef.current = true; before.pause() }
        } else if (followerHeldRef.current) {
          followerHeldRef.current = false
          if (afterRef.current?.isPlaying()) before.play()
        }
      } catch {
        // Best-effort mirror, as for play/pause below.
      }
    },
    [players, syncTimeline],
  )

  const handleBeforePlaying = useCallback(
    (playing: boolean) => {
      // A pause WE issued to hold BEFORE during a library scene is not the customer pausing: do not pass it on to AFTER.
      if (followerHeldRef.current && !playing) return
      if (playing) followerHeldRef.current = false
      syncPreviewPlaying('before', playing, players)
    },
    [players],
  )

  const handleAfterPlaying = useCallback(
    (playing: boolean) => syncPreviewPlaying('after', playing, players),
    [players],
  )

  const aspectRatio = inputProps.settings.aspectRatio.replace(':', ' / ')

  const modeButtonStyle = (active: boolean): React.CSSProperties => ({
    padding: '6px 12px',
    borderRadius: 999,
    border: `1px solid ${active ? '#d9ff00' : 'rgba(161,161,170, 0.35)'}`,
    background: 'transparent',
    color: active ? '#d9ff00' : '#d4d4d8',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  })

  const labelStyle: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: '#d4d4d8',
  }

  // The stage is aspect-ratio driven and never wider than its parent, so the
  // composition (whose width/height come from settings) scales down instead of
  // overflowing on narrow/mobile viewports.
  const stageStyle: React.CSSProperties = {
    width: '100%',
    maxWidth: 960,
    margin: '0 auto',
  }

  const frameStyle: React.CSSProperties = {
    width: '100%',
    aspectRatio,
    borderRadius: 12,
    overflow: 'hidden',
    border: '1px solid rgba(161,161,170, 0.25)',
  }

  const modeSwitch = (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <button
        type="button"
        onClick={() => setMode('split')}
        aria-pressed={mode === 'split'}
        style={modeButtonStyle(mode === 'split')}
      >
        Compare
      </button>
      <button
        type="button"
        onClick={() => setMode('toggle')}
        data-help="switch before after"
        aria-pressed={mode === 'toggle'}
        style={modeButtonStyle(mode === 'toggle')}
      >
        Switch
      </button>
    </div>
  )

  if (mode === 'toggle') {
    return (
      <div style={{ ...stageStyle, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {modeSwitch}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '4px 12px',
              borderRadius: 999,
              background: showingBefore ? 'rgba(161,161,170, 0.25)' : 'rgba(34,197,94, 0.2)',
              border: `1px solid ${showingBefore ? 'rgba(161,161,170, 0.45)' : 'rgba(34,197,94, 0.5)'}`,
              color: '#e4e4e7',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
            role="button"
            tabIndex={0}
            onClick={() => setShowingBefore((previous) => !previous)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                setShowingBefore((previous) => !previous)
              }
            }}
          >
            {showingBefore ? 'Before' : 'After'}
          </span>
          <span style={{ fontSize: 12, color: '#a1a1aa' }}>
            {showingBefore ? 'Original video' : 'Personalized preview'}
          </span>
        </div>
        <div style={frameStyle}>
          {/* Constant key keeps the same player instance across Before/After switches. */}
          <PersonalizationPlayer
            key="personalization-before-after"
            inputProps={showingBefore ? beforeInputProps : inputProps}
            ariaLabel={showingBefore ? 'Before: original video' : 'After: personalized preview'}
          />
        </div>
      </div>
    )
  }

  return (
    <div style={{ ...stageStyle, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {modeSwitch}
      {/* Before follows the After's viewing-only picture filter and zoom, so the two panes stay comparable. */}
      <ViewerMirrorProvider>
      <div
        style={{
          display: 'grid',
          // Side by side whenever the stage fits both panes, stacked otherwise.
          // `min(100%, 340px)` lets the single column still shrink on phones
          // without a media query (and without overflowing the parent).
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <span style={labelStyle}>Before — original</span>
          <div style={frameStyle}>
            <PersonalizationPlayer
              inputProps={beforeInputProps}
              playerRefOverride={beforeRef}
              hideTransport
              mirrorViewer
              ariaLabel="Before: original video"
              onFrameChange={handleBeforeFrame}
              onPlayingChange={handleBeforePlaying}
            />
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <span style={labelStyle}>After — personalized</span>
          <div style={frameStyle}>
            <PersonalizationPlayer
              inputProps={inputProps}
              playerRefOverride={afterRef}
              ariaLabel="After: personalized preview"
              onFrameChange={handleAfterFrame}
              onPlayingChange={handleAfterPlaying}
            />
          </div>
        </div>
      </div>
      </ViewerMirrorProvider>
    </div>
  )
}
