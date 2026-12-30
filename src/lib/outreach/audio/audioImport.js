// src/lib/outreach/audio/audioImport.js
//
// Copy ONE chosen library file into the customer's own storage (the editor's existing upload step), so the preview, the export and a
// saved project keep working after the provider's link changes. Nothing is fetched until the customer presses Add; a preview streams the one
// file in an audio element and downloads nothing. The download is capped in size, checked for an audio content type, cancellable, and a
// failed attempt is retried a couple of times (never a 4xx, a too-large file, or a cancel).
//
// The browser fetches the file directly (no server proxy, so there is nothing for anyone to misuse as an open proxy). A host that does not
// allow cross-origin reads makes the fetch fail; that is reported as "cannot be copied" and the customer picks another result.
import { MAX_IMPORT_BYTES } from './audioSearch.js';

export class AudioImportError extends Error {
  constructor(message, code) { super(message); this.name = 'AudioImportError'; this.code = code; }
}
const AUDIO_TYPE = /^(audio\/|application\/ogg|application\/octet-stream|video\/ogg|video\/webm)/i;
const EXT = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/ogg': 'ogg', 'application/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/webm': 'webm', 'audio/opus': 'opus' };
const wait = (ms, signal) => new Promise((res, rej) => { const t = setTimeout(res, ms); signal?.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('Stopped'), { name: 'AbortError' })); }, { once: true }); });

/** Download `url` as a Blob: size-capped, type-checked, cancellable. */
export async function downloadAudio(url, { signal, fetchImpl = globalThis.fetch.bind(globalThis), maxBytes = MAX_IMPORT_BYTES, onProgress } = {}) {
  if (!/^https:\/\//i.test(url)) throw new AudioImportError('Only secure (https) audio can be added.', 'insecure');
  let res;
  try { res = await fetchImpl(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new AudioImportError('This file could not be copied (the host did not allow it or could not be reached).', 'network');
  }
  if (!res.ok) throw new AudioImportError(`The download failed (${res.status}).`, res.status >= 500 ? 'server' : 'http');
  const type = (res.headers?.get?.('content-type') || '').split(';')[0].trim();
  if (type && !AUDIO_TYPE.test(type)) throw new AudioImportError('That link is not an audio file.', 'type');
  const declared = Number(res.headers?.get?.('content-length'));
  if (declared > maxBytes) throw new AudioImportError(`That file is larger than ${Math.round(maxBytes / 1e6)} MB.`, 'too-large');
  const chunks = []; let got = 0;
  if (res.body?.getReader) {
    const reader = res.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value.byteLength;
        if (got > maxBytes) { reader.cancel?.().catch(() => {}); throw new AudioImportError(`That file is larger than ${Math.round(maxBytes / 1e6)} MB.`, 'too-large'); }
        chunks.push(value); onProgress?.(declared > 0 ? got / declared : 0);
      }
    } catch (e) { if (e instanceof AudioImportError || e?.name === 'AbortError') throw e; throw new AudioImportError('The download was interrupted.', 'network'); }
  } else {
    // No stream to count as it arrives: only a body whose length is declared (and within the cap) is read whole.
    if (!(declared > 0)) throw new AudioImportError(`That file's size is not known, so it cannot be copied safely. Try another result.`, 'too-large');
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) throw new AudioImportError(`That file is larger than ${Math.round(maxBytes / 1e6)} MB.`, 'too-large');
    chunks.push(buf); got = buf.byteLength;
  }
  if (!got) throw new AudioImportError('The file was empty.', 'empty');
  return { blob: new Blob(chunks, { type: type && type !== 'application/octet-stream' ? type : 'audio/mpeg' }), type };
}

/**
 * Download then upload one library item. Returns { src, file, duration } where src is the stored address.
 * `upload(file) → url` is the editor's own upload; `duration(file) → seconds` reads the length when the provider did not say.
 */
export async function importAudio(item, { upload, duration, signal, fetchImpl, retries = 2, backoffMs = 400, onProgress, onRetry } = {}) {
  let blob; let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try { ({ blob } = await downloadAudio(item.src, { signal, fetchImpl, onProgress })); lastError = null; break; } catch (e) {
      lastError = e;
      if (e?.name === 'AbortError' || !['network', 'server'].includes(e?.code) || attempt === retries) break;
      onRetry?.(attempt + 1);
      await wait(backoffMs * 2 ** attempt, signal);
    }
  }
  if (lastError) throw lastError;
  const ext = EXT[blob.type] || (item.filetype || 'mp3').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'mp3';
  const safe = String(item.name || 'audio').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'audio';
  const file = new File([blob], `${safe}.${ext}`, { type: blob.type });
  const [src, len] = await Promise.all([upload(file), item.duration > 0 ? item.duration : duration?.(file)]);
  if (!src) throw new AudioImportError('The file could not be saved to your account. Try again.', 'upload');
  return { src, file, duration: Number(len) || 0 };
}
