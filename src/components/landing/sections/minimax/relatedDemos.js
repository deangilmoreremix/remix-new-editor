// Picks the demos to list under "Related demos" on the demo detail view.
//
// `entries` are the demos registered on the page (each { demo, options }); the demo itself and
// demos without a playable clip are never returned. Closest first: shared tags, then same
// category, then same source; if that leaves fewer than `limit`, the rest are filled with demos of
// the same aspect ratio so the list is not empty for a demo that has any playable neighbour.

export const RELATED_LIMIT = 6;

const keyOf = (demo) => `${demo.sourceRepo || demo._source || ''}|${demo.slug}`;

export function pickRelatedDemos(demo, entries, limit = RELATED_LIMIT) {
  const mine = new Set((demo.tags || []).map((t) => String(t).toLowerCase()));
  const candidates = entries.filter((e) => e.demo.slug !== demo.slug && e.demo.videoSrc);
  const scored = candidates
    .map((entry) => {
      const d = entry.demo;
      const shared = (d.tags || []).filter((t) => mine.has(String(t).toLowerCase())).length;
      const sameCategory = d.category && d.category === demo.category ? 3 : 0;
      const sameSource = (d._source || d.sourceRepo) && (d._source || d.sourceRepo) === (demo._source || demo.sourceRepo) ? 1 : 0;
      return { entry, score: shared * 10 + sameCategory + sameSource };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.entry);
  const sameShape = candidates.filter((e) => e.demo.aspectRatio && e.demo.aspectRatio === demo.aspectRatio);
  const unique = new Map();
  for (const entry of [...scored, ...sameShape]) {
    if (!unique.has(keyOf(entry.demo))) unique.set(keyOf(entry.demo), entry);
  }
  return [...unique.values()].slice(0, limit);
}
