// Piper's phonemiser files (piper_phonemize.wasm and .data, about 13 MB together) come from a CDN. They used to be fetched by the emscripten
// loader on EVERY synthesis call, with no retry: one dropped connection (proxy reset, flaky network) ended the whole line with the bare browser
// message "NetworkError". They are now fetched once per worker with a bounded retry, kept in memory (and in OPFS when the browser has it), and an
// error names the file, the host and what to do. fetch, sleep and the store are injected so the logic is unit tested without a network.

export const PHONEMIZER_ATTEMPTS = 4;
export const PHONEMIZER_BACKOFF_MS = [600, 2000, 5000]; // about 7.6 s in all, so a short network drop or a proxy reset has passed

const nameOf = (url) => String(url).split('/').at(-1);
const hostOf = (url) => { try { return new URL(url).host; } catch { return String(url); } };

/** The error a person can act on: which file, which host, how many tries, and what to check. */
export function assetError(url, attempts, cause) {
  const why = cause && cause.message ? cause.message : String(cause || 'unknown error');
  const e = new Error(`Piper could not download its pronunciation file ${nameOf(url)} from ${hostOf(url)} after ${attempts} tries (${why}). Check that this device is online and that ${hostOf(url)} is reachable (a proxy, firewall or ad blocker can block it), then try the voice again. The voice model itself is not affected.`);
  e.code = 'PIPER_ASSET_UNREACHABLE';
  e.url = url;
  e.attempts = attempts;
  return e;
}

/**
 * GET `url` as bytes. A network failure or a 5xx/429 is tried again (bounded, with a growing pause); a 4xx other than 429 is final because
 * trying again cannot help; a body that ended early (shorter than Content-Length) is refused and tried again.
 */
export async function fetchBytesWithRetry(url, { fetchFn = globalThis.fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), attempts = PHONEMIZER_ATTEMPTS, backoff = PHONEMIZER_BACKOFF_MS, onRetry } = {}) {
  let last;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetchFn(url);
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.final = res.status >= 400 && res.status < 500 && res.status !== 429;
        throw err;
      }
      const buf = await res.arrayBuffer();
      const want = Number(res.headers?.get?.('Content-Length') || 0);
      if (want && !res.headers.get('Content-Encoding') && buf.byteLength !== want) throw new Error(`incomplete download (${buf.byteLength} of ${want} bytes)`);
      if (!buf.byteLength) throw new Error('empty response');
      return buf;
    } catch (e) {
      last = e;
      if (e && e.final) throw assetError(url, i, e);
      if (i < attempts) { onRetry?.({ url, attempt: i, error: e }); await sleep(backoff[Math.min(i - 1, backoff.length - 1)] ?? 1000); }
    }
  }
  throw assetError(url, attempts, last);
}

/** A file that is really the runtime: a .wasm starts with the wasm magic, and no runtime file is an HTML page (a host with a catch-all route answers a missing file with 200 and its index page). */
export function looksLikeRuntime(url, bytes) {
  const b = new Uint8Array(bytes instanceof ArrayBuffer ? bytes : bytes.buffer ?? bytes, 0, 4);
  if (/\.wasm$/.test(String(url))) return b[0] === 0 && b[1] === 0x61 && b[2] === 0x73 && b[3] === 0x6d;
  return b[0] !== 0x3c; // '<'
}

const memory = new Map();

/** The bytes of `url`, fetched once per worker (a failed fetch is not remembered, so the next call tries again). `store` is an optional {get,put}. */
export async function phonemizerAsset(url, opts = {}) {
  const { store, memory: mem = memory } = opts;
  if (mem.has(url)) return mem.get(url);
  const p = (async () => {
    const cached = store ? await store.get(url).catch(() => undefined) : undefined;
    if (cached && cached.byteLength && looksLikeRuntime(url, cached)) return cached;
    const bytes = await fetchBytesWithRetry(url, opts);
    if (!looksLikeRuntime(url, bytes)) { const e = new Error(`${nameOf(url)} from ${hostOf(url)} is not the Piper runtime file (a web page came back instead)`); e.code = 'PIPER_ASSET_UNREACHABLE'; throw e; }
    if (store) await store.put(url, bytes).catch(() => undefined);
    return bytes;
  })();
  mem.set(url, p);
  try { return await p; } catch (e) { mem.delete(url); throw e; }
}

/**
 * The runtime file from the first of `urls` that has it: the app's own copy first, the CDN copy only when the own copy is missing or unusable.
 * Each url keeps the bounded retry of phonemizerAsset. The error of the LAST url is thrown, naming it (so the person sees which host to check).
 */
export async function phonemizerAssetFrom(urls, opts = {}) {
  let last;
  for (const url of urls) {
    try {
      return await phonemizerAsset(url, opts);
    } catch (e) { last = e; opts.onFallback?.({ url, error: e }); }
  }
  throw last;
}

/** OPFS-backed store (best effort: any failure just means "not cached"). */
export const opfsStore = {
  async get(url) {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('piper-runtime', { create: true });
    const f = await (await dir.getFileHandle(nameOf(url))).getFile();
    return f.size ? await f.arrayBuffer() : undefined;
  },
  async put(url, bytes) {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('piper-runtime', { create: true });
    const w = await (await dir.getFileHandle(nameOf(url), { create: true })).createWritable();
    await w.write(bytes); await w.close();
  },
};
