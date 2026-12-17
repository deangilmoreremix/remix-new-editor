/** The branded end card's timing, shared by the composition and the quality checks. */
export function endCardFrames(durationInFrames: number): { start: number; length: number } {
  const length = Math.min(90, Math.max(45, Math.round(durationInFrames * 0.2)))
  return { start: Math.max(0, durationInFrames - length), length }
}

/**
 * The contact details as rows of text. Phone and website sit on one row joined by a middle dot when that row fits; when it would
 * not (a 9:16 card), each goes on its own row with no dot, so a separator can never be left hanging at the end of a line.
 * Width is estimated from the character count (semibold sans: about 0.58 em per character plus the letter spacing).
 */
export function contactRows(parts: Array<string | null | undefined>, availablePx: number, fontPx: number, separator = '   ·   '): string[] {
  const items = parts.map((p) => (p ?? '').trim()).filter(Boolean)
  if (items.length <= 1) return items
  const joined = items.join(separator)
  const estimated = joined.length * fontPx * 0.6
  return estimated <= availablePx ? [joined] : items
}
