// src/lib/outreach/exportPlan.js
//
// What the editor's Export tab offers and checks BEFORE a render starts (VO-06). Nothing here renders anything or calls a service:
// the render itself is the existing sandboxed Remotion web renderer (WebCodecs) plus the optional FFmpeg.wasm finishing pass.
//
//   - output choices: format, resolution, frame rate. Only combinations that were rendered and checked in a real browser are offered.
//   - support check: asks the browser's own encoders (VideoEncoder.isConfigSupported) so a format this browser cannot make is never offered.
//   - estimate: an UPPER estimate of the file size from the encoder's target bitrate (a quiet picture comes out smaller).
//   - warnings: memory (navigator.deviceMemory, performance.memory) and free storage (navigator.storage.estimate) before a long or large export.
//   - one job at a time (createJobGuard), so a second click cannot start a second render.
//   - saving: the File System Access picker where the browser has one (large files are written straight to disk), else a normal download.

import { writeBlobToWritable } from '../recorder/saveFile.js';

export const EXPORT_FORMATS = Object.freeze([
  { id: 'mp4', label: 'MP4 (H.264)', mime: 'video/mp4', ext: 'mp4', videoCodec: 'h264', webcodecs: (w, h, fps) => ({ codec: h >= 1080 || w >= 1920 ? 'avc1.640028' : 'avc1.64001f', width: w, height: h, framerate: fps, bitrate: 4e6 }) },
  { id: 'webm', label: 'WebM (VP9)', mime: 'video/webm', ext: 'webm', videoCodec: 'vp9', webcodecs: (w, h, fps) => ({ codec: h >= 1080 || w >= 1920 ? 'vp09.00.40.08' : 'vp09.00.31.08', width: w, height: h, framerate: fps, bitrate: 4e6 }) },
]);
// 4K and MOV/MKV are rendered by the same code but were not checked, so they are not offered here.
export const EXPORT_RESOLUTIONS = Object.freeze([['720p', '720p (HD)'], ['1080p', '1080p (Full HD)']]);
export const EXPORT_FPS = Object.freeze([24, 30, 60]);
export const DEFAULT_OUTPUT = Object.freeze({ format: 'mp4', resolution: '1080p', fps: 30 });

const formatOf = (id) => EXPORT_FORMATS.find((f) => f.id === id) || EXPORT_FORMATS[0];

/** A saved or partial output choice with every field valid (an unknown value falls back to the default). */
export function normalizeOutput(o = {}) {
  const x = o && typeof o === 'object' ? o : {};
  return {
    format: EXPORT_FORMATS.some((f) => f.id === x.format) ? x.format : DEFAULT_OUTPUT.format,
    resolution: EXPORT_RESOLUTIONS.some(([k]) => k === x.resolution) ? x.resolution : DEFAULT_OUTPUT.resolution,
    fps: EXPORT_FPS.includes(Number(x.fps)) ? Number(x.fps) : DEFAULT_OUTPUT.fps,
  };
}
export const isDefaultOutput = (o) => { const n = normalizeOutput(o); return n.format === DEFAULT_OUTPUT.format && n.resolution === DEFAULT_OUTPUT.resolution && n.fps === DEFAULT_OUTPUT.fps; };

/**
 * The frame size for a resolution and the recording's aspect ratio ("16:9", "9:16"): the same rule as timelineToComposition.frameForAspect
 * (a test keeps them equal), kept here so the Export tab does not load the whole renderer to show a size.
 */
export function frameFor(resolution, aspect) {
  const base = { '720p': { width: 1280, height: 720 }, '1080p': { width: 1920, height: 1080 } }[resolution] || { width: 1920, height: 1080 };
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(String(aspect || '16:9'));
  const a = m ? Number(m[1]) / Number(m[2]) : 16 / 9;
  if (!(a > 0)) return base;
  const short = Math.min(base.width, base.height);
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  return a >= 1 ? { width: even(short * a), height: short } : { width: short, height: even(short / a) };
}

// ---------------------------------------------------------------- support

/**
 * Which formats this browser can encode at this size and frame rate.
 * @returns {Promise<{ formats: Record<string, {ok:boolean, reason:string}>, webcodecs:boolean }>}
 */
export async function detectExportSupport({ width = 1920, height = 1080, fps = 30, env = globalThis } = {}) {
  const enc = env.VideoEncoder;
  const formats = {};
  for (const f of EXPORT_FORMATS) {
    if (typeof enc?.isConfigSupported !== 'function') { formats[f.id] = { ok: false, reason: 'This browser cannot encode video. Use Chrome or Edge 94+, Firefox 130+ or Safari 26+.' }; continue; }
    try {
      const r = await enc.isConfigSupported(f.webcodecs(width, height, fps));
      formats[f.id] = r?.supported ? { ok: true, reason: '' } : { ok: false, reason: `This browser cannot make ${f.label} at ${width}×${height}, ${fps} frames a second.` };
    } catch { formats[f.id] = { ok: false, reason: `This browser could not check ${f.label}.` }; }
  }
  return { formats, webcodecs: typeof enc === 'function' };
}

/** The format to really use: the chosen one if this browser supports it, else the other supported one (never silently a different kind of work), else null. */
export function pickFormat(output, support) {
  const want = normalizeOutput(output).format;
  if (support?.formats?.[want]?.ok !== false) return { format: want, changed: false };
  const other = EXPORT_FORMATS.find((f) => f.id !== want && support.formats[f.id]?.ok);
  return other ? { format: other.id, changed: true } : { format: null, changed: false };
}

// ---------------------------------------------------------------- estimate

const AUDIO_BPS = 128_000;
/**
 * An UPPER estimate of the file size, calibrated on real exports in Chromium (a complex 720p/1080p picture, 6 s; see
 * docs/video-outreach/evidence/vo-06-export.md): the renderer's bitrate follows the picture size (about 6.2 Mbit/s for MP4 at 1080p, independent of
 * the frame rate; WebM/VP9 up to about 3 Mbit/s at 1080p, 1.65 times that at 60 fps). A quiet picture (a talking head on a plain wall) comes out several times smaller.
 * The two file-size presets are FFmpeg passes (always MP4): Small file measured at about 0.3 and High quality at about 1.1 times the MP4 figure.
 * @returns {{ bytes:number, videoBps:number }}
 */
export function estimateOutput({ seconds, width, height, fps = 30, quality = 'standard', format = 'mp4' }) {
  const scale = Math.max(1, width * height) / (1920 * 1080);
  const mp4 = 6_200_000 * scale;
  let videoBps;
  if (quality === 'small') videoBps = Math.max(500_000, mp4 * 0.3);
  else if (quality === 'high') videoBps = mp4 * 1.1;
  else videoBps = format === 'webm' ? 3_000_000 * scale * (fps > 30 ? 1.65 : 1) : mp4;
  const bytes = Math.round(((videoBps + AUDIO_BPS) * Math.max(0, seconds)) / 8);
  return { bytes, videoBps: Math.round(videoBps) };
}

export function formatBytes(n) {
  const v = Number(n) || 0;
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)} GB`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e8 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(v / 1e3))} KB`;
}

// ---------------------------------------------------------------- warnings

/**
 * What to tell the user before a render: memory and free storage. Reads only what the browser reports (a field it does not report is skipped).
 * @param {{ seconds:number, width:number, height:number, fps:number, bytes?:number }} job
 * @param {{ deviceMemory?:number, heapLimit?:number, storageFree?:number }} env  numbers (GB / bytes / bytes)
 * @returns {{ severity:'warning'|'blocker', id:string, message:string }[]}
 */
export function exportWarnings(job, env = {}) {
  const out = [];
  const frames = Math.max(0, job.seconds) * job.fps;
  const mp = (job.width * job.height) / 1e6;
  if (env.deviceMemory > 0 && env.deviceMemory <= 2 && (mp > 1 || job.seconds > 120)) out.push({ severity: 'warning', id: 'memory-device', message: `This device reports about ${env.deviceMemory} GB of memory. A long or Full HD export may fail here: try 720p, a lower frame rate or a shorter video.` });
  else if (env.deviceMemory > 0 && env.deviceMemory <= 4 && frames > 36_000) out.push({ severity: 'warning', id: 'memory-long', message: `This is a long export for a device with about ${env.deviceMemory} GB of memory. If it stops, try 720p or 30 frames a second.` });
  if (env.heapLimit > 0 && env.heapLimit < 1.2e9 && frames > 18_000) out.push({ severity: 'warning', id: 'memory-heap', message: 'This browser tab has a small memory limit for a video this long. Close other tabs, or export a shorter part.' });
  if (frames > 108_000) out.push({ severity: 'warning', id: 'very-long', message: 'This is a very long export. It runs in this tab, so keep the tab open until it finishes.' });
  if (env.storageFree >= 0 && Number.isFinite(env.storageFree) && job.bytes > 0) {
    // The render and the finishing pass hold the file in memory and may write it twice.
    if (job.bytes * 2 > env.storageFree) out.push({ severity: 'blocker', id: 'storage-full', message: `This device has about ${formatBytes(env.storageFree)} of browser storage left and the export may need about ${formatBytes(job.bytes * 2)}. Free some space first.` });
    else if (job.bytes * 6 > env.storageFree) out.push({ severity: 'warning', id: 'storage-low', message: `Browser storage is getting full (about ${formatBytes(env.storageFree)} left).` });
  }
  return out;
}

/** What this browser reports, as the numbers exportWarnings reads. Never throws. */
export async function readEnvironment(env = globalThis) {
  const out = {};
  try { const d = Number(env.navigator?.deviceMemory); if (d > 0) out.deviceMemory = d; } catch { /* not reported */ }
  try { const h = Number(env.performance?.memory?.jsHeapSizeLimit); if (h > 0) out.heapLimit = h; } catch { /* not reported */ }
  try { const e = await env.navigator?.storage?.estimate?.(); if (e && e.quota > 0) out.storageFree = Math.max(0, e.quota - (e.usage || 0)); } catch { /* not reported */ }
  return out;
}

// ---------------------------------------------------------------- one job at a time

/** Only one export or finishing job may run at once: start() returns null while one is running (a second click does nothing). */
export function createJobGuard() {
  let current = null;
  return {
    start(label = 'export') {
      if (current) return null;
      const controller = new AbortController();
      const job = { label, signal: controller.signal, done() { if (current === job) current = null; } };
      current = Object.assign(job, { controller });
      return job;
    },
    // Cancelling also releases the guard, so the next click (Retry) starts a new job even if the cancelled one never reaches its own done().
    cancel() { const job = current; current = null; job?.controller.abort(); },
    get active() { return current ? current.label : ''; },
  };
}

// ---------------------------------------------------------------- saving

/** A file name for the export: the campaign name, plus the size. */
export function exportFileName(name, output, { now = new Date() } = {}) {
  const o = normalizeOutput(output);
  const base = String(name || 'video').trim().replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'video';
  return `${base}-${o.resolution}-${o.fps}fps.${formatOf(o.format).ext}`;
}

/** The format a finished blob really is (the finishing pass makes MP4 whatever was chosen). */
export const formatOfBlob = (blob) => (/webm/.test(blob?.type || '') ? 'webm' : 'mp4');

/**
 * Save a finished blob. Where the browser has the File System Access picker the file is written straight to the chosen place (no second
 * copy in memory); otherwise it is a normal download. Cancelling the picker is not an error.
 * @returns {Promise<{ via:'picker'|'download'|'cancelled' }>}
 */
export async function saveExport(blob, fileName, { env = globalThis, download } = {}) {
  const ext = fileName.split('.').pop();
  if (typeof env.showSaveFilePicker === 'function') {
    let w = null;
    try {
      const handle = await env.showSaveFilePicker({ suggestedName: fileName, types: [{ description: ext === 'webm' ? 'WebM video' : 'MP4 video', accept: { [blob.type || (ext === 'webm' ? 'video/webm' : 'video/mp4')]: [`.${ext}`] } }] });
      w = await handle.createWritable();
    } catch (err) {
      if (err?.name === 'AbortError') return { via: 'cancelled' };
      // Anything else (blocked, no permission): fall back to a normal download below.
    }
    if (w) { await writeBlobToWritable(w, blob); return { via: 'picker' }; } // a failed write throws the original error and leaves no partial file
  }
  const d = download || ((await import('../editor/remotion/exportClient.js')).downloadBlob);
  d(blob, fileName);
  return { via: 'download' };
}
