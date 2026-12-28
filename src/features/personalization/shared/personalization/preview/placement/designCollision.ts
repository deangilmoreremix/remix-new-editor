/**
 * Collisions INSIDE designs and scenes.
 *
 * A design (a lower third, an animated card, a scene) draws its own text and pictures, so the placement checks, which work from
 * layer boxes, skip it. What a design really draws is only known from the rendered page, so this module works from MEASURED
 * rectangles: the line boxes of every text node in the preview stage (DOM Range rectangles, the approach `harness/audit.tsx`
 * uses), grouped by what drew them (a design, or an ordinary overlay layer).
 *
 * It reports; it never moves anything. A design's internals are the design's own, so the issue carries a suggested fix for the
 * customer (move their own text layer, shorten the text, choose another design or shape) and `fixable: false`.
 *
 * Limits (stated in the product text too): only the frames the preview has shown can be measured, and text that is faded out
 * (opacity under 0.4) at that moment is not counted.
 */
import type { QualityIssue } from './types'

export interface MeasuredRect { left: number; top: number; right: number; bottom: number }

/** One drawn piece of text (or picture), in composition pixels. */
export interface MeasuredItem {
  kind: 'design-text' | 'overlay-text' | 'picture'
  /** The design that drew it (design id), '' for ordinary overlay layers. */
  owner: string
  /** Unique per DOM text node / picture, so two lines of one paragraph never collide with each other. */
  nodeId: number
  text: string
  rects: MeasuredRect[]
  /** A piece of the branded end card, measured only while the card is fading in (the cross-dissolve): it ghosts over what lies beneath it. */
  endCard?: boolean
  /** How visible it is on screen at the moment it was measured, 0..1 (own opacity, times what the end card lets through for things beneath it). */
  visibility?: number
}

export interface DesignCollision {
  designId: string
  a: MeasuredItem
  b: MeasuredItem
  /** Intersection area over the smaller rectangle, 0..1. */
  ratio: number
}

/** Share of the smaller line box that must be covered before it counts (line boxes include leading, so touching lines are not a collision). */
export const DESIGN_COLLISION_RATIO = 0.12
/** Line boxes are shrunk by this share of their height at top and bottom before comparing (leading is not ink). */
const INK_TRIM = 0.14
const MIN_OVERLAP_PX = 2

function trimmed(r: MeasuredRect): MeasuredRect {
  const h = r.bottom - r.top
  return { left: r.left, right: r.right, top: r.top + h * INK_TRIM, bottom: r.bottom - h * INK_TRIM }
}

function overlap(a: MeasuredRect, b: MeasuredRect): { ratio: number; w: number; h: number } {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left)
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
  if (w <= 0 || h <= 0) return { ratio: 0, w: 0, h: 0 }
  const smaller = Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top))
  return { ratio: smaller > 0 ? (w * h) / smaller : 0, w, h }
}

/**
 * Pairs that collide where one side is text a design drew. Two ordinary overlay layers are the existing `overlay-collision`
 * check's business and are not repeated here; two pieces of one design, a design and an ordinary layer, or two different designs are.
 */
export function findDesignCollisions(items: readonly MeasuredItem[], ratio = DESIGN_COLLISION_RATIO): DesignCollision[] {
  const out: DesignCollision[] = []
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i]
      const b = items[j]
      // The end card's cross-dissolve: a piece of the card against what lies beneath it. Both are partly seen at once, so the pair counts when BOTH are
      // at least JOINT_VISIBLE visible (the same moment); the beneath item is a customer's own text or picture (a layer that can be moved).
      if (a.endCard || b.endCard) {
        if (a.endCard && b.endCard) continue
        const beneath = a.endCard ? b : a
        const piece = a.endCard ? a : b
        // What the customer placed (a layer's text or picture) and the TEXT a design draws are judged; a design's own pictures sit behind its text on purpose.
        // Neither can be left alone, but they are corrected differently: a layer is moved clear, a design's text cannot be, so the card's logo enters later (see endCardFix).
        if (beneath.owner && beneath.kind !== 'design-text') continue
        if (Math.min(beneath.visibility ?? 1, piece.visibility ?? 1) < JOINT_VISIBLE) continue
        let jbest = 0
        for (const ra of beneath.rects) {
          for (const rb of piece.rects) {
            const o = overlap(beneath.kind === 'picture' ? ra : trimmed(ra), piece.kind === 'picture' ? rb : trimmed(rb))
            if (o.w >= MIN_OVERLAP_PX && o.h >= MIN_OVERLAP_PX && o.ratio > jbest) jbest = o.ratio
          }
        }
        if (jbest >= ratio) out.push({ designId: beneath.owner, a: beneath, b: piece, ratio: jbest })
        continue
      }
      // Faded-out things (under MIN_VISIBLE) are not judged against each other.
      if ((a.visibility ?? 1) < MIN_VISIBLE || (b.visibility ?? 1) < MIN_VISIBLE) continue
      // Only text a design drew can collide here: with other text (a design's or an ordinary layer's) or with an ordinary picture such as the logo.
      // A design's own pictures sit behind its own text on purpose and are not judged.
      if (a.kind !== 'design-text' && b.kind !== 'design-text') continue
      const other = a.kind === 'design-text' ? b : a
      if (other.kind === 'picture' && other.owner) continue
      if (a.nodeId === b.nodeId) continue
      // One design drawing the same words again (glitch / echo / brush copies) or a word split into per-letter spans is the design's own effect, not a collision.
      if (a.owner && a.owner === b.owner && (sameWords(a.text, b.text) || a.text.length <= 2 || b.text.length <= 2)) continue
      let best = 0
      for (const ra of a.rects) {
        for (const rb of b.rects) {
          const o = overlap(a.kind === 'picture' ? ra : trimmed(ra), b.kind === 'picture' ? rb : trimmed(rb))
          if (o.w >= MIN_OVERLAP_PX && o.h >= MIN_OVERLAP_PX && o.ratio > best) best = o.ratio
        }
      }
      if (best >= ratio) out.push({ designId: a.owner || b.owner, a, b, ratio: best })
    }
  }
  return out
}

const sameWords = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase()
const clip = (s: string) => (s.length > 40 ? `${s.slice(0, 37)}…` : s)

/** Stable identity of a collision across measurements (the same two things colliding again is one issue). */
export function collisionKey(c: DesignCollision): string {
  return [c.designId, c.a.owner, clip(c.a.text), c.b.owner, clip(c.b.text)].sort().join('|')
}

/** Quality issues for measured collisions. `layerIdForText` ties an ordinary layer's text to its layer so "Show" can select it. */
export function designCollisionIssues(
  collisions: readonly DesignCollision[],
  options: {
    designName?: (designId: string) => string
    layerIdForText?: (text: string, item?: MeasuredItem) => string | undefined
    /**
     * Frames the end card's logo can be held back so that nothing ghosts at any frame (`endCardLogoDelayFor`); null when no delay within the limit does. Used for a
     * ghost that cannot be fixed by moving a layer: text a design draws, or a layer no move clears. Only a picture of the card (its logo) is fixed this way.
     */
    logoDelay?: number | null
    atSeconds?: number
    /** The move of the customer's layer that clears this collision, if one fits (see designCollisionFix.ts). */
    planFor?: (collision: DesignCollision, layerId: string) => import('./designCollisionFix').DesignCollisionMove | null | undefined
  } = {},
): QualityIssue[] {
  const issues: QualityIssue[] = []
  const seen = new Set<string>()
  for (const c of collisions) {
    const key = collisionKey(c)
    if (seen.has(key)) continue
    seen.add(key)
    const name = options.designName?.(c.designId) ?? c.designId
    const desc = (m: MeasuredItem) => (m.kind === 'picture' ? 'a picture' : `“${clip(m.text)}”`)
    const cardPiece = c.a.endCard ? c.a : c.b.endCard ? c.b : undefined
    if (cardPiece) {
      // Cross-dissolve: the card's piece against what is beneath it. A customer's layer can be moved clear; a design's own text cannot.
      const beneath = cardPiece === c.a ? c.b : c.a
      const layerId = !beneath.owner ? options.layerIdForText?.(beneath.text, beneath) : undefined
      const move = layerId ? options.planFor?.(c, layerId) ?? undefined : undefined
      // No move clears it (or it is a design's own text, which cannot be moved): the card's logo can enter a few frames later, after what is beneath has faded out.
      const logoDelay = !move && cardPiece.kind === 'picture' && typeof options.logoDelay === 'number' && options.logoDelay > 0 ? options.logoDelay : undefined
      const whose = beneath.owner ? `the design “${options.designName?.(beneath.owner) ?? beneath.owner}” draws ${desc(beneath)}, which` : `${desc(beneath)}`
      issues.push({
        code: 'design-collision',
        severity: 'adjust',
        ...(layerId ? { layerId } : {}),
        ...(typeof options.atSeconds === 'number' ? { tStart: options.atSeconds, tEnd: options.atSeconds } : {}),
        fixable: false,
        ...(move ? { move } : {}),
        ...(logoDelay ? { endCardFix: { logoDelay } } : {}),
        message: `While the end card fades in, ${beneath.owner ? whose : `${whose}`} still shows through ${desc(cardPiece)} (${Math.round(c.ratio * 100)}% of the smaller line, both at least ${Math.round(JOINT_VISIBLE * 100)}% visible). ${logoDelay ? `The end card's logo can enter ${logoDelay} frame${logoDelay === 1 ? '' : 's'} later, after it has faded out.` : layerId ? 'Move your layer away from the end card text, or shorten it.' : beneath.owner ? 'Choose another design, or turn the end card off.' : 'Move it away from the end card text, or shorten it.'}`,
      })
      continue
    }
    const other = c.a.owner ? c.b : c.a
    const own = c.a.owner ? c.a : c.b
    const sameDesign = c.a.owner && c.a.owner === c.b.owner
    const layerId = !other.owner ? options.layerIdForText?.(other.text, other) : undefined
    const move = layerId ? options.planFor?.(c, layerId) ?? undefined : undefined
    issues.push({
      code: 'design-collision',
      severity: 'adjust',
      ...(layerId ? { layerId } : {}),
      ...(typeof options.atSeconds === 'number' ? { tStart: options.atSeconds, tEnd: options.atSeconds } : {}),
      fixable: false,
      ...(move ? { move } : {}),
      message: sameDesign
        ? `Inside the design “${name}”, ${desc(c.a)} overlaps ${desc(c.b)} (${Math.round(c.ratio * 100)}% of the smaller line). Shorten the text or choose another design or video shape.`
        : `The design “${name}” draws ${desc(own)} where ${desc(other)} sits (${Math.round(c.ratio * 100)}% of the smaller line). Move your layer away from the design, shorten the text, or choose another design.`,
    })
  }
  return issues
}

// ── measuring the rendered stage ────────────────────────────────────────────

const DESIGN_ATTR = 'data-remotion-design-id'
/** Anything less visible than this (own opacity, times what the end card still lets through) is not counted. */
export const MIN_VISIBLE = 0.4
/** During the end card's fade-in, a piece of the card and a thing beneath it count as colliding when BOTH are at least this visible at the same moment. */
export const JOINT_VISIBLE = 0.3
/** Above this card opacity the card is the opaque cover again: nothing beneath is seen, so no card piece is measured as a ghost. */
const CARD_SETTLED = 0.9

function effectiveOpacity(node: Element, stop: Element): number {
  let o = 1
  for (let e: Element | null = node; e && e !== stop.parentElement; e = e.parentElement) {
    const cs = getComputedStyle(e)
    if (cs.display === 'none' || cs.visibility === 'hidden') return 0
    const v = parseFloat(cs.opacity)
    if (Number.isFinite(v)) o *= v
  }
  return o
}

/**
 * Reads every visible text node and picture inside the preview `stage` (the element whose width is the composition scaled down), in
 * composition pixels. Elements inside `[data-remotion-design-id]` are attributed to that design; anything else is an ordinary overlay.
 * Faded-out text (visible opacity under 0.4, which includes what an end card fading in still lets through), the footage itself (a picture covering most of the frame) and the editor's own
 * handles (`aria-label^="Move "`) are skipped.
 */
export function measureStageItems(stage: HTMLElement, compWidth: number, compHeight: number): MeasuredItem[] {
  const frame = stage.getBoundingClientRect()
  if (!frame.width || !frame.height) return []
  const k = compWidth / frame.width
  const rel = (r: DOMRect | DOMRectReadOnly): MeasuredRect => ({ left: (r.left - frame.left) * k, right: (r.right - frame.left) * k, top: (r.top - frame.top) * k, bottom: (r.bottom - frame.top) * k })
  const items: MeasuredItem[] = []
  let nodeId = 0
  // The branded end card is an opaque cover drawn above every layer and design once it has faded in: whatever lies beneath it is not visible, so it cannot
  // collide with anything the card shows. (Text a design drew under the card was measured as colliding with the card's own logo / website / call to action.)
  // While the card fades in it is a cross-dissolve: what lies beneath it is seen at (1 - card opacity) of its own opacity. So the same visibility rule
  // (MIN_VISIBLE) applies to what is really on screen at that time, not a fixed "covered at 90%" switch: at card 0.5 a beneath item shows at 50%, at 0.7 at 30% (not counted).
  const card = stage.querySelector('[data-pz-end-card]')
  const cardOpacity = card ? effectiveOpacity(card, stage) : 0
  // The card's own pieces are the closing scene's: they are measured only while the card dissolves in, and only as the fixed side of a collision (see JOINT_VISIBLE).
  const inCard = (el: Element): boolean => card !== null && card.contains(el)
  // The cross-dissolve window: the card (and its pieces) are measured only while it is neither absent nor settled.
  const dissolving = card !== null && cardOpacity > 0.02 && cardOpacity < CARD_SETTLED
  // Everything is measured down to JOINT_VISIBLE and tagged with how visible it is; findDesignCollisions applies the stricter limit to ordinary pairs.
  const seenAt = (el: Element): number => (inCard(el) ? (dissolving ? effectiveOpacity(el, stage) : 0) : effectiveOpacity(el, stage) * (1 - cardOpacity))
  const keep = (el: Element): boolean => { const v = seenAt(el); return inCard(el) ? v >= JOINT_VISIBLE : v >= (dissolving ? JOINT_VISIBLE : MIN_VISIBLE) }
  const ownerOf = (el: Element | null): string => el?.closest(`[${DESIGN_ATTR}]`)?.getAttribute(DESIGN_ATTR) ?? ''
  const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? '').trim()
    const parent = n.parentElement
    if (!text || !parent || parent.closest('[aria-label^="Move "]') || parent.closest('script,style')) continue
    if (!keep(parent)) continue
    const range = document.createRange()
    range.selectNodeContents(n)
    if (typeof range.getClientRects !== 'function') continue // an environment without layout (no measuring possible)
    const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1).map(rel)
    if (!rects.length) continue
    const owner = ownerOf(parent)
    items.push({ kind: owner ? 'design-text' : 'overlay-text', owner, nodeId: nodeId++, text, rects, visibility: seenAt(parent), ...(inCard(parent) ? { endCard: true } : {}) })
  }
  for (const img of stage.querySelectorAll('img')) {
    if (img.closest('[aria-label^="Move "]') || !keep(img)) continue
    const r = rel(img.getBoundingClientRect())
    const w = r.right - r.left
    const h = r.bottom - r.top
    if (w < 8 || h < 8 || (w * h) / (compWidth * compHeight) > 0.6) continue // the footage / a full-frame backdrop
    items.push({ kind: 'picture', owner: ownerOf(img), nodeId: nodeId++, text: img.getAttribute('alt') ?? '', rects: [r], visibility: seenAt(img), ...(inCard(img) ? { endCard: true } : {}) })
  }
  return items
}
