/**
 * Face detection on the user's device: MediaPipe FaceLandmarker (Apache-2.0),
 * 478-point mesh incl. irises. The model `face_landmarker.task` (3,758,596 bytes,
 * float16) comes from Google's public MediaPipe model bucket once and is then
 * cached in the browser.
 */
import { FreeEditError } from '../canvasOps.js';
import { fetchModelBytes } from './modelCache.js';
import { loadMediaPipe } from './mediapipeRuntime.js';

export const FACE_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
export const FACE_MODEL_BYTES = 3_758_596;
export const MAX_FACES = 5;

let landmarkerPromise = null;

async function getLandmarker(onProgress, signal) {
  if (landmarkerPromise) return landmarkerPromise;
  landmarkerPromise = (async () => {
    const [{ vision, fileset }, bytes] = await Promise.all([
      loadMediaPipe(),
      fetchModelBytes(FACE_MODEL_URL, FACE_MODEL_BYTES, { label: 'face model', signal, onProgress: (f) => onProgress?.({ stage: 'downloading', progress: f * 0.9, message: `Downloading the face model (first time only, about 4 MB)… ${Math.round(f * 100)}%` }) }),
    ]);
    onProgress?.({ stage: 'loading', progress: 0.92, message: 'Starting the face model…' });
    return vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: bytes, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numFaces: MAX_FACES,
      minFaceDetectionConfidence: 0.4,
      minFacePresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
      outputFaceBlendshapes: false,
    });
  })();
  landmarkerPromise.catch(() => { landmarkerPromise = null; });
  return landmarkerPromise;
}

/**
 * Find faces. `source`: ImageBitmap / canvas. Returns one array of {x,y} (pixel
 * coordinates of `width`×`height`) per face, biggest face first.
 */
export async function detectFaces(source, width, height, { onProgress, signal, maxFaces = MAX_FACES } = {}) {
  let landmarker;
  try { landmarker = await getLandmarker(onProgress, signal); } catch (err) {
    if (err instanceof FreeEditError) throw err;
    throw new FreeEditError(`The face model could not start: ${err?.message || err}`, 'model');
  }
  if (signal?.aborted) throw new FreeEditError('Cancelled.', 'cancelled');
  const result = landmarker.detect(source);
  const faces = (result.faceLandmarks || []).map((pts) => pts.map((p) => ({ x: p.x * width, y: p.y * height })));
  const area = (lm) => { let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity; for (const p of lm) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; } return (x1 - x0) * (y1 - y0); };
  return faces.sort((a, b) => area(b) - area(a)).slice(0, maxFaces);
}

export function disposeFaceLandmarker() {
  landmarkerPromise?.then((l) => l.close()).catch(() => {});
  landmarkerPromise = null;
}
