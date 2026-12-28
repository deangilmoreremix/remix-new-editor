/**
 * Subtitle files in and out: SRT and WebVTT. Pure text, no Remotion, no browser.
 *
 * Reading is forgiving, because real files are messy: a byte-order mark, Windows (CRLF) or old Mac (CR) line ends, a comma or a period before
 * the milliseconds, one to three millisecond digits, hours left out (WebVTT), cue settings after the end time, `NOTE` / `STYLE` / `REGION`
 * blocks, numbered or named cue ids, speaker and style tags, `{\an8}` positioning codes and HTML entities. WebVTT's inline timestamps
 * (`Hello <00:00:01.500>world`) are kept as exact word times, which is what the word highlight needs.
 *
 * Writing WebVTT with word times uses the same inline timestamps, so a file written here reads back with the same words and times.
 */
import type { CaptionCue, CaptionWordTiming } from '../preview/captions'

const TS = String.raw`(?:\d+:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?`
const TIME_RE = /^(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/
const INLINE_TS = new RegExp(String.raw`<(${TS})>`, 'g')

/** Seconds for `00:01:02,345`, `01:02.345`, `1:02` ... or null when it is not a time. */
export function parseSubtitleTime(raw: string): number | null {
  const m = TIME_RE.exec(raw.trim())
  if (!m) return null
  const minutes = Number(m[2])
  const seconds = Number(m[3])
  if (minutes > 59 && m[1] === undefined) return null
  return Number(m[1] ?? 0) * 3600 + minutes * 60 + seconds + (m[4] ? Number(m[4].padEnd(3, '0')) / 1000 : 0)
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ', '&lrm;': '‎', '&rlm;': '‏' }
const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|apos|nbsp|lrm|rlm|#39);/g, (e) => ENTITIES[e] ?? e)
const stripTags = (s: string) => s.replace(/\{\\[^}]*\}/g, '').replace(/<\/?[a-zA-Z][^>]*>/g, '')

/** Words with times from a WebVTT body that carries inline timestamps, or undefined when it has none. */
function inlineWords(body: string, start: number, end: number): CaptionWordTiming[] | undefined {
  if (!new RegExp(INLINE_TS.source).test(body)) return undefined
  const parts: { at: number; text: string }[] = []
  let at = start
  let last = 0
  for (const m of body.matchAll(INLINE_TS)) {
    parts.push({ at, text: body.slice(last, m.index) })
    at = parseSubtitleTime(m[1]) ?? at
    last = (m.index ?? 0) + m[0].length
  }
  parts.push({ at, text: body.slice(last) })
  const words: CaptionWordTiming[] = []
  parts.forEach((p, i) => {
    const toks = decode(stripTags(p.text)).split(/\s+/).filter(Boolean)
    const next = i + 1 < parts.length ? parts[i + 1].at : end
    toks.forEach((text, k) => {
      const span = Math.max(0, next - p.at) / toks.length
      words.push({ text, start: p.at + span * k, end: p.at + span * (k + 1) })
    })
  })
  return words.length ? words : undefined
}

/** Reads SRT or WebVTT. Cues with no text, no valid time or an end at or before the start are skipped. Never throws. */
export function parseSubtitleFile(input: string): CaptionCue[] {
  if (typeof input !== 'string') return []
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const cues: CaptionCue[] = []
  for (const block of text.split(/\n[ \t]*\n+/)) {
    const lines = block.split('\n').map((l) => l.trim()).filter((l) => l !== '')
    if (!lines.length || /^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(lines[0])) continue
    const timeIdx = lines.findIndex((l) => l.includes('-->'))
    if (timeIdx < 0) continue
    const [a, rest = ''] = lines[timeIdx].split('-->')
    const start = parseSubtitleTime(a)
    const end = parseSubtitleTime(rest.trim().split(/\s+/)[0] ?? '')
    if (start === null || end === null || end <= start) continue
    const raw = lines.slice(timeIdx + 1).join(' ')
    const words = inlineWords(raw, start, end)
    const body = decode(stripTags(raw.replace(INLINE_TS, ''))).replace(/\s+/g, ' ').trim()
    if (!body) continue
    cues.push({ id: `cue_${cues.length}`, start, end, text: body, ...(words ? { words } : {}) })
  }
  return cues
}

/** `HH:MM:SS` + separator + `mmm`, from whole milliseconds so a value never prints as 1000 ms. */
export function formatSubtitleTime(seconds: number, sep: ',' | '.'): string {
  const total = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 1000))
  const ms = total % 1000
  const s = Math.floor(total / 1000) % 60
  const m = Math.floor(total / 60000) % 60
  const h = Math.floor(total / 3600000)
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${p(h)}:${p(m)}:${p(s)}${sep}${p(ms, 3)}`
}

const asBody = (c: CaptionCue) => c.text.replace(/\s+/g, ' ').trim()

export function cuesToSrtFile(cues: readonly CaptionCue[]): string {
  const out = cues.filter((c) => asBody(c)).map((c, i) => `${i + 1}\n${formatSubtitleTime(c.start, ',')} --> ${formatSubtitleTime(c.end, ',')}\n${asBody(c)}\n`)
  return out.join('\n')
}

const escapeVtt = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** WebVTT. A cue with word times is written with inline timestamps so the word highlight survives a round trip. */
export function cuesToVttFile(cues: readonly CaptionCue[], options: { words?: boolean } = {}): string {
  const body = (c: CaptionCue) => {
    const w = c.words
    if (!options.words || !w || w.length < 2 || w.map((x) => x.text).join(' ') !== asBody(c)) return escapeVtt(asBody(c))
    return w.map((x, i) => (i === 0 ? escapeVtt(x.text) : `<${formatSubtitleTime(x.start, '.')}>${escapeVtt(x.text)}`)).join(' ')
  }
  const blocks = cues.filter((c) => asBody(c)).map((c, i) => `${i + 1}\n${formatSubtitleTime(c.start, '.')} --> ${formatSubtitleTime(c.end, '.')}\n${body(c)}\n`)
  return `WEBVTT\n\n${blocks.join('\n')}`
}
