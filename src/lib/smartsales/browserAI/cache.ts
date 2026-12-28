/**
 * Cache Storage helpers. transformers.js stores model files in the `transformers-cache` cache keyed by their
 * Hugging Face URL (the same cache the SmartVideo audio models use), so we can detect/delete a model by URL fragment.
 */
export const TRANSFORMERS_CACHE = 'transformers-cache';
/** kokoro-js keeps voice embeddings in its own cache */
export const KOKORO_VOICES_CACHE = 'kokoro-voices';

type CacheStorageLike = Pick<CacheStorage, 'has' | 'open' | 'delete'>;
const store = (s?: CacheStorageLike): CacheStorageLike | null => s ?? (typeof caches !== 'undefined' ? caches : null);

export async function cachedUrls(cacheName = TRANSFORMERS_CACHE, s?: CacheStorageLike): Promise<string[]> {
  const cs = store(s);
  if (!cs) return [];
  try {
    if (!(await cs.has(cacheName))) return [];
    return (await (await cs.open(cacheName)).keys()).map((r) => r.url);
  } catch { return []; }
}

/** True when every fragment (lower case) is found in some cached URL. */
export async function isCached(fragments: string[], cacheName = TRANSFORMERS_CACHE, s?: CacheStorageLike): Promise<boolean> {
  const urls = (await cachedUrls(cacheName, s)).map((u) => u.toLowerCase());
  return fragments.length > 0 && fragments.every((f) => urls.some((u) => u.includes(f.toLowerCase())));
}

/** Delete every cached entry whose URL contains `repoFragment` (lower case). Returns the number of entries removed. */
export async function deleteCached(repoFragment: string, cacheName = TRANSFORMERS_CACHE, s?: CacheStorageLike): Promise<number> {
  const cs = store(s);
  if (!cs) return 0;
  try {
    if (!(await cs.has(cacheName))) return 0;
    const cache = await cs.open(cacheName);
    let n = 0;
    for (const r of await cache.keys()) if (r.url.toLowerCase().includes(repoFragment.toLowerCase())) { if (await cache.delete(r)) n++; }
    return n;
  } catch { return 0; }
}
