/**
 * sanitizePuck, ported from OpenHiggsBolt templates.js (remix keeps its own templates.js untouched).
 * Bounds the shape and size of a Puck tree and applies sanitizePuckBlocks to every content list. Pure.
 */
import { sanitizePuckBlocks } from './profileBlocks.js';

export function sanitizePuck(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.content)) return null;
  try {
    const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    const json = JSON.stringify({
      content: sanitizePuckBlocks(input.content.filter((c) => c && typeof c.type === 'string').slice(0, 60)),
      root: { props: plain(input.root?.props) },
      zones: Object.fromEntries(Object.entries(plain(input.zones)).map(([k, v]) => [k, Array.isArray(v) ? sanitizePuckBlocks(v.filter((c) => c && typeof c.type === 'string')) : v])),
    });
    if (json.length > 150000) return null;
    return JSON.parse(json);
  } catch {
    return null;
  }
}
