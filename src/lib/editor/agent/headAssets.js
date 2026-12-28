/**
 * HeadTTS's runtime files (Transformers.js, the ONNX Runtime WebAssembly pair and the pronunciation dictionary) are the app's own pinned copies,
 * not CDN requests. Before the voice starts they are checked once: each must answer, must not be a web page (a host with a catch-all route
 * answers a missing file with 200 and its index page), a .wasm must start with the wasm magic, and a file must not end early. A network
 * failure or 5xx/429 is tried again a bounded number of times; a 4xx other than 429 is final. fetch and sleep are injected for unit tests.
 * The model download itself (huggingface.co) stays with Transformers.js; when it fails, `explainStartFailure` says why in plain words.
 * Nothing here ever selects another engine or a paid service.
 */
import { looksLikeRuntime } from '../ml/vendor/piper/assetFetch.js';

export const HEAD_ATTEMPTS = 3;
export const HEAD_BACKOFF_MS = [800, 2500];
const nameOf = (url) => String(url).split('?')[0].split('/').at(-1);
const hostOf = (url) => { try { return new URL(url, globalThis.location?.href).host; } catch { return String(url); } };
const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' });

export function headAssetError(url, attempts, cause) {
  const why = cause?.message ? cause.message : String(cause || 'unknown error');
  const e = new Error(`The timed voice could not load its own file ${nameOf(url)} from ${hostOf(url)} after ${attempts} ${attempts === 1 ? 'try' : 'tries'} (${why}). Check that this device is online and that the app is reachable, then press Generate again. No other voice or paid service was used.`);
  e.code = 'HEAD_RUNTIME_UNREACHABLE'; e.url = url; e.attempts = attempts;
  return e;
}

/** The first `n` bytes of a response (stops the transfer afterwards), or all of it when the body cannot be streamed. */
async function firstBytes(res, n) {
  const reader = res.body?.getReader?.();
  if (!reader) return new Uint8Array(await res.arrayBuffer()).subarray(0, n);
  const parts = []; let got = 0;
  while (got < n) { const { value, done } = await reader.read(); if (done) break; parts.push(value); got += value.length; }
  reader.cancel().catch(() => {});
  const out = new Uint8Array(Math.min(got, n)); let at = 0;
  for (const p of parts) { const take = Math.min(p.length, out.length - at); out.set(p.subarray(0, take), at); at += take; if (at >= out.length) break; }
  return out;
}

/**
 * Checks one runtime file. `bytes: 'head'` reads only the first bytes (for the 14 MB wasm; the browser fetches the whole file when it runs it).
 * @returns {Promise<{ url: string, size: number|null }>}
 */
export async function probeRuntimeFile(url, { fetchFn = globalThis.fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), signal, attempts = HEAD_ATTEMPTS, backoff = HEAD_BACKOFF_MS, minBytes = 1, bytes = 'all', onRetry } = {}) {
  let last;
  for (let i = 1; i <= attempts; i++) {
    if (signal?.aborted) throw abort();
    try {
      const res = await fetchFn(url, { signal });
      if (!res.ok) { const err = new Error(`HTTP ${res.status}`); err.final = res.status >= 400 && res.status < 500 && res.status !== 429; throw err; }
      const want = Number(res.headers?.get?.('Content-Length') || 0);
      let got; let size = want || null;
      if (bytes === 'head') got = await firstBytes(res, 8);
      else {
        got = new Uint8Array(await res.arrayBuffer()); size = got.byteLength;
        if (want && !res.headers.get('Content-Encoding') && got.byteLength !== want) throw new Error(`incomplete download (${got.byteLength} of ${want} bytes)`);
      }
      if (!got.byteLength) throw new Error('empty response');
      if (!looksLikeRuntime(String(url).split('?')[0], got)) { const err = new Error('a web page came back instead of the file'); err.final = true; throw err; }
      if (bytes !== 'head' && got.byteLength < minBytes) { const err = new Error(`the file is too small (${got.byteLength} bytes)`); err.final = true; throw err; }
      return { url, size };
    } catch (e) {
      if (signal?.aborted || e?.name === 'AbortError') throw abort();
      last = e;
      if (e && e.final) throw headAssetError(url, i, e);
      if (i < attempts) { onRetry?.({ url, attempt: i, error: e }); await sleep(backoff[Math.min(i - 1, backoff.length - 1)] ?? 1000); }
    }
  }
  throw headAssetError(url, attempts, last);
}

/** Checks every file in `files` ([{ url, minBytes?, bytes? }]) in parallel; the first failure is thrown. */
export function verifyHeadRuntime(files, opts = {}) {
  return Promise.all(files.map((f) => probeRuntimeFile(f.url, { ...opts, minBytes: f.minBytes ?? 1, bytes: f.bytes ?? 'all' })));
}

/**
 * Why the voice did not start, for a person. Called only after a failure: one small request to the model host tells a rate limit (429), a server
 * error or a blocked network apart from a failure inside the engine. Always says nothing was switched and no paid service was used.
 */
export async function explainStartFailure(err, { modelProbeUrl, fetchFn = globalThis.fetch, signal } = {}) {
  if (err?.name === 'AbortError' || err?.code === 'HEAD_RUNTIME_UNREACHABLE') return err;
  if (signal?.aborted) return abort();
  const inner = String(err?.message || err || 'unknown error');
  let probe = { reachable: false, status: 0 };
  if (modelProbeUrl) {
    try {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 8000);
      signal?.addEventListener?.('abort', () => ctl.abort(), { once: true });
      try { const r = await fetchFn(modelProbeUrl, { signal: ctl.signal }); probe = { reachable: true, status: r.status }; } finally { clearTimeout(timer); }
    } catch { probe = { reachable: false, status: 0 }; }
  }
  const host = hostOf(modelProbeUrl || 'huggingface.co');
  const tail = 'Nothing was switched to another voice and no paid service was used. Press Generate again to retry (what was already downloaded is kept).';
  let msg; let code;
  if (probe.status === 429) { code = 'HEAD_MODEL_RATE_LIMITED'; msg = `The voice model host (${host}) is limiting downloads right now (HTTP 429, too many requests), so the timed voice could not start. Wait a minute or two. ${tail}`; }
  else if (probe.status >= 500) { code = 'HEAD_MODEL_HOST_ERROR'; msg = `The voice model host (${host}) is having a problem (HTTP ${probe.status}), so the timed voice could not start. ${tail}`; }
  else if (probe.status >= 400) { code = 'HEAD_MODEL_HOST_REFUSED'; msg = `The voice model host (${host}) refused the download (HTTP ${probe.status}), so the timed voice could not start. ${tail}`; }
  else if (!probe.reachable) { code = 'HEAD_MODEL_HOST_UNREACHABLE'; msg = `The timed voice could not reach its model host (${host}). Check that this device is online and that ${host} is not blocked by a proxy, firewall or ad blocker. ${tail}`; }
  else { code = 'HEAD_START_FAILED'; msg = `The timed voice could not start (${inner}). The model host (${host}) is reachable, so this may pass on a retry. ${tail}`; }
  const e = new Error(msg); e.code = code; e.cause = err; e.status = probe.status || undefined;
  return e;
}
