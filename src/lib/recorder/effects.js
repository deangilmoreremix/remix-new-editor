// src/lib/recorder/effects.js
//
// Live camera effects, applied while recording so the take (and every AI intro made from it)
// shows what you saw: background blur, a virtual background (built-in or your own image),
// appearance touch-up and mirror. Free and on-device: the person is separated from the room
// with MediaPipe's Selfie Segmenter (@mediapipe/tasks-vision, Apache-2.0), and the frame is
// composited on a canvas whose stream replaces the camera's video track (audio is kept).

// Bundled by Vite from node_modules (14 MB WASM, not committed); the model is self-hosted.
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

import { createCorrector, statusLine } from './eyeCorrect.js';
import { createEyeRenderer } from './eyeCorrectRender.js';
// The Face Landmarker (eyeLandmarker.js, the studio's one shared face task) is imported only when the experimental eye adjustment is switched on.

export const SEGMENTER_MODEL = '/recorder/models/selfie_segmenter.tflite';

export const BUILTIN_BACKGROUNDS = [
  { id: 'office', label: 'Office', src: '/recorder/backgrounds/office.svg' },
  { id: 'studio', label: 'Studio', src: '/recorder/backgrounds/studio.svg' },
  { id: 'gradient', label: 'Gradient', src: '/recorder/backgrounds/gradient.svg' },
];

const STORE_KEY = 'recorder-camera-effects';

const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

/**
 * Effect settings with defaults. mode: 'none' | 'blur' | 'background'.
 * bgKind: 'image' | 'video' (a looping video background, never saved). bgScale/bgX/bgY place the
 * background (1 = fills the frame, x/y -1..1 slide it when scaled up), bgBrightness dims or lifts it,
 * shadow drops a soft shadow behind the person, edge softens the cut-out edge, smooth reduces mask
 * flicker between frames, compare shows the original on the left half (preview only, never saved).
 */
export function effectsSettings(e = {}) {
  const mode = ['blur', 'background'].includes(e.mode) ? e.mode : 'none';
  const background = typeof e.background === 'string' && e.background ? e.background : 'office';
  return {
    mode,
    background,
    blur: Math.max(0, Math.min(1, Number(e.blur ?? 0.6))),
    touchUp: Math.max(0, Math.min(1, Number(e.touchUp) || 0)),
    mirror: !!e.mirror,
    bgKind: e.bgKind === 'video' ? 'video' : 'image',
    bgScale: clamp(e.bgScale, 1, 3, 1),
    bgX: clamp(e.bgX, -1, 1, 0),
    bgY: clamp(e.bgY, -1, 1, 0),
    bgBrightness: clamp(e.bgBrightness, 0.2, 1.8, 1),
    shadow: clamp(e.shadow, 0, 1, 0),
    edge: clamp(e.edge, 0, 1, 0.5),
    smooth: clamp(e.smooth, 0, 0.9, 0.5),
    compare: !!e.compare,
    // The presenter themselves: zoom in on the camera picture (1 = as it is, centred) and lift or dim it. Both are recorded.
    zoom: clamp(e.zoom, 1, 2.5, 1),
    brightness: clamp(e.brightness, 0.5, 1.5, 1),
    // EXPERIMENTAL small gaze adjustment (eyeCorrect.js). Off by default and never remembered as on (see saveEffects):
    // it changes how the eyes look in the recording, so it needs an explicit opt-in every time it is switched on.
    eyeCorrect: e.eyeCorrect === true,
    eyeStrength: clamp(e.eyeStrength, 0, 1, 0.3),
  };
}

/** The part of the camera picture a zoom shows: `base` shrunk about its centre. */
export function zoomRect(base, zoom = 1) {
  const z = Math.max(1, Number(zoom) || 1);
  if (z === 1) return base;
  const w = base.w / z;
  const h = base.h / z;
  return { x: base.x + (base.w - w) / 2, y: base.y + (base.h - h) / 2, w, h };
}

/** Does anything need processing? (Off by default: the camera is passed through untouched.) */
export const effectsActive = (s) => s.mode !== 'none' || s.touchUp > 0 || s.mirror || (s.zoom ?? 1) > 1 || (s.brightness ?? 1) !== 1 || !!s.eyeCorrect;
export const needsSegmentation = (s) => s.mode !== 'none';

/** The image URL for a background setting: a built-in id, or an uploaded image's data URL. */
export function backgroundSrc(background) {
  const builtin = BUILTIN_BACKGROUNDS.find((b) => b.id === background);
  if (builtin) return builtin.src;
  return /^(data:image\/|blob:|https:\/\/)/.test(String(background)) ? background : BUILTIN_BACKGROUNDS[0].src;
}

/**
 * The experimental eye adjustment is opted into again every time, and lives only in this page (never in storage).
 * The camera panel of the recorder app reads and writes it here.
 */
let eyeSession = false;
export const getEyeSession = () => eyeSession;
export const setEyeSession = (on) => { eyeSession = on === true; };

export function loadEffects(storage = globalThis.localStorage) {
  try { return effectsSettings({ ...JSON.parse(storage?.getItem(STORE_KEY) || '{}'), eyeCorrect: false }); } catch { return effectsSettings(); }
}

export function saveEffects(s, storage = globalThis.localStorage) {
  // Uploaded backgrounds are data URLs; keep them out of storage when too large. A video background is a
  // temporary object URL and compare is a preview aid, so neither is remembered.
  const { compare, ...rest } = s; // eslint-disable-line no-unused-vars
  rest.eyeCorrect = false; // the experimental eye adjustment is never remembered as on: it is opted into again each time
  let keep = String(rest.background).length > 1_500_000 ? { ...rest, background: 'office' } : rest;
  if (keep.bgKind === 'video') keep = { ...keep, bgKind: 'image', background: 'office' };
  try { storage?.setItem(STORE_KEY, JSON.stringify(keep)); } catch { /* storage full or blocked */ }
}

/** Where a background of iw x ih is drawn in a w x h frame: fills it (cover), then scaled and slid. */
export function backgroundRect(iw, ih, w, h, { scale = 1, x = 0, y = 0 } = {}) {
  const s = Math.max(w / iw, h / ih) * Math.max(1, scale);
  const dw = iw * s;
  const dh = ih * s;
  // Sliding is limited to the part that overflows the frame, so no edge of the picture ever shows.
  return { dx: (w - dw) / 2 + (x * (dw - w)) / 2, dy: (h - dh) / 2 + (y * (dh - h)) / 2, dw, dh };
}

const cover = (ctx, img, w, h, place) => {
  const iw = img.videoWidth || img.naturalWidth || img.width;
  const ih = img.videoHeight || img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const { dx, dy, dw, dh } = backgroundRect(iw, ih, w, h, place);
  ctx.drawImage(img, dx, dy, dw, dh);
};

/**
 * Temporal smoothing of the person mask (flicker reduction): each pixel is blended with the previous
 * frame's value, `amount` 0 = no smoothing, 0.9 = heavy. Returns a Float32Array to use this frame;
 * resets when the mask size changes. Pure, no browser needed.
 */
export function createMaskSmoother() {
  let prev = null;
  return (confidence, amount) => {
    if (!(amount > 0) || !prev || prev.length !== confidence.length) {
      prev = Float32Array.from(confidence);
      return prev;
    }
    for (let i = 0; i < confidence.length; i += 1) prev[i] = prev[i] * amount + confidence[i] * (1 - amount);
    return prev;
  };
}

/**
 * Draw one processed frame. `person` is a canvas holding just the person (the frame masked by
 * the segmentation), or null when segmentation isn't needed. Pure canvas calls, testable with a
 * fake context.
 */
export function compositeFrame(ctx, { frame, original = frame, person = null, settings, backgroundImage = null, width, height }) {
  ctx.save();
  if (settings.mirror) ctx.setTransform(-1, 0, 0, 1, width, 0);
  const zoom = settings.zoom ?? 1;
  const view = zoom > 1 ? zoomRect({ x: 0, y: 0, w: width, h: height }, zoom) : null; // the person mask shares the camera's geometry
  const put = (img) => (view ? ctx.drawImage(img, view.x, view.y, view.w, view.h, 0, 0, width, height) : ctx.drawImage(img, 0, 0, width, height));
  const bright = settings.bgBrightness ?? 1;
  const me = settings.brightness ?? 1; // the presenter's own brightness
  const drawPerson = () => {
    if (me !== 1) ctx.filter = `brightness(${me})`;
    if ((settings.shadow ?? 0) > 0) {
      ctx.shadowColor = `rgba(0,0,0,${(0.25 + settings.shadow * 0.5).toFixed(2)})`;
      ctx.shadowBlur = Math.round(8 + settings.shadow * 40);
      ctx.shadowOffsetY = Math.round(settings.shadow * 12);
    }
    put(person);
    ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    if (me !== 1) ctx.filter = 'none';
  };
  if (settings.mode === 'background' && person) {
    if (settings.mirror) ctx.setTransform(1, 0, 0, 1, 0, 0); // backgrounds (text, logos) stay readable
    if (bright !== 1) ctx.filter = `brightness(${bright})`;
    if (backgroundImage) cover(ctx, backgroundImage, width, height, { scale: settings.bgScale, x: settings.bgX, y: settings.bgY });
    else { ctx.fillStyle = '#20232a'; ctx.fillRect(0, 0, width, height); }
    if (bright !== 1) ctx.filter = 'none';
    if (settings.mirror) ctx.setTransform(-1, 0, 0, 1, width, 0);
    drawPerson();
  } else if (settings.mode === 'blur' && person) {
    ctx.filter = `blur(${Math.round(4 + settings.blur * 20)}px)${bright !== 1 ? ` brightness(${bright})` : ''}`;
    put(frame);
    ctx.filter = 'none';
    drawPerson();
  } else {
    if (me !== 1) ctx.filter = `brightness(${me})`;
    put(frame);
    if (me !== 1) ctx.filter = 'none';
  }
  if (settings.touchUp > 0) {
    // Touch-up: a softened copy of the person (or the whole frame) blended over, a little brighter.
    ctx.globalAlpha = 0.25 + settings.touchUp * 0.45;
    ctx.filter = `blur(${(1 + settings.touchUp * 2.5).toFixed(1)}px) brightness(${(1 + settings.touchUp * 0.06).toFixed(3)})`;
    put(person || frame);
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
  }
  if (settings.compare) {
    // Before and after: the untouched camera on the left half, the result on the right.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(0, 0, width / 2, height);
    ctx.clip();
    if (settings.mirror) ctx.setTransform(-1, 0, 0, 1, width, 0);
    ctx.filter = 'none';
    ctx.drawImage(original, 0, 0, width, height);
  }
  ctx.restore();
  if (settings.compare) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(width / 2) - 1, 0, 2, height);
    ctx.restore();
  }
}

/** Person confidence (0..1 per pixel) → an alpha mask ImageData. */
export function maskToImageData(confidence, width, height, ImageDataCtor = globalThis.ImageData, edge = 0.5) {
  const data = new Uint8ClampedArray(width * height * 4);
  // A soft ramp keeps hair edges instead of a hard cut-out. edge 0.5 = the default ramp (0.25..0.75);
  // 0 = a sharp cut, 1 = a wide feather.
  const ramp = 0.15 + Math.max(0, Math.min(1, edge)) * 0.7;
  const lo = 0.5 - ramp / 2;
  for (let i = 0; i < width * height; i += 1) {
    const a = Math.max(0, Math.min(1, (confidence[i] - lo) / ramp));
    data[i * 4 + 3] = Math.round(a * 255);
  }
  return new ImageDataCtor(data, width, height);
}

let segmenterPromise = null;

/** The shared MediaPipe segmenter (GPU where available, else CPU). */
export function getSegmenter() {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const { ImageSegmenter } = await import('@mediapipe/tasks-vision');
      const fileset = { wasmLoaderPath, wasmBinaryPath };
      const make = (delegate) => ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: SEGMENTER_MODEL, delegate },
        runningMode: 'VIDEO',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
      try { return await make('GPU'); } catch { return make('CPU'); }
    })().catch((err) => { segmenterPromise = null; throw err; });
  }
  return segmenterPromise;
}

const loadImage = (src) => new Promise((resolve) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = src;
});

/**
 * Wrap a camera stream with effects. Returns { stream, update(settings), stop() }. With no
 * effect on, the original stream is returned untouched. Stopping the returned video track also
 * stops the camera, unless `deps.keepSource` (a live preview that gets rebuilt when settings
 * change). `deps.always` processes even with no effect on. `deps.segmenter` is injectable.
 */
export async function applyCameraEffects(source, settings, deps = {}) {
  let s = effectsSettings(settings);
  const videoTrack = source.getVideoTracks()[0];
  if (!videoTrack || (!effectsActive(s) && !deps.always)) {
    return { stream: source, update: () => {}, stop: () => { if (!deps.keepSource) source.getTracks().forEach((t) => t.stop()); }, passthrough: true, eyeStatus: () => null, eyeStats: () => ({ frames: 0, avgStepMs: 0, inferenceMs: 0, interval: 0 }) };
  }
  const doc = deps.document || document;
  const video = doc.createElement('video');
  video.muted = true; video.playsInline = true;
  video.srcObject = new globalThis.MediaStream([videoTrack]);
  await video.play().catch(() => {});
  if (!video.videoWidth) await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));
  const width = video.videoWidth || 1280;
  const height = video.videoHeight || 720;

  const canvas = doc.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  const personCanvas = doc.createElement('canvas');
  personCanvas.width = width; personCanvas.height = height;
  const pctx = personCanvas.getContext('2d');
  const maskCanvas = doc.createElement('canvas');
  const mctx = maskCanvas.getContext('2d');

  // ---- Experimental small gaze adjustment (eyeCorrect.js). Everything below is inert unless settings.eyeCorrect is on. ----
  // The camera frame is copied to `eye.canvas` and only the two eye openings are edited there; that frame then replaces the
  // raw camera frame in every later step, so the preview and the recording show the same thing. The "original" for the
  // before/after split still comes from the untouched video.
  const eye = {
    handle: null, // the shared Face Landmarker (eyeLandmarker.js)
    corrector: createCorrector(),
    renderer: null, canvas: null, ctx: null,
    last: null, lastAt: -Infinity, interval: 80, ema: 0, // the landmarks run ~12 Hz and the last result is reused in between
    status: null, reportedAt: 0, reportedKey: '', error: null, frames: 0, stepMs: 0,
  };
  const releaseEye = () => {
    eye.handle?.release(); eye.handle = null;
    eye.renderer?.dispose(); eye.renderer = null;
    if (eye.canvas) { eye.canvas.width = 0; eye.canvas.height = 0; }
    eye.canvas = null; eye.ctx = null; eye.last = null; eye.lastAt = -Infinity;
    eye.corrector.reset();
  };
  const reportEye = (full, force = false) => {
    // Only the summary leaves this function (the eye polygons stay inside the pipeline).
    const st = full && { state: full.state, reason: full.reason, confidence: full.confidence, fade: full.fade, maxShift: full.maxShift };
    eye.status = st;
    const now = performance.now();
    const key = `${st?.state}|${st?.reason}|${Math.round((st?.confidence ?? 0) * 20)}`;
    if (!force && key === eye.reportedKey && now - eye.reportedAt < 500) return;
    eye.reportedKey = key; eye.reportedAt = now;
    deps.onEyeStatus?.(st ? { ...st, text: statusLine(st) } : null);
  };

  let segmenter = deps.segmenter || null;
  let background = null;
  let bgVideo = null;
  const smoother = createMaskSmoother();
  const releaseBgVideo = () => { if (bgVideo) { bgVideo.pause?.(); bgVideo.removeAttribute?.('src'); bgVideo.srcObject = null; bgVideo = null; } };
  const prepare = async () => {
    if (needsSegmentation(s) && !segmenter) segmenter = await getSegmenter();
    if (s.eyeCorrect && !eye.handle) {
      try {
        // The model and engine are fetched here, the first time the feature is on, and never otherwise.
        eye.handle = await (deps.acquireLandmarker || (async () => (await import('./eyeLandmarker.js')).acquireFaceLandmarker()))();
        eye.error = null;
        if (stopped) { releaseEye(); return; } // the take ended while the model was loading
      } catch (err) {
        eye.error = err; eye.handle = null;
        deps.onEyeStatus?.({ state: 'bypassed', reason: 'unavailable', confidence: 0, text: 'Eye adjustment is not available in this browser, so the camera is recorded as it is.' });
      }
    } else if (!s.eyeCorrect && (eye.handle || eye.status)) { releaseEye(); reportEye(null, true); }
    eye.corrector.setSettings({ strength: s.eyeStrength });
    releaseBgVideo();
    if (s.mode === 'background' && s.bgKind === 'video' && /^(blob:|data:video\/)/.test(s.background)) {
      // A looping video as the virtual background; plays on the same clock as the camera.
      bgVideo = doc.createElement('video');
      bgVideo.muted = true; bgVideo.loop = true; bgVideo.playsInline = true;
      bgVideo.src = s.background;
      await bgVideo.play().catch(() => {});
      background = bgVideo;
    } else {
      background = s.mode === 'background' ? await loadImage(backgroundSrc(s.background)) : null;
    }
  };
  let stopped = false;
  await prepare();

  let lastTs = -1;
  const draw = () => {
    if (stopped) return;
    let person = null;
    let frameSrc = video; // the camera picture, or the copy with the adjusted eyes
    if (s.eyeCorrect && eye.handle && video.readyState >= 2) {
      const t0 = performance.now();
      let fresh = false;
      if (t0 - eye.lastAt >= eye.interval) {
        eye.last = eye.handle.detect(video, t0);
        eye.lastAt = t0; fresh = true;
        // Keep the model's share of the frame budget small: slow machines look less often.
        eye.ema = eye.ema ? eye.ema * 0.8 + eye.handle.stats.lastMs * 0.2 : eye.handle.stats.lastMs;
        eye.interval = Math.min(300, Math.max(80, eye.ema * 6)); // at most about a sixth of the time is spent looking (12 Hz on a fast machine, 3 Hz at worst)
      }
      const st = eye.corrector.step({ landmarks: eye.last?.landmarks || null, blendshapes: eye.last?.blendshapes || null, fresh, width, height, now: t0 });
      if (st.active) {
        if (!eye.canvas) {
          eye.canvas = doc.createElement('canvas'); eye.canvas.width = width; eye.canvas.height = height;
          eye.ctx = eye.canvas.getContext('2d'); eye.renderer = createEyeRenderer({ document: doc });
        }
        eye.ctx.drawImage(video, 0, 0, width, height);
        eye.renderer.apply(eye.ctx, st.eyes);
        frameSrc = eye.canvas;
      }
      eye.frames += 1; eye.stepMs += performance.now() - t0;
      reportEye(st);
    }
    if (needsSegmentation(s) && segmenter && video.readyState >= 2) {
      const ts = Math.max(lastTs + 1, Math.round(performance.now()));
      lastTs = ts;
      const result = segmenter.segmentForVideo(video, ts);
      const mask = result?.confidenceMasks?.[0];
      if (mask) {
        const mw = mask.width; const mh = mask.height;
        if (maskCanvas.width !== mw || maskCanvas.height !== mh) { maskCanvas.width = mw; maskCanvas.height = mh; }
        mctx.putImageData(maskToImageData(smoother(mask.getAsFloat32Array(), s.smooth), mw, mh, globalThis.ImageData, s.edge), 0, 0);
        result.close?.();
        pctx.globalCompositeOperation = 'copy';
        pctx.drawImage(frameSrc, 0, 0, width, height);
        pctx.globalCompositeOperation = 'destination-in';
        pctx.imageSmoothingEnabled = true;
        pctx.drawImage(maskCanvas, 0, 0, width, height);
        pctx.globalCompositeOperation = 'source-over';
        person = personCanvas;
      }
    }
    compositeFrame(ctx, { frame: frameSrc, original: video, person, settings: s, backgroundImage: background, width, height });
    schedule();
  };
  const schedule = () => {
    if (stopped) return;
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(draw);
    else setTimeout(draw, 33);
  };
  draw();

  const out = canvas.captureStream(30);
  const outTrack = out.getVideoTracks()[0];
  const stop = () => {
    if (stopped) return;
    stopped = true;
    video.srcObject = null;
    releaseBgVideo();
    releaseEye();
    if (!deps.keepSource) source.getTracks().forEach((t) => t.stop());
  };
  // Whoever stops the recorded track (end of take, closing the recorder) also releases the camera.
  const nativeStop = outTrack.stop.bind(outTrack);
  outTrack.stop = () => { nativeStop(); stop(); };
  videoTrack.addEventListener('ended', () => { nativeStop(); stop(); outTrack.dispatchEvent(new Event('ended')); }, { once: true });
  const stream = new globalThis.MediaStream([outTrack, ...source.getAudioTracks()]);
  return {
    stream,
    update: async (next) => { s = effectsSettings(next); await prepare(); },
    stop: () => { nativeStop(); stop(); },
    passthrough: false,
    /** The live state of the experimental eye adjustment (null when off), and what it has cost per frame so far. */
    eyeStatus: () => (eye.status ? { ...eye.status, text: statusLine(eye.status) } : null),
    eyeStats: () => ({ frames: eye.frames, avgStepMs: eye.frames ? eye.stepMs / eye.frames : 0, inferenceMs: eye.handle?.stats.lastMs ?? 0, interval: eye.interval }),
  };
}
