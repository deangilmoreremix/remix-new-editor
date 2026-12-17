/**
 * Which animated effects a design can really use.
 * A GIF or MP4 effect moves one named part of the design (the play button, the presenter, the headline...). If that part is
 * not in the design the effect would change nothing, so it is not offered. This replaces offering all effects for every design.
 *
 * The animation library (HyperFrames, Remotion, motion graphics) runs in sandboxed frames for video, and cannot be drawn onto a
 * canvas thumbnail, so those items are not part of this registry; they belong to the personalized video, not its thumbnail.
 */
import type { DesignProject } from '../model'
import type { AnimationKind } from './templates'
import { canScroll } from './annotationMotion'
import { isMovingAnnotation } from './annotations'

export interface MotionEffect { id: AnimationKind; label: string; moves: string }
export const MOTION_EFFECTS: MotionEffect[] = [
  { id: 'play-pulse', label: 'Pulsing play button', moves: 'the play button' },
  { id: 'presenter-bob', label: 'Moving presenter', moves: 'the presenter picture' },
  { id: 'website-pan', label: 'Drifting website', moves: 'the website picture' },
  { id: 'website-scroll', label: 'Scrolling website', moves: 'the page inside the screenshot' },
  { id: 'annotation-pulse', label: 'Pulsing arrows and highlights', moves: 'the arrows, outlines, highlighter and numbered dots' },
  { id: 'greeting-sweep', label: 'Greeting fade', moves: 'the headline' },
  { id: 'headline-pop', label: 'Headline pop', moves: 'the headline' },
  { id: 'headline-drift', label: 'Text drifting sideways', moves: 'the headline or subtitle' },
  { id: 'badge-bounce', label: 'Bouncing badge', moves: 'the badge' },
]

const has = (p: Pick<DesignProject, 'layers'>, test: (l: DesignProject['layers'][number]) => boolean) => p.layers.some((l) => !l.hidden && test(l))

/** The effects that would visibly change this design. A design with nothing to move gets none (the GIF is then a still). */
export function applicableEffects(p: Pick<DesignProject, 'layers'>): MotionEffect[] {
  const ok: Record<AnimationKind, boolean> = {
    'play-pulse': has(p, (l) => l.name === 'Play button' || l.name === 'Play icon'),
    'presenter-bob': has(p, (l) => l.kind === 'image' && l.role === 'subject'),
    'website-pan': has(p, (l) => l.kind === 'image' && l.role === 'screenshot'),
    // only a page taller than its window can scroll; otherwise the effect would change nothing
    'website-scroll': has(p, (l) => l.kind === 'image' && l.role === 'screenshot' && canScroll(l)),
    'annotation-pulse': has(p, isMovingAnnotation),
    'greeting-sweep': has(p, (l) => l.kind === 'text' && l.name === 'Headline'),
    'headline-pop': has(p, (l) => l.kind === 'text' && l.name === 'Headline'),
    'headline-drift': has(p, (l) => l.kind === 'text' && (l.name === 'Headline' || l.name === 'Subtitle')),
    'badge-bounce': has(p, (l) => l.name === 'Badge'),
  }
  return MOTION_EFFECTS.filter((e) => ok[e.id])
}
