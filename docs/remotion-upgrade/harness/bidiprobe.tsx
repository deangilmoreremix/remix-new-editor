/**
 * Probe (final15): is the exporter-side rewrite of a paragraph (`analyzeRuns` + `realRuns`: a mirrored character written as its counterpart in a left-to-right isolate)
 * the same picture the browser draws for the ORIGINAL text? Row 3k is the original string, row 3k+1 the rewritten one, row 3k+2 the rewritten one with every mirror decision inverted; bidiprobe.mjs screenshots both and compares pixels.
 * Any difference means a character was mirrored (or not) differently from the browser's bidi algorithm.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { analyzeRuns, mirrorOf, pieceStarts, realRuns, visualWordOrder } from '../../../src/features/personalization/shared/personalization/preview/OutlineStrokeUnderlay'
import { staggerPlan } from '../../../src/features/personalization/shared/personalization/preview/motionPlan'
import { forcedKerningMargins, hostMeasure } from '../../../src/features/personalization/shared/personalization/preview/unitKerning'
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
/**
 * final27: the structures the product really draws, not the whole-line rewrite: caption cue ('words': one span per word, natural wrapping), headline word entrance ('rowwords':
 * the browser's own lines as rows, one span per word, the open override carried to each row), per-character / per-unit stagger ('rowunits': one span per unit) and studio
 * captions ('studio': every word placed on its own, the words of the line put in `visualWordOrder`). Row 0 is always the browser drawing the original string.
 */
function structured(t: { text: string; rtl?: boolean; wrap?: number; mode?: string }, rtl: boolean, a: ReturnType<typeof analyzeRuns>): React.ReactNode {
  const mode = t.mode as string
  const wordsAll = t.text.split(/\s+/).filter(Boolean)
  if (mode === 'words') {
    const starts = pieceStarts(wordsAll)
    return wordsAll.map((wd, i) => <React.Fragment key={i}>{i > 0 ? ' ' : null}<span>{realRuns(wd, starts[i], a)}</span></React.Fragment>)
  }
  if (mode === 'studio') {
    // the product: a word holding a forced character is written against the page, every other word on its own (left to right) as before
    const starts = pieceStarts(wordsAll)
    const order = visualWordOrder(wordsAll, rtl, '', true)
    const forcedWord = wordsAll.map((wd, i) => { const n = [...wd].filter((c) => !/[\s\u200e\u200f\u061c\u2066-\u2069]/.test(c)).length; return (a.forced ?? []).slice(starts[i], starts[i] + n).some(Boolean) })
    return order.map((k, n) => (k < 0 ? ' ' : <span key={n} style={{ display: 'inline-block', direction: 'ltr', unicodeBidi: 'isolate' }}>{forcedWord[k] ? realRuns(wordsAll[k], starts[k], a) : realRuns(wordsAll[k], 0, analyzeRuns(wordsAll[k], false))}</span>))
  }
  const dir = rtl ? 'rtl' : 'ltr'
  const lines = t.wrap ? wrapLines(t.text, t.wrap, dir) : [t.text]
  const all = lines.flatMap((l) => l.split(/\s+/).filter(Boolean))
  const wStarts = pieceStarts(all)
  const unitTexts = mode === 'rowunits' ? lines.flatMap((l) => staggerPlan([l], 'char').lines[0].units.filter((u) => !u.space).map((u) => u.text)) : []
  const uStarts = pieceStarts(unitTexts)
  let wi = 0
  let ui = 0
  return lines.map((l, k) => {
    const ws = l.split(/\s+/).filter(Boolean)
    const first = wi
    const open = mode === 'rowwords' ? a.open?.[wStarts[first]] ?? '' : a.open?.[uStarts[ui]] ?? ''
    let kids: React.ReactNode
    if (mode === 'rowwords') kids = ws.map((wd, i) => <React.Fragment key={i}>{i > 0 ? ' ' : null}<span>{realRuns(wd, wStarts[wi++], a)}</span></React.Fragment>)
    else {
      // final30: what MotionText does for plain units inside a forced-direction run: the kerning pair the per-character spans lose is given back as a left margin
      const units = staggerPlan([l], 'char').lines[0].units
      const first = ui
      const measure = hostMeasure({ fontFamily: "'Noto Sans','Noto Sans Arabic','Noto Sans Hebrew',sans-serif", fontWeight: 600 }, 36)
      const kern = measure && a.forced ? forcedKerningMargins(units, (n) => a.forced?.[uStarts[first + n] ?? -1], measure) : null
      kids = units.map((u, i) => (u.space ? <React.Fragment key={i}>{u.text}</React.Fragment> : <span key={i} style={kern?.[i] ? { marginLeft: kern[i] } : undefined}>{realRuns(u.text, uStarts[ui++], a)}</span>)); wi += ws.length
    }
    return <div key={k} style={{ whiteSpace: 'pre' }}>{open}{kids}</div>
  })
}
w.__render = (texts: Array<{ text: string; rtl?: boolean; wrap?: number; mode?: string }>) => new Promise<void>((resolve) => {
  const root = document.getElementById('root')!
  root.innerHTML = ''
  const el = document.createElement('div'); root.appendChild(el)
  createRoot(el).render(<>{texts.map((t, i) => {
    const rtl = t.rtl ?? isRtlText(t.text)
    const dir = rtl ? 'rtl' : 'ltr'
    if (t.mode) {
      const wrapStyle: React.CSSProperties = { direction: dir, ...(t.wrap ? { width: t.wrap, whiteSpace: 'normal', height: 'auto', lineHeight: '50px' } : { whiteSpace: 'pre' }) }
      // the analysis the product makes: the paragraph (rows joined by a space), or the units' text for per-unit stagger
      const mk = (flip: boolean) => {
        let paragraph = t.text
        if (t.wrap && (t.mode === 'rowwords' || t.mode === 'rowunits')) paragraph = wrapLines(t.text, t.wrap, dir).join(' ')
        return flip ? flipped(paragraph, rtl) : analyzeRuns(paragraph, rtl)
      }
      return <React.Fragment key={i}>
        <div className="row" data-k={i} dir={dir} style={wrapStyle}>{t.text}</div>
        {/* studio captions place the words themselves, left to right, in the visual order: the same line, anchored at the paragraph's own edge */}
        <div className="row" data-k={i} dir={t.mode === 'studio' ? 'ltr' : dir} style={t.mode === 'studio' ? { ...wrapStyle, direction: 'ltr', textAlign: rtl ? 'right' : 'left' } : wrapStyle}>{structured(t, rtl, mk(false))}</div>
        <div className="row" data-k={i} dir={t.mode === 'studio' ? 'ltr' : dir} style={t.mode === 'studio' ? { ...wrapStyle, direction: 'ltr', textAlign: rtl ? 'right' : 'left' } : wrapStyle}>{structured(t, rtl, mk(true))}</div>
      </React.Fragment>
    }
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
