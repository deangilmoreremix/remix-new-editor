import { buildVideoContentIndex, type VideoContentIndex } from './videoContentIndex'

/**
 * The Timeline Editor already knows its own scenes and titles: each picture or video clip is a scene, and a title clip that is on screen
 * while it plays is text on screen. So an index can be made from the timeline itself, with no frame read and no model. Scene boundaries
 * are the clips' own; the text is what the person typed in the title clips.
 */
export interface TimelineClip { id?: string | number; name?: string; type?: string; startSec: number; endSec: number; text?: string }
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))

export function indexFromTimeline(scenesIn: readonly TimelineClip[], titles: readonly TimelineClip[], durationSec: number): VideoContentIndex | null {
  const scenes = [...scenesIn].filter((c) => c.endSec - c.startSec >= 0.2).sort((a, b) => a.startSec - b.startSec)
  if (!scenes.length) return null
  const shots = scenes.map((c, i) => ({ index: i, startSec: c.startSec, endSec: c.endSec, keyFrameSec: (c.startSec + c.endSec) / 2, confidence: 1 }))
  const ocr = titles.filter((t) => t.text?.trim()).map((t) => ({ text: t.text!.trim(), startSec: t.startSec, endSec: t.endSec, confidence: 100 }))
    .filter((o) => scenes.some((s) => overlap(o.startSec, o.endSec, s.startSec, s.endSec) > 0.05))
  const idx = buildVideoContentIndex({ sourceKey: 'timeline', durationSec, width: 0, height: 0, hasAudio: false, shots, ocr, silences: [{ startSec: 0, endSec: durationSec }] })
  idx.sources = ['timeline-clips']
  return idx
}
