/**
 * Step 1 of the fitting chain, run against real audio: speak the line, and when it is longer than its room try the shorter wordings from
 * `shortenCandidates` (mildest first). The first wording that fits on its own is used; when none does, the shortest one is kept (it is
 * strictly shorter and loses nothing protected) and the rest of the chain (trim, speed up, stretch, extend) works on that one.
 * `measure` speaks one wording and reports how long it is; it can carry any extra data (the audio) that the caller needs back.
 */
import { shortenCandidates, keepsProtected } from './shortenLine'

export interface Measured { sec: number; trimmableSec: number }
export interface WordingResult<T extends Measured> { attempt: T; text: string; shortened: boolean; removed: string[]; tried: number; protectedKept: boolean }

export async function chooseWording<T extends Measured>(o: {
  text: string; language: string; keep?: readonly string[]
  /** Room for the line in seconds (what trimming silence can add is counted by the caller's plan, not here). */
  roomSec: number
  measure(text: string): Promise<T>
  /** Most extra wordings to speak (each costs one synthesis). */
  maxTries?: number
  disabled?: boolean
}): Promise<WordingResult<T>> {
  const first = await o.measure(o.text)
  const base: WordingResult<T> = { attempt: first, text: o.text, shortened: false, removed: [], tried: 0, protectedKept: true }
  if (o.disabled || first.sec <= o.roomSec + 1e-3) return base
  const cands = shortenCandidates(o.text, { language: o.language, keep: o.keep }).filter((c) => keepsProtected(o.text, c.text, o.keep))
  let best = base
  for (const c of cands.slice(0, o.maxTries ?? 3)) {
    const a = await o.measure(c.text)
    const r: WordingResult<T> = { attempt: a, text: c.text, shortened: true, removed: c.removed, tried: best.tried + 1, protectedKept: true }
    if (a.sec < best.attempt.sec - 0.02) best = { ...r, tried: r.tried }
    else best = { ...best, tried: best.tried + 1 }
    if (a.sec <= o.roomSec + 1e-3) return { ...r, tried: best.tried }
  }
  return best
}
