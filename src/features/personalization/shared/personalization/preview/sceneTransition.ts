/**
 * Transition between an opening / closing scene and the video, built on `@remotion/transitions` presentations
 * (fade, slide, wipe, clock wipe, iris) and its linear / spring timings.
 *
 * The scene and the video do not get shorter or move: the scene is held for `durationFrames` more frames over the first
 * (or last) frames of the video while the presentation reveals the video, so the project length, the audio and every
 * overlay frame number stay exactly as they were. Optional on the settings: absent = the hard cut projects always had.
 */
import { linearTiming, springTiming } from '@remotion/transitions'

export type SceneTransitionId = 'fade' | 'slide' | 'wipe' | 'clock-wipe' | 'iris' | 'flip-2d' | 'cube-2d'
export type SceneTransitionTiming = 'linear' | 'spring'

export interface SceneTransition {
  id: SceneTransitionId
  durationFrames: number
  timing: SceneTransitionTiming
}

/**
 * The official `flip` / `cube` (CSS 3D perspective) are NOT offered: the web renderer flattens perspective, so the export would not
 * match the preview (checked in Chromium, see docs/remotion-upgrade/animation-transition-matrix.md). `flip-2d` and `cube-2d` are
 * export-compatible 2D approximations (horizontal foreshortening with scaleX, a small skew and a shading overlay), drawn identically
 * by the preview and the web renderer. Their ids differ from the official ones, so nothing saved is reinterpreted.
 */
export const SCENE_TRANSITIONS: { id: SceneTransitionId; label: string }[] = [
  { id: 'fade', label: 'Fade' },
  { id: 'slide', label: 'Slide' },
  { id: 'wipe', label: 'Wipe' },
  { id: 'clock-wipe', label: 'Clock wipe' },
  { id: 'iris', label: 'Iris (circle)' },
  { id: 'flip-2d', label: 'Flip (2D look)' },
  { id: 'cube-2d', label: 'Cube turn (2D look)' },
]

export const MAX_SCENE_TRANSITION_FRAMES = 90

export function normalizeSceneTransition(raw: unknown): SceneTransition | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  const r = raw as Record<string, unknown>
  if (!SCENE_TRANSITIONS.some((t) => t.id === r.id)) return undefined
  const d = typeof r.durationFrames === 'number' && Number.isFinite(r.durationFrames) ? Math.round(r.durationFrames) : 15
  return {
    id: r.id as SceneTransitionId,
    durationFrames: Math.min(MAX_SCENE_TRANSITION_FRAMES, Math.max(2, d)),
    timing: r.timing === 'spring' ? 'spring' : 'linear',
  }
}

/** Frames of the transition at each boundary, never longer than half the video, 0 where there is no scene to blend with. */
export function sceneTransitionFrames(
  transition: SceneTransition | undefined,
  lengths: { intro: number; outro: number },
  mainLen: number,
): { intro: number; outro: number } {
  if (!transition) return { intro: 0, outro: 0 }
  const cap = Math.max(0, Math.floor(mainLen / 2))
  const d = Math.min(transition.durationFrames, cap)
  return { intro: lengths.intro > 0 ? d : 0, outro: lengths.outro > 0 ? d : 0 }
}

/** 0..1 progress of the presentation `frame` frames after it started (before it: 0, after it: 1). Pure. */
export function sceneTransitionProgress(transition: SceneTransition, frames: number, frame: number, fps: number): number {
  if (frame <= 0) return 0
  if (frame >= frames) return 1
  const timing = transition.timing === 'spring' ? springTiming({ durationInFrames: frames, config: { damping: 200 } }) : linearTiming({ durationInFrames: frames })
  const p = timing.getProgress({ frame, fps: Math.max(1, fps) })
  return Math.min(1, Math.max(0, p))
}

/**
 * Pure style of the 2D flip / cube approximation for one side. `p` is the presentation progress (0..1); an entering scene grows, an
 * exiting one shrinks. `shade` is the 0..1 opacity of a black overlay that darkens the face while it is turned away.
 * flip-2d: a card turning about its centre line (scaleX about the middle, slight skew toward the turned edge).
 * cube-2d: two faces of a cube turning about its edge (the face is squeezed against the edge it is joined to).
 */
export function twoDTransitionStyle(id: 'flip-2d' | 'cube-2d', direction: 'entering' | 'exiting', p: number): { scaleX: number; skewYDeg: number; originX: '50%' | '0%' | '100%'; shade: number; visible: boolean } {
  const q = Math.min(1, Math.max(0, p))
  const open = direction === 'entering' ? q : 1 - q // 1 = fully facing the viewer
  if (id === 'flip-2d') {
    // The card is seen edge-on in the middle: the exiting half runs first, the entering half second.
    const half = direction === 'entering' ? Math.max(0, (open - 0.5) * 2) : Math.max(0, (open - 0.5) * 2)
    const ease = half * half * (3 - 2 * half)
    return { scaleX: Math.max(0.001, ease), skewYDeg: (1 - ease) * (direction === 'entering' ? -7 : 7), originX: '50%', shade: (1 - ease) * 0.55, visible: ease > 0.001 }
  }
  const ease = open * open * (3 - 2 * open)
  return { scaleX: Math.max(0.001, ease), skewYDeg: 0, originX: direction === 'entering' ? '100%' : '0%', shade: (1 - ease) * 0.5, visible: ease > 0.001 }
}
