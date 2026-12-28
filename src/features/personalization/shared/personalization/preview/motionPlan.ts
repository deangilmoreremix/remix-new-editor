/** Which units a staggered text is made of and each one's index among the animated units. Pure, shared by the renderer and the tests. */
import { countUnits, splitUnits, type TextUnit } from './textUnits'
import type { MotionStagger } from './motionFx'

export interface PlannedUnit extends TextUnit {
  /** Index among the animated (non-space) units of the whole text; -1 for spaces. */
  index: number
}
export interface StaggerPlan { lines: { units: PlannedUnit[] }[]; count: number }

export function staggerPlan(lines: readonly string[], mode: Exclude<MotionStagger, 'none'>): StaggerPlan {
  let next = 0
  const out = lines.map((line) => {
    // `line` mode animates each whole row; an empty row is one non-animated gap.
    const base: TextUnit[] = mode === 'line' ? (line ? [{ text: line, space: false }] : []) : splitUnits(line, mode)
    return { units: base.map((u): PlannedUnit => ({ ...u, index: u.space ? -1 : next++ })) }
  })
  const count = out.reduce((n, l) => n + countUnits(l.units), 0)
  return { lines: out, count }
}
