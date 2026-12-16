/**
 * Animated GIF preview of a short section. Free and in the browser (the `gifenc` encoder the outreach thumbnails already
 * use); nothing is uploaded. Explicit user action only, download only.
 *
 * Pure planning + orchestration live here so they are unit-testable; the DOM bits (a hidden video element, a canvas)
 * are thin wrappers that pass their work in through `seek` / `grab`.
 */
import { clamp } from './playbackCore.js';
import { encodeGifBytes } from '../outreach/gifEncode.js';

export const GIF_LIMITS = Object.freeze({ maxSeconds: 5, defaultSeconds: 3, fps: 10, maxWidth: 480, maxFrames: 60, maxBytes: 5 * 1024 * 1024 });

export class GifError extends Error {
  constructor(reason, message) { super(message); this.name = 'GifError'; this.reason = reason; }
}

/** Even-free size that fits `maxWidth` and keeps the aspect ratio. Never upscales. */
export function fitGifSize(width, height, maxWidth = GIF_LIMITS.maxWidth) {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const k = Math.min(1, maxWidth / width);
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/**
 * Which moments to grab. `start` and `seconds` are clamped to the media; the section is never longer than
 * GIF_LIMITS.maxSeconds and never more than GIF_LIMITS.maxFrames frames.
 * @returns {{ times: number[], fps: number, seconds: number }}
 */
export function planGifFrames(duration, start = 0, { seconds = GIF_LIMITS.defaultSeconds, fps = GIF_LIMITS.fps, maxFrames = GIF_LIMITS.maxFrames } = {}) {
  if (!Number.isFinite(duration) || duration <= 0) return { times: [], fps, seconds: 0 };
  const s = clamp(Number.isFinite(start) ? start : 0, 0, Math.max(0, duration - 0.1));
  const len = clamp(Number.isFinite(seconds) ? seconds : GIF_LIMITS.defaultSeconds, 0.2, GIF_LIMITS.maxSeconds);
  const real = Math.min(len, duration - s);
  const rate = clamp(fps, 2, 15);
  const count = Math.max(1, Math.min(maxFrames, Math.round(real * rate)));
  const step = real / count;
  return { times: Array.from({ length: count }, (_, i) => Math.min(duration, s + i * step)), fps: count / real, seconds: real };
}

/**
 * Grab each planned frame in turn. Stops promptly when `signal` aborts.
 * @param {{ times:number[], seek:(t:number)=>Promise<void>, grab:()=>Uint8ClampedArray, onProgress?:(done:number,total:number)=>void, signal?:AbortSignal }} o
 */
export async function collectFrames({ times, seek, grab, onProgress, signal }) {
  const frames = [];
  for (let i = 0; i < times.length; i += 1) {
    if (signal?.aborted) throw new GifError('cancelled', 'GIF cancelled.');
    await seek(times[i]);
    if (signal?.aborted) throw new GifError('cancelled', 'GIF cancelled.');
    frames.push(grab(i));
    onProgress?.(i + 1, times.length);
  }
  return frames;
}

/** RGBA frames -> GIF bytes, made smaller if it is over `maxBytes`. Throws GifError('too-large') if it still is. */
export async function encodeFrames(frames, width, height, fps, { maxBytes = GIF_LIMITS.maxBytes } = {}) {
  if (!frames.length || !width || !height) throw new GifError('empty', 'There were no frames to make a GIF from.');
  const bytes = await encodeGifBytes(frames, width, height, fps, { maxBytes });
  if (bytes.length > maxBytes) {
    throw new GifError('too-large', 'That GIF is too big. Try a shorter section.');
  }
  return new Blob([bytes], { type: 'image/gif' });
}

export const gifFileName = (base, seconds) => {
  const stem = String(base || 'preview').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'preview';
  const s = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  return `${stem}-${String(Math.floor(s / 60)).padStart(2, '0')}m${String(s % 60).padStart(2, '0')}s.gif`;
};

const seekTo = (video, t) => new Promise((resolve, reject) => {
  const done = () => { video.removeEventListener('seeked', done); video.removeEventListener('error', fail); resolve(); };
  const fail = () => { video.removeEventListener('seeked', done); video.removeEventListener('error', fail); reject(new GifError('load', "The video couldn't be read for the GIF.")); };
  video.addEventListener('seeked', done);
  video.addEventListener('error', fail);
  video.currentTime = t;
});

const blockedMessage = "This video's host doesn't allow frames to be read from the browser (cross-origin restriction), so a GIF can't be made from it.";

/**
 * GIF of a plain video: a hidden copy of the video is seeked, so the one the viewer is watching is never disturbed.
 * @param {HTMLVideoElement} source  the visible video (only its URL, size and position are read)
 */
export async function gifFromVideo(source, { start = source?.currentTime || 0, seconds, onProgress, signal, maxBytes } = {}) {
  if (!source || !source.videoWidth || !source.videoHeight) throw new GifError('not-ready', 'Wait for the video to load, then try again.');
  const plan = planGifFrames(source.duration, start, { seconds });
  if (!plan.times.length) throw new GifError('not-ready', 'Wait for the video to load, then try again.');
  const { width, height } = fitGifSize(source.videoWidth, source.videoHeight);
  const video = document.createElement('video');
  video.muted = true; video.preload = 'auto'; video.playsInline = true;
  if (source.crossOrigin) video.crossOrigin = source.crossOrigin;
  video.src = source.currentSrc || source.src;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  try {
    await new Promise((resolve, reject) => {
      if (video.readyState >= 2) { resolve(); return; }
      video.addEventListener('loadeddata', resolve, { once: true });
      video.addEventListener('error', () => reject(new GifError('load', "The video couldn't be read for the GIF.")), { once: true });
    });
    const frames = await collectFrames({
      times: plan.times,
      seek: (t) => seekTo(video, t),
      grab: () => {
        ctx.drawImage(video, 0, 0, width, height);
        try { return new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data); } catch { throw new GifError('blocked', blockedMessage); }
      },
      onProgress: (d, n) => onProgress?.(d / n * 0.8),
      signal,
    });
    onProgress?.(0.85);
    const blob = await encodeFrames(frames, width, height, plan.fps, { maxBytes });
    onProgress?.(1);
    return { blob, seconds: plan.seconds, width, height, frames: frames.length };
  } finally {
    video.removeAttribute('src'); video.load?.();
  }
}

/** A PNG (or any image) blob -> RGBA at GIF size. Used for frames rendered by the Remotion player. */
export async function blobToRgba(blob, maxWidth = GIF_LIMITS.maxWidth) {
  const bmp = await createImageBitmap(blob);
  try {
    const { width, height } = fitGifSize(bmp.width, bmp.height, maxWidth);
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0, width, height);
    return { rgba: new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data), width, height };
  } finally { bmp.close?.(); }
}
