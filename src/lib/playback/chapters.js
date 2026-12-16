/** Chapter helpers for viewers that are handed project chapters ({ startMs, title }). */
export function normalizeChapters(list) {
  return (Array.isArray(list) ? list : [])
    .map((c) => ({ startMs: Math.max(0, Math.round(Number(c?.startMs) || 0)), title: String(c?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) }))
    .filter((c) => c.title)
    .sort((a, b) => a.startMs - b.startMs)
    .slice(0, 100);
}

export function activeChapterIndex(chapters, ms) {
  let found = -1;
  chapters.forEach((c, i) => { if (ms >= c.startMs) found = i; });
  return found;
}

/** Previous chapter: if more than 3s into the current one, restart it; otherwise go to the one before. */
export function previousChapterIndex(chapters, ms) {
  const i = activeChapterIndex(chapters, ms);
  if (i < 0) return -1;
  return ms - chapters[i].startMs > 3000 ? i : Math.max(0, i - 1);
}
export const nextChapterIndex = (chapters, ms) => { const n = activeChapterIndex(chapters, ms) + 1; return n < chapters.length ? n : -1; };
export const searchChapters = (chapters, q) => {
  const s = String(q || '').trim().toLowerCase();
  return s ? chapters.filter((c) => c.title.toLowerCase().includes(s)) : chapters;
};
