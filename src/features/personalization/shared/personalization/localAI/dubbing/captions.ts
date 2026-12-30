/** Translated captions for a dub (SRT and WebVTT). One cue per dubbed segment, timed to where the dub really plays; long lines are wrapped. */
export interface DubCue { start: number; end: number; text: string }

const stamp = (sec: number, sep: ',' | '.'): string => {
  const ms = Math.max(0, Math.round(sec * 1000))
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000), r = ms % 1000
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${sep}${String(r).padStart(3, '0')}`
}

/** Wrap to lines of at most `max` characters (two lines per cue where possible), breaking at spaces. */
export function wrapCue(text: string, max = 42): string {
  const words = String(text).trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let cur = ''
  for (const w of words) { if (cur && (cur + ' ' + w).length > max) { lines.push(cur); cur = w } else cur = cur ? `${cur} ${w}` : w }
  if (cur) lines.push(cur)
  return lines.join('\n')
}

const clean = (cues: readonly DubCue[]): DubCue[] => cues.filter((c) => c.text.trim() && c.end > c.start).sort((a, b) => a.start - b.start)

export function toSrt(cues: readonly DubCue[]): string {
  return clean(cues).map((c, i) => `${i + 1}\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\n${wrapCue(c.text)}\n`).join('\n')
}

export function toVtt(cues: readonly DubCue[]): string {
  return `WEBVTT\n\n${clean(cues).map((c) => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n${wrapCue(c.text)}\n`).join('\n')}`
}
