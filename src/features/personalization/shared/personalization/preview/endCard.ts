import { itemEntrance } from './motion'

/** The branded end card's timing, shared by the composition and the quality checks. */
export function endCardFrames(durationInFrames: number): { start: number; length: number } {
  const length = Math.min(90, Math.max(45, Math.round(durationInFrames * 0.2)))
  return { start: Math.max(0, durationInFrames - length), length }
}

/** Frames the end card takes to fade in (its own opacity 0 to 1, ease-out cubic). The composition and the checks read the same function. */
export const END_CARD_FADE_FRAMES = 15

/** The end card's own opacity `frame` frames after it starts. */
export function endCardFade(frame: number): number {
  const t = Math.min(1, Math.max(0, frame / END_CARD_FADE_FRAMES))
  return 1 - (1 - t) ** 3
}

/** Most frames the logo's entrance may be held back (see `endCardLogoDelay`). */
export const MAX_END_CARD_LOGO_DELAY = 12
/** A card piece and the thing beneath it count as a ghost when BOTH are at least this visible in the same frame (kept equal to JOINT_VISIBLE in placement/designCollision.ts). */
const GHOST_VISIBLE = 0.3

/** The index each end-card piece enters with (`itemEntrance`): logo 0, name 1, contact line and extra line 2, call to action 3. */
export const END_CARD_LOGO_INDEX = 0

/**
 * Joint visibility of every end-card piece with a fully visible thing beneath it, for every frame of the fade-in: the card piece is shown at (card opacity x its own
 * entrance) and what lies beneath at (1 - card opacity). Exact (it is the composition's own spring / easing), so a ghost can be looked for in the ONE frame it exists
 * instead of waiting for the preview to land on it. `logoDelay` holds the logo's entrance back by that many frames.
 */
export function endCardGhostWindow(fps: number, logoDelay = 0): Array<{ frame: number; card: number; pieces: number[] }> {
  const rows: Array<{ frame: number; card: number; pieces: number[] }> = []
  for (let f = 0; f <= END_CARD_FADE_FRAMES + 1; f++) {
    const card = endCardFade(f)
    const beneath = 1 - card
    rows.push({ frame: f, card, pieces: [0, 1, 2, 3].map((i) => Math.min(beneath, card * itemEntrance(i, f - (i === END_CARD_LOGO_INDEX ? logoDelay : 0), fps, 0).opacity)) })
  }
  return rows
}

/** Card-relative frames in which some piece reaches the ghost visibility (with a fully visible thing beneath it), and the highest joint visibility seen. */
export function endCardGhostFrames(fps: number, logoDelay = 0): { frames: number[]; peak: number; pieces: number[] } {
  const rows = endCardGhostWindow(fps, logoDelay)
  const frames: number[] = []
  const pieces = new Set<number>()
  let peak = 0
  for (const r of rows) {
    const m = Math.max(...r.pieces)
    peak = Math.max(peak, m)
    if (m >= GHOST_VISIBLE) { frames.push(r.frame); r.pieces.forEach((p, i) => { if (p >= GHOST_VISIBLE) pieces.add(i) }) }
  }
  return { frames, peak, pieces: [...pieces] }
}

/** The smallest logo delay (frames) after which no piece reaches the ghost visibility at any frame, or null when no delay within the limit does. */
export function endCardLogoDelayFor(fps: number): number | null {
  for (let d = 0; d <= MAX_END_CARD_LOGO_DELAY; d++) if (endCardGhostFrames(fps, d).frames.length === 0) return d
  return null
}

/**
 * The contact details as rows of text. Phone and website sit on one row joined by a middle dot when that row fits; when it would
 * not (a 9:16 card), each goes on its own row with no dot, so a separator can never be left hanging at the end of a line.
 * Width is estimated from the character count (semibold sans: about 0.58 em per character plus the letter spacing).
 */
export function contactRows(parts: Array<string | null | undefined>, availablePx: number, fontPx: number, separator = '   ·   '): string[] {
  const items = parts.map((p) => (p ?? '').trim()).filter(Boolean)
  if (items.length <= 1) return items
  const joined = items.join(separator)
  const estimated = joined.length * fontPx * 0.6
  return estimated <= availablePx ? [joined] : items
}
