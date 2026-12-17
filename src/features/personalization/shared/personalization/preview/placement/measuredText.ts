/**
 * Measured text, for the layout quality check. The placement engine sizes a text box from an ESTIMATE (characters x a width ratio x the font's width
 * factor). In the browser the real text can be measured with Remotion Layout Utils; this module turns those measurements into the two facts the check
 * needs, and is pure (the measuring function is passed in) so it can be tested without a browser.
 *
 * It only feeds the CHECK. It never changes how the text is sized or drawn, so the preview and the export keep using the one shared composition.
 */
export interface MeasuredText {
  /** Lines the text takes when wrapped into the layer's box width (1 for a single-line layer). */
  lines: number
  /** The width of the widest explicit line on one line, in pixels. */
  naturalWidthPx: number
}

/**
 * Greedy word wrap of `text` into `boxWidthPx`, the way the browser wraps it (a word wider than the box breaks onto its own lines, like
 * `overflow-wrap: break-word`). `measure` returns the width of a string in pixels. `wrap: false` is a single-line layer: no wrapping, one line per
 * explicit line break.
 */
export function measureWrappedText(text: string, boxWidthPx: number, measure: (s: string) => number, wrap = true): MeasuredText | null {
  const paragraphs = String(text ?? '').split(/\r?\n/)
  if (paragraphs.every((p) => p.trim() === '')) return null
  let lines = 0
  let widest = 0
  const space = measure(' ')
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean)
    if (words.length === 0) { lines += 1; continue }
    widest = Math.max(widest, measure(words.join(' ')))
    if (!wrap) { lines += 1; continue }
    let cur = 0
    let used = 0
    for (const w of words) {
      const ww = measure(w)
      if (used === 0) {
        // The first word on a line: a very long word breaks over several lines.
        const extra = boxWidthPx > 0 ? Math.max(0, Math.ceil(ww / boxWidthPx) - 1) : 0
        lines += 1 + extra
        cur = extra > 0 ? ww - extra * boxWidthPx : ww
        used = 1
      } else if (cur + space + ww <= boxWidthPx) {
        cur += space + ww
        used += 1
      } else {
        const extra = boxWidthPx > 0 ? Math.max(0, Math.ceil(ww / boxWidthPx) - 1) : 0
        lines += 1 + extra
        cur = extra > 0 ? ww - extra * boxWidthPx : ww
        used = 1
      }
    }
  }
  return { lines: Math.max(1, lines), naturalWidthPx: widest }
}

/** A single-line layer that runs wider than this share of the video's width is reported as running off the frame. */
export const MAX_SINGLE_LINE_SHARE = 0.96
