import type { FrameWord } from '../captions/studioLayout'
import { analyzeRuns, pieceStarts, visualWordOrder, type RunAnalysis } from './OutlineStrokeUnderlay'

export interface OverridePlacement { words: FrameWord[]; analysis: RunAnalysis; starts: number[]; /** Per word: it holds a forced character, so it is written against the whole page (the others keep their own per-word drawing). */ forcedWord: boolean[] }

/**
 * Studio captions place every word on its own (a paragraph per word), so a forced direction (LRO / RLO) typed into the text reaches neither the letters of the words
 * after it nor the order of the words on the line. When the page holds an override that forces something, the words of each line are put in the order the browser would
 * show them in one paragraph (rule L2 over words, the controls still open at a wrapped line's start carried), keeping the line's left and right edge, and `analysis` /
 * `starts` let each word be written with `realRuns` against the whole page. Returns null for every other page, which keeps its layout exactly as it was.
 */
export function placeForOverrides(words: readonly FrameWord[], lineH: number): OverridePlacement | null {
  const texts = words.map((w) => w.text)
  if (!texts.some((t) => /[\u202D\u202E]/.test(t))) return null
  const rtl = words[0]?.rtl ?? false
  const analysis = analyzeRuns(texts.join(' '), rtl)
  if (!analysis.open) return null
  const starts = pieceStarts(texts)
  const lines: number[][] = []
  words.forEach((w, i) => {
    const last = lines[lines.length - 1]
    if (last && Math.abs(w.cy - words[last[last.length - 1]].cy) <= lineH * 0.5) last.push(i)
    else lines.push([i])
  })
  const out = words.slice()
  for (const idx of lines) {
    if (idx.length < 2) continue
    const carry = analysis.open[starts[idx[0]]] ?? ''
    const order = visualWordOrder(idx.map((i) => texts[i]), rtl, carry, true)
    const left = Math.min(...idx.map((i) => words[i].cx - words[i].width / 2))
    const right = Math.max(...idx.map((i) => words[i].cx + words[i].width / 2))
    const gap = (right - left - idx.reduce((n, i) => n + words[i].width, 0)) / (idx.length - 1)
    let cursor = left
    for (const k of order) {
      if (k < 0) { cursor += gap; continue }
      const i = idx[k]
      out[i] = { ...words[i], cx: cursor + words[i].width / 2 }
      cursor += words[i].width
    }
  }
  const forcedWord = texts.map((t, i) => { const n = [...t].filter((c) => !/[\s\u200e\u200f\u061c\u2066-\u2069]/.test(c)).length; return (analysis.forced ?? []).slice(starts[i], starts[i] + n).some(Boolean) })
  return { words: out, analysis, starts, forcedWord }
}
