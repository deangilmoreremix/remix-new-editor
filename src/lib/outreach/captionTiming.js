// src/lib/outreach/captionTiming.js
//
// Move every caption line (and the saved word times behind the speech coach) earlier or later by the same amount, for when
// the words appear slightly before or after they are spoken. Nothing leaves the line's own length: a line never gets shorter.

export const MAX_SHIFT_MS = 5000;

const move = (item, by) => {
  const startMs = Math.max(0, Math.round(item.startMs + by));
  return { ...item, startMs, endMs: Math.max(startMs + 1, Math.round(item.endMs + by)) };
};

/** @returns {Array} the lines moved by `byMs` (clamped to ±5 s); a line cannot start before 0. */
export function shiftLines(lines, byMs) {
  const by = Math.max(-MAX_SHIFT_MS, Math.min(MAX_SHIFT_MS, Number(byMs) || 0));
  if (!Array.isArray(lines)) return [];
  return lines.map((l) => {
    const m = move(l, by);
    // Keep the original length when the start was held at 0 by the clamp.
    return { ...m, endMs: Math.max(m.endMs, m.startMs + Math.max(1, l.endMs - l.startMs)) };
  });
}

/** Word times in the compact form of speechCoach.compactWords ({ s, e, t }). */
export function shiftWords(words, byMs) {
  const by = Math.max(-MAX_SHIFT_MS, Math.min(MAX_SHIFT_MS, Number(byMs) || 0));
  if (!Array.isArray(words)) return [];
  return words.map((w) => { const s = Math.max(0, Math.round(w.s + by)); return { ...w, s, e: Math.max(s + 1, Math.round(w.e + by)) }; });
}
