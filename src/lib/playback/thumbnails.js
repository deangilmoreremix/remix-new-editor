/**
 * On-demand hover thumbnails for ordinary video files, using the existing
 * Mediabunny dependency. Nothing is fetched until the viewer asks for a frame;
 * Mediabunny reads only the byte ranges it needs. Memory is bounded (LRU),
 * stale requests are dropped, and everything is released on dispose().
 */

export const THUMB_BUCKET_SECONDS = 2; // hovering within the same 2s reuses one frame
export const THUMB_CACHE_MAX = 40;

export const bucketTime = (t, size = THUMB_BUCKET_SECONDS) => Math.max(0, Math.floor(t / size) * size);

/** Tiny LRU so tests (and the provider) share one bounded-cache implementation. */
export function createLru(max) {
  const map = new Map();
  return {
    get(k) { if (!map.has(k)) return undefined; const v = map.get(k); map.delete(k); map.set(k, v); return v; },
    set(k, v) {
      if (map.has(k)) map.delete(k);
      map.set(k, v);
      while (map.size > max) { const oldest = map.keys().next().value; const old = map.get(oldest); map.delete(oldest); old?.close?.(); }
    },
    clear() { map.forEach((v) => v?.close?.()); map.clear(); },
    get size() { return map.size; },
  };
}

/**
 * @param {string} url
 * @param {{ width?: number, loader?: () => Promise<any> }} [opts] loader is injectable for tests
 */
export function createThumbnailProvider(url, { width = 160, loader } = {}) {
  let sinkPromise = null;
  let input = null;
  let disposed = false;
  let latest = 0;
  const cache = createLru(THUMB_CACHE_MAX);
  let frameRate = null;

  const release = (candidate) => { try { candidate?.dispose?.(); } catch { /* ignore */ } };

  const open = () => {
    if (!sinkPromise) {
      const attempt = (loader ? loader() : import('mediabunny')).then(async (mb) => {
        if (disposed) throw new Error('disposed'); // closed while the library was loading: create nothing
        const opened = new mb.Input({ source: new mb.UrlSource(url), formats: mb.ALL_FORMATS });
        input = opened;
        try {
          const track = await opened.getPrimaryVideoTrack();
          if (!track) throw new Error('no-video-track');
          if (typeof track.computePacketStats === 'function') {
            try { const stats = await track.computePacketStats(60); frameRate = stats.averagePacketRate || null; } catch { /* optional */ }
          }
          if (disposed) throw new Error('disposed'); // closed during the probe: dispose() already ran, so free this input
          return new mb.CanvasSink(track, { width });
        } catch (err) {
          // A failed open must not stay cached or hold its input: free it so the next hover can try again.
          release(opened);
          if (input === opened) input = null;
          throw err;
        }
      });
      sinkPromise = attempt;
      attempt.catch(() => { if (sinkPromise === attempt) sinkPromise = null; }); // retry after a failed open; callers still see the rejection
    }
    return sinkPromise;
  };

  return {
    /** Resolves to a canvas, or null if a newer request replaced this one (or the provider was disposed). */
    async getThumbnail(time) {
      if (disposed) return null;
      const t = bucketTime(time);
      const hit = cache.get(t);
      if (hit) return hit.canvas;
      const ticket = (latest += 1);
      let sink;
      try { sink = await open(); } catch (err) {
        if (disposed) return null; // closed while opening: nobody is waiting for this frame
        throw err;
      }
      if (disposed || ticket !== latest) return null; // obsolete: the pointer moved on
      const wrapped = await sink.getCanvas(t);
      if (disposed || !wrapped) return null;
      cache.set(t, wrapped);
      return wrapped.canvas;
    },
    /** Average frame rate read from the file's own packets, or null if unknown. */
    async getFrameRate() { try { await open(); } catch { return null; } return frameRate; },
    dispose() {
      disposed = true;
      cache.clear();
      try { input?.dispose?.(); } catch { /* ignore */ }
      input = null; sinkPromise = null;
    },
    get cacheSize() { return cache.size; },
  };
}
