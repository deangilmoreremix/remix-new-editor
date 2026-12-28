// Picks the demos to list under "Related demos" on the demo detail view.
//
// `entries` are the demos registered on the page (each { demo, options }); the demo itself and
// demos without a playable clip are never returned. Closest first: shared tags, then same
// category, then same source; if that leaves fewer than `limit`, the rest are filled with demos of
// the same aspect ratio so the list is not empty for a demo that has any playable neighbour.

export const RELATED_LIMIT = 6;

const SHAPES = [
  ['16:9', 16 / 9], ['9:16', 9 / 16], ['1:1', 1], ['4:5', 4 / 5], ['5:4', 5 / 4],
  ['4:3', 4 / 3], ['3:4', 3 / 4], ['3:2', 3 / 2], ['2:3', 2 / 3], ['21:9', 21 / 9],
];
const SHAPE_TOLERANCE = 0.05; // within 5% of a common shape counts as that shape

// Display label for a demo's "w:h" aspect string. Demo data holds the clip's reduced pixel ratio
// (427:240, 92:39, 40:17), which reads as noise; show the nearest common shape (16:9, 21:9, ...)
// and keep the raw string only when nothing is close.
export function aspectLabel(aspectRatio) {
  const raw = String(aspectRatio ?? '').trim();
  const m = /^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/.exec(raw);
  if (!m) return raw;
  const ratio = Number(m[1]) / Number(m[2]);
  if (!(ratio > 0) || !Number.isFinite(ratio)) return raw;
  // The nearest shape is picked by log distance (symmetric for wide and tall); it is accepted only
  // when the ratio is within 5% of that shape, measured relative to the shape.
  let best = SHAPES[0];
  for (const s of SHAPES) if (Math.abs(Math.log(s[1] / ratio)) < Math.abs(Math.log(best[1] / ratio))) best = s;
  return Math.abs(ratio - best[1]) / best[1] <= SHAPE_TOLERANCE ? best[0] : raw;
}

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
  const sameShape = candidates.filter((e) => e.demo.aspectRatio && aspectLabel(e.demo.aspectRatio) === aspectLabel(demo.aspectRatio));
  const unique = new Map();
  for (const entry of [...scored, ...sameShape]) {
    if (!unique.has(keyOf(entry.demo))) unique.set(keyOf(entry.demo), entry);
  }
  return [...unique.values()].slice(0, limit);
}
