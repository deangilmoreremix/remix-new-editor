/**
 * Probe (final15): is the exporter-side rewrite of a paragraph (`analyzeRuns` + `realRuns`: a mirrored character written as its counterpart in a left-to-right isolate)
 * the same picture the browser draws for the ORIGINAL text? Row 3k is the original string, row 3k+1 the rewritten one, row 3k+2 the rewritten one with every mirror decision inverted; bidiprobe.mjs screenshots both and compares pixels.
 * Any difference means a character was mirrored (or not) differently from the browser's bidi algorithm.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { analyzeRuns, mirrorOf, pieceStarts, realRuns } from '../../../src/features/personalization/shared/personalization/preview/OutlineStrokeUnderlay'
import { isRtlText } from '../../../src/features/personalization/shared/personalization/preview/textLayout'

/** The same analysis with every mirrored character's decision inverted: what the export would draw if each decision were wrong (the yardstick for sub-pixel residue). */
const isMirrored = (ch: string): boolean => mirrorOf(ch) !== undefined
function flipped(text: string, rtl: boolean) {
  const a = analyzeRuns(text, rtl)
  let n = 0
  const swap = a.swap.slice()
  for (const ch of text) { if (/[\s\u200e\u200f\u061c\u2066-\u2069]/.test(ch)) continue; if (isMirrored(ch)) swap[n] = !swap[n]; n++ }
  return { ...a, swap }
}
/**
 * The paragraph as the EXPORTER sees it: it never mirrors, so every mirrored character is drawn as it is written. A character the analysis says is at an odd level is written
 * as its counterpart (`realRuns`); one at an even level is written as itself inside a left-to-right isolate (the browser cannot mirror it there). Without this second branch
 * the probe could not catch an even-level decision that is wrong, because plain text is mirrored by the browser anyway.
 */
function exporterView(text: string, a: ReturnType<typeof analyzeRuns>, offset = 0, carry = false): React.ReactNode {
  const out: React.ReactNode[] = []
  let seg = ''
  let segStart = offset
  let n = offset
  const flush = () => { if (seg) out.push(<React.Fragment key={out.length}>{realRuns(seg, segStart, a)}</React.Fragment>); seg = '' }
  for (const ch of text) {
    if (/[\s\u200e\u200f\u061c\u2066-\u2069]/.test(ch)) { seg += ch; continue }
    if (isMirrored(ch) && !a.swap[n]) {
      flush()
      out.push(<React.Fragment key={out.length}>{'\u200e'}<span style={{ unicodeBidi: 'isolate', direction: 'ltr' }}>{ch}</span>{'\u200e'}</React.Fragment>)
      n++; segStart = n
      continue
    }
    if (!seg) segStart = n
    seg += ch; n++
  }
  flush()
  // A wrapped line starts with the controls still open from the lines before it (what the product does for its layout lines).
  return <>{carry ? a.open?.[offset] ?? '' : ''}{out}</>
}
/**
 * Where the browser itself breaks a paragraph at a fixed width: the words are measured in inline spans, grouped by their line, and joined back (a wrapped line is a run of the logical text).
 * A case with `wrap` is drawn at that width with natural wrapping, so an override opened on one line really holds on the next, and the rewrite draws the same lines as separate rows.
 */
function wrapLines(text: string, wrap: number, dir: string): string[] {
  const probe = document.createElement('div')
  probe.className = 'row'
  probe.dir = dir
  probe.style.cssText = `direction:${dir};width:${wrap}px;white-space:normal;height:auto;line-height:50px;position:absolute;left:0;top:0;visibility:hidden`
  const tokens = text.split(' ')
  tokens.forEach((t, i) => { if (i) probe.appendChild(document.createTextNode(' ')); const sp = document.createElement('span'); sp.textContent = t; probe.appendChild(sp) })
  document.body.appendChild(probe)
  const spans = [...probe.querySelectorAll('span')]
  const lines: string[][] = []
  let top = -1
  spans.forEach((sp, i) => { const t = Math.round(sp.getBoundingClientRect().top); if (t !== top) { lines.push([]); top = t } lines[lines.length - 1].push(tokens[i]) })
  probe.remove()
  return lines.map((l) => l.join(' '))
}
const w = window as unknown as Record<string, unknown>
w.__lines = [] as string[][]
w.__render = (texts: Array<{ text: string; rtl?: boolean; wrap?: number }>) => new Promise<void>((resolve) => {
  const root = document.getElementById('root')!
  root.innerHTML = ''
  const el = document.createElement('div'); root.appendChild(el)
  createRoot(el).render(<>{texts.map((t, i) => {
    const rtl = t.rtl ?? isRtlText(t.text)
    const dir = rtl ? 'rtl' : 'ltr'
    if (t.wrap) {
      const lines = wrapLines(t.text, t.wrap, dir)
      ;(w.__lines as string[][])[i] = lines
      const starts = pieceStarts(lines)
      const wrapStyle: React.CSSProperties = { direction: dir, width: t.wrap, whiteSpace: 'normal', height: 'auto', lineHeight: '50px' }
      const rows = (a: ReturnType<typeof analyzeRuns>) => lines.map((l, k) => <div key={k} style={{ whiteSpace: 'pre' }}>{exporterView(l, a, starts[k], true)}</div>)
      return <React.Fragment key={i}>
        <div className="row" data-k={i} dir={dir} style={wrapStyle}>{t.text}</div>
        <div className="row" data-k={i} dir={dir} style={wrapStyle}>{rows(analyzeRuns(lines.join(' '), rtl))}</div>
        <div className="row" data-k={i} dir={dir} style={wrapStyle}>{rows(flipped(lines.join(' '), rtl))}</div>
      </React.Fragment>
    }
    return <React.Fragment key={i}>
      <div className="row" data-k={i} dir={dir} style={{ direction: dir }}>{t.text}</div>
      <div className="row" data-k={i} dir={dir} style={{ direction: dir }}>{exporterView(t.text, analyzeRuns(t.text, rtl))}</div>
      <div className="row" data-k={i} dir={dir} style={{ direction: dir }}>{exporterView(t.text, flipped(t.text, rtl))}</div>
    </React.Fragment>
  })}</>)
  setTimeout(resolve, 600)
})
w.__ready = true
