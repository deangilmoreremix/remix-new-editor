// src/lib/thumbnailCore/video.js
//
// Video frame extraction for thumbnails and GIFs, the one version Video Outreach and the Thumbnail Designer share.
// Every wait ends: a seek that never completes is an error (or a cancel), not a hang.
import { coverPlacement } from './geometry.js';
import { makeCanvas, get2d } from './canvas.js';

export const abortError = () => Object.assign(new Error('Stopped'), { name: 'AbortError' });
export const SEEK_TIMEOUT_MS = 12000;

/** A video element ready for seeking (a CORS-enabled source is needed to export the canvas). */
/** Safari (WebKit) draws a BLANK picture from a video that is not in the page, so every seek looked the same. This puts the video in the page,
 *  invisible, out of the way and not clickable; release() takes it out again. Where there is no page (a worker, a test) it does nothing. */
export function attachHidden(v) {
  try {
    if (typeof document === 'undefined' || !document.body) return v;
    v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
    v.style.cssText = 'position:fixed;left:0;top:0;width:160px;height:90px;opacity:0.01;pointer-events:none;z-index:-1';
    document.body.appendChild(v);
  } catch { /* a detached video still works where the browser allows it */ }
  return v;
}

export function openVideo(src, { signal, timeoutMs = SEEK_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return; }
    const v = attachHidden(document.createElement('video'));
    v.crossOrigin = 'anonymous';
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    let timer = null;
    const off = () => { clearTimeout(timer); v.onloadedmetadata = null; v.onerror = null; signal?.removeEventListener('abort', onAbort); };
    const onAbort = () => { off(); release(v); reject(abortError()); };
    v.onloadedmetadata = () => { off(); resolve(v); };
    v.onerror = () => { off(); release(v); reject(new Error('Could not read the video for the thumbnail.')); };
    timer = setTimeout(() => { off(); release(v); reject(new Error('The video took too long to open.')); }, timeoutMs);
    signal?.addEventListener('abort', onAbort, { once: true });
    v.src = src;
  });
}

/** Lets go of a video's data (its element, buffer and object URL are freed). */
export function release(v) {
  try { v.pause?.(); v.removeAttribute?.('src'); v.load?.(); } catch { /* already released */ }
  try { v.remove?.(); } catch { /* not in the page */ }
}

/** Moves a video to time `t` and resolves when that picture is ready. Ends on error, release, cancel or timeout.
 *  After the seek, a browser that has requestVideoFrameCallback is asked for the next presented frame, so the picture drawn next is the
 *  decoded frame at `t` and not the one before it. It waits at most FRAME_READY_MS for that; a browser without it (Firefox before 132 and
 *  older Safari) draws straight after "seeked", as before. */
export const FRAME_READY_MS = 500;
export function seekTo(v, t, { signal, timeoutMs = SEEK_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return; }
    let timer = null; let ready = null; let handle = null;
    const off = () => {
      clearTimeout(timer); clearTimeout(ready);
      if (handle !== null) { try { v.cancelVideoFrameCallback?.(handle); } catch { /* already gone */ } handle = null; }
      for (const e of ['seeked', 'error', 'emptied', 'abort']) v.removeEventListener(e, e === 'seeked' ? seeked : e === 'error' ? fail : gone);
      signal?.removeEventListener('abort', cancel);
    };
    const done = () => { off(); resolve(); };
    const seeked = () => {
      clearTimeout(timer);
      if (typeof v.requestVideoFrameCallback !== 'function') { done(); return; }
      // The callback is asked for now, after the seek, so it reports the frame that the seek produced; the timer covers a browser that has already shown it.
      try { handle = v.requestVideoFrameCallback(() => { handle = null; done(); }); } catch { done(); return; }
      ready = setTimeout(done, FRAME_READY_MS);
    };
    const fail = () => { off(); reject(new Error('The video could not be read at that point.')); };
    // Releasing the video drops a queued seeked event, so a waiting seek must end here instead of hanging.
    const gone = () => { off(); reject(abortError()); };
    const cancel = () => { off(); reject(abortError()); };
    v.addEventListener('seeked', seeked); v.addEventListener('error', fail); v.addEventListener('emptied', gone); v.addEventListener('abort', gone);
    signal?.addEventListener('abort', cancel, { once: true });
    timer = setTimeout(() => { off(); reject(new Error('The video took too long to reach that point.')); }, timeoutMs);
    v.currentTime = Math.min(Math.max(0, t), Math.max(0, (v.duration || t) - 0.05));
  });
}

/** Draws `img` to fill the box (cover), keeping the focal point in view. */
export function drawCover(ctx, img, x, y, w, h, alignTop = false, focal = null) {
  const iw = img.videoWidth || img.naturalWidth || img.width;
  const ih = img.videoHeight || img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const p = coverPlacement(iw, ih, x, y, w, h, alignTop, focal);
  ctx.drawImage(img, p.x, p.y, p.w, p.h);
}

/** Video frames at `times`, each copied to a canvas of `width`×`height` (cover). The video is released when done. */
export async function grabFrames(src, times, { width = 600, height = 338, signal } = {}) {
  const v = await openVideo(src, { signal });
  try {
    const frames = [];
    for (const t of times) {
      await seekTo(v, t, { signal });
      const c = makeCanvas(width, height);
      drawCover(get2d(c), v, 0, 0, width, height);
      frames.push(c);
    }
    return frames;
  } finally { release(v); }
}

/** A still of the video at `at` seconds, as the open element (the caller releases it with `release`). */
export async function videoFrame(src, at = 1) {
  const v = await openVideo(src);
  await seekTo(v, Math.min(at, Math.max(0, (v.duration || at) - 0.1)));
  return v;
}
