/**
 * Kerning for text drawn in separate boxes (per-word / per-character entrance).
 *
 * Every unit is an inline-block, and a browser shapes an atomic box on its own: the kerning pair across its edge (the "av" of "Save", the
 * letter-space pair of "y " ) is lost, so the row comes out a little wider than the same text drawn as one run, and the glyphs sit 1 to 3 px off.
 * The layout engine measured the whole row WITH kerning, so the units are given the difference as a left margin: unit i is moved by
 * `shaped(prefix + unit) - shaped(unit)` minus the natural offset (kerning at its left edge, spaces included), accumulated, so each unit starts
 * exactly where it starts in the one-run text.
 */
import { remotionMeasurer, type TextFont } from './textLayout'
import { spacingEm, strongClass } from './OutlineStrokeUnderlay'
import type React from 'react'

export type UnitMeasure = (text: string) => number | null

/** The font a block is drawn with, from its style (the same read `unitWidth` uses). */
export function hostFont(host: React.CSSProperties, sizePx: number): TextFont {
  return { family: String(host.fontFamily ?? 'sans-serif'), weight: Number(host.fontWeight ?? 400), style: host.fontStyle === 'italic' ? 'italic' : 'normal', letterSpacingEm: spacingEm(host.letterSpacing, sizePx) }
}

/**
 * Left margin in px for each unit of one row (`space` units are plain text and take none; their pair is folded into the next unit's margin).
 * Margins are rounded to 0.01 px. Returns zeros where nothing can be measured (no layout engine).
 */
export function unitKerningMargins(units: ReadonlyArray<{ text: string; space?: boolean }>, measure: UnitMeasure): number[] {
  const out: number[] = units.map(() => 0)
  let prefix = ''
  let natural = 0
  let applied = 0
  units.forEach((u, i) => {
    const own = measure(u.text)
    const shapedAfter = measure(prefix + u.text)
    if (own === null || shapedAfter === null) { prefix += u.text; return }
    if (!u.space) {
      // Where the unit's left edge is in the one-run text (the shaped row up to and including it, minus the unit itself: the kerning pair across its left edge is in there),
      // minus where it lands now (units and spaces measured one by one, plus margins already given).
      const want = shapedAfter - own - (natural + applied)
      const m = Math.round(want * 100) / 100
      if (Math.abs(m) >= 0.01) { out[i] = m; applied += m }
    }
    natural += own
    prefix += u.text
  })
  return out
}

/** The measurement a block is drawn with, or null where there is no layout engine. */
export function hostMeasure(host: React.CSSProperties | undefined, sizePx: number): UnitMeasure | null {
  if (!host) return null
  const font = hostFont(host, sizePx)
  return (text) => remotionMeasurer(text, font, sizePx)
}

/**
 * The same for a row of plain inline units that holds a forced direction (LRO / RLO). A run the override forces keeps one direction, so its units sit
 * next to each other in a known order: left to right as typed for 'L', reversed for 'R'. The margin is worked out over each such run in the order it is DRAWN
 * (the pair kerned is the visual neighbour), and is a physical left margin either way. Units outside a forced run are left alone.
 * `dirOf(k)` is the forced direction of the k-th non-space unit.
 */
export function forcedKerningMargins(units: ReadonlyArray<{ text: string; space?: boolean }>, dirOf: (k: number) => 'L' | 'R' | null | undefined, measure: UnitMeasure): number[] {
  const out: number[] = units.map(() => 0)
  let k = 0
  let run: number[] = []
  let dir: 'L' | 'R' | null = null
  const flush = () => {
    // A run's trailing spaces are not between two forced units: leave them out.
    while (run.length && units[run[run.length - 1]].space) run.pop()
    if (run.length > 1) {
      const order = dir === 'R' ? [...run].reverse() : run
      const m = unitKerningMargins(order.map((i) => units[i]), measure)
      order.forEach((i, j) => { out[i] = m[j] })
    }
    run = []; dir = null
  }
  units.forEach((u, i) => {
    if (u.space) { if (dir) run.push(i); return }
    const d = dirOf(k++) ?? null
    if (d !== dir) flush()
    if (d) { dir = d; run.push(i) }
  })
  flush()
  return out
}

/**
 * Does this plain inline unit read left to right inside a right-to-left block? (a Latin letter or a digit, not under a right-to-left override.)
 * The exporter draws each unit as a token aligned to the side of the block's `direction`: a left-to-right glyph in a right-to-left span is anchored
 * at its right edge, but the browser's box for it is narrower by the kerning pair with its right neighbour, so the glyph lands that far to the left.
 * Marking such a unit `direction: ltr` (no `unicode-bidi`, so the browser's ordering does not change at all) has the exporter anchor it at its left edge.
 */
export function readsLeftToRight(unitText: string, forced: 'L' | 'R' | null | undefined): boolean {
  if (forced === 'R') return false
  const chars = [...unitText].filter((c) => !/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069\s]/.test(c))
  if (!chars.length) return false
  if (forced === 'L') return true
  return chars.every((c) => /[0-9]/.test(c) || strongClass(c) === 'L')
}
