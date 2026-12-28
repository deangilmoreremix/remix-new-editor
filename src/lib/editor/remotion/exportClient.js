/**
 * Editor side of the export runner: creates the sandboxed iframe
 * (export-runner.html, opaque origin) and talks to it over postMessage.
 */

import { localMediaBlob } from './localMedia.js';

export const RUNNER_URL = '/export-runner.html';

let runner = null; // { iframe, ready: Promise }
// [VO-06] The runner holds the renderer, its decoders and fonts. It is reused for back-to-back exports, then removed after a minute without work so a
// finished (or cancelled) export does not keep that memory for the rest of the session. A running export is never interrupted.
export const RUNNER_IDLE_MS = 60_000;
/** After a cancel is sent, how long to wait for the runner to confirm before ending the export anyway. */
export const CANCEL_GRACE_MS = 5_000;
let active = 0; let idleTimer = null;
const acquire = () => { active++; clearTimeout(idleTimer); idleTimer = null; };
const release = () => { active = Math.max(0, active - 1); if (!active && runner) { clearTimeout(idleTimer); idleTimer = setTimeout(() => releaseExportRunner(), RUNNER_IDLE_MS); } };
/** Remove the runner frame if no export or still is running. @returns {boolean} whether it was removed */
export function releaseExportRunner() {
  if (active || !runner) return false;
  clearTimeout(idleTimer); idleTimer = null;
  runner.iframe.remove(); runner = null;
  return true;
}
export const exportRunnerState = () => ({ present: !!runner, active });

function ensureRunner() {
  if (runner && runner.iframe.isConnected) return runner;
  const iframe = document.createElement('iframe');
  iframe.title = 'Video export';
  // allow-scripts only: no same-origin, no forms, no popups, no top navigation.
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.tabIndex = -1;
  // Kept on-screen (1px) so the browser doesn't throttle it like a hidden tab.
  Object.assign(iframe.style, { position: 'fixed', right: '0', bottom: '0', width: '1px', height: '1px', border: '0', opacity: '0.01', pointerEvents: 'none' });
  iframe.src = RUNNER_URL;
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Export runner did not start')), 30000);
    const onMsg = (e) => {
      if (e.source === iframe.contentWindow && e.data?.type === 'runner-ready') {
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        resolve();
      }
    };
    window.addEventListener('message', onMsg);
  });
  document.body.appendChild(iframe);
  runner = { iframe, ready };
  return runner;
}

/**
 * Local files (blob: URLs — e.g. an upload that couldn't be stored, or a
 * background-removed clip) belong to this page's origin and can't be read
 * by the sandboxed runner, so they are sent along as Blobs.
 */
export async function inlineLocalMedia(model) {
  const cache = new Map();
  const walk = async (v) => {
    if (typeof v === 'string' && v.startsWith('blob:')) {
      if (!cache.has(v)) cache.set(v, localMediaBlob(v) ? Promise.resolve(localMediaBlob(v)) : fetch(v).then((r) => r.blob()).catch(() => v));
      return cache.get(v);
    }
    if (Array.isArray(v)) return Promise.all(v.map(walk));
    if (v && typeof v === 'object' && !(typeof Blob !== 'undefined' && v instanceof Blob)) {
      const out = {};
      await Promise.all(Object.entries(v).map(async ([k, x]) => { out[k] = await walk(x); }));
      return out;
    }
    return v;
  };
  return walk(model);
}

/**
 * Render `model` to a video Blob.
 * @returns {Promise<Blob>}
 */
async function runExport(model, { container = 'mp4', videoCodec, audioCodec, muted, strictCode, quality = '1080p', videoBitrate, videoQuality, scale, onProgress, signal } = {}) {
  const r = ensureRunner();
  const payload = await inlineLocalMedia(model);
  await r.ready;
  // A cancel that came in while the media was being prepared and the runner was loading: do not start the render at all.
  if (signal?.aborted) throw new Error('Export cancelled');
  const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve, reject) => {
    let graceTimer = null;
    const cleanup = () => {
      clearTimeout(graceTimer);
      window.removeEventListener('message', onMsg);
      signal?.removeEventListener('abort', onAbort);
    };
    const onMsg = (e) => {
      if (e.source !== r.iframe.contentWindow || e.data?.id !== id) return;
      const msg = e.data;
      if (msg.type === 'progress') onProgress?.(msg.progress, msg);
      else if (msg.type === 'done') {
        cleanup();
        const hf = Object.values(msg.hfErrors || {});
        if (hf.length) reject(Object.assign(new Error(`Export stopped: ${hf.map((m) => String(m).replace('[hyperframes:error] ', '')).join(' ')}`), { hyperframes: true, hfErrors: msg.hfErrors })); // fail closed: no MP4 is handed back
        else resolve(msg.blob);
      }
      else if (msg.type === 'error') { cleanup(); reject(new Error(msg.message)); }
    };
    // Cancel: ask the runner to stop. It normally answers with an error message; when it does not (stuck renderer), the export is still ended
    // after a short grace period, so the caller is released and the runner can go idle (an export that never settles would keep it for good).
    const onAbort = () => {
      r.iframe.contentWindow?.postMessage({ type: 'cancel', id }, '*');
      graceTimer = setTimeout(() => { cleanup(); reject(Object.assign(new Error('Export cancelled'), { name: 'AbortError' })); }, CANCEL_GRACE_MS);
    };
    window.addEventListener('message', onMsg);
    signal?.addEventListener('abort', onAbort, { once: true });
    r.iframe.contentWindow.postMessage({ type: 'render', id, model: payload, options: { container, ...(videoCodec ? { videoCodec } : {}), ...(audioCodec !== undefined ? { audioCodec } : {}), ...(typeof muted === 'boolean' ? { muted } : {}), ...(strictCode ? { strictCode: true } : {}), quality, ...(Number.isFinite(videoBitrate) ? { videoBitrate } : {}), ...(typeof videoQuality === 'string' ? { videoQuality } : {}), ...(Number.isFinite(scale) ? { scale } : {}) } }, '*');
  });
}

/**
 * Render one frame (JPEG) in the sandboxed runner.
 * @returns {Promise<{ blob: Blob, codeErrors: object }>}
 */
async function runStill(model, frame) {
  const r = ensureRunner();
  const payload = await inlineLocalMedia(model);
  await r.ready;
  const id = `still-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve, reject) => {
    const onMsg = (e) => {
      if (e.source !== r.iframe.contentWindow || e.data?.id !== id) return;
      if (e.data.type === 'still-done') { window.removeEventListener('message', onMsg); resolve({ blob: e.data.blob, codeErrors: e.data.codeErrors || {} }); }
      else if (e.data.type === 'error') {
        window.removeEventListener('message', onMsg);
        reject(Object.assign(new Error(e.data.message), { codeErrors: e.data.codeErrors || {} }));
      }
    };
    window.addEventListener('message', onMsg);
    r.iframe.contentWindow.postMessage({ type: 'still', id, model: payload, frame }, '*');
  });
}

export async function exportModel(model, options) { acquire(); try { return await runExport(model, options); } finally { release(); } }
export async function renderStill(model, frame) { acquire(); try { return await runStill(model, frame); } finally { release(); } }

export const EXTENSIONS = { mp4: 'mp4', webm: 'webm', mov: 'mov' };

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
