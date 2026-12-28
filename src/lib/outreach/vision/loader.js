// src/lib/outreach/vision/loader.js
//
// One place that starts the MediaPipe tasks (face, gesture + hands, pose) on the user's device and turns their
// results into plain data, so the analysis code (faceCoach, handCoach, poseCoach, gestures) never touches the library
// and can be tested without a browser. Models come from `models.js`, are checked against their exact size and cached.
//
// IMAGE mode is for a frame taken from a recording (a seek, a draw to a canvas); VIDEO mode is for the live camera,
// where the library tracks from frame to frame and needs ever-increasing timestamps.
import { VISION_MODELS } from './models.js';
import { fetchModelBytes } from '../../freeImageEdit/ai/modelCache.js';

const abortError = () => Object.assign(new Error('Stopped'), { name: 'AbortError' });

const defaultRuntime = () => import('../../freeImageEdit/ai/mediapipeRuntime.js').then((m) => m.loadMediaPipe());

/** What each task is created with. Confidence is a little below the library default so a hand mid-gesture is not lost. */
export function taskOptions(kind, bytes, mode) {
  const base = { baseOptions: { modelAssetBuffer: bytes, delegate: 'CPU' }, runningMode: mode };
  switch (kind) {
    case 'face': return { ...base, numFaces: 4, minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4, minTrackingConfidence: 0.4, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true };
    case 'gesture': return { ...base, numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 };
    case 'pose': return { ...base, numPoses: 1, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4 };
    default: throw new Error(`Unknown vision task: ${kind}`);
  }
}

const CLASS = { face: 'FaceLandmarker', gesture: 'GestureRecognizer', pose: 'PoseLandmarker' };

const pts = (list) => (Array.isArray(list) ? list.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0, v: p.visibility })) : []);
const sideOf = (h) => (Array.isArray(h) && h[0] ? { side: h[0].categoryName || h[0].displayName || null, score: h[0].score ?? null } : { side: null, score: null });

/** Library result → plain data. Anything missing becomes an empty list, never an error. */
export function normalise(kind, r) {
  if (!r) return kind === 'pose' ? { poses: [] } : kind === 'face' ? { faces: [] } : { hands: [] };
  if (kind === 'face') {
    const faces = (r.faceLandmarks || []).map((lm, i) => {
      const blend = {};
      for (const c of r.faceBlendshapes?.[i]?.categories || []) blend[c.categoryName] = c.score;
      const m = r.facialTransformationMatrixes?.[i];
      return { pts: pts(lm), blend, matrix: m?.data ? Array.from(m.data) : null };
    });
    return { faces };
  }
  if (kind === 'gesture') {
    const hs = r.handedness || r.handednesses || [];
    return {
      hands: (r.landmarks || []).map((lm, i) => {
        const g = r.gestures?.[i]?.[0];
        return { pts: pts(lm), ...sideOf(hs[i]), gesture: g ? { name: g.categoryName, score: g.score } : null };
      }),
    };
  }
  return { poses: (r.landmarks || []).map((lm) => ({ pts: pts(lm) })) };
}

/**
 * @param {{ runtime?: ()=>Promise<{vision:any,fileset:any}>, fetchBytes?: typeof fetchModelBytes, models?: typeof VISION_MODELS }} [deps]
 */
export function createVisionLoader({ runtime = defaultRuntime, fetchBytes = fetchModelBytes, models = VISION_MODELS } = {}) {
  /** @type {Map<string, Promise<any>>} */
  const tasks = new Map();

  function get(kind, { mode = 'IMAGE', onProgress, signal } = {}) {
    const key = `${kind}:${mode}`;
    if (tasks.has(key)) return tasks.get(key);
    const model = models[kind];
    if (!model) return Promise.reject(new Error(`Unknown vision task: ${kind}`));
    const p = (async () => {
      const [{ vision, fileset }, bytes] = await Promise.all([
        runtime(),
        fetchBytes(model.url, model.bytes, { label: model.label, signal, onProgress: (f) => onProgress?.({ kind, stage: 'downloading', progress: f, message: `Downloading the ${model.label} (first time only, about ${model.mb} MB)… ${Math.round(f * 100)}%` }) }),
      ]);
      if (signal?.aborted) throw abortError();
      onProgress?.({ kind, stage: 'loading', progress: 1, message: `Starting the ${model.label}…` });
      return vision[CLASS[kind]].createFromOptions(fileset, taskOptions(kind, bytes, mode));
    })();
    p.catch(() => tasks.delete(key));
    tasks.set(key, p);
    return p;
  }

  /** Make sure the models are downloaded and started (one after another, so progress reads in order). */
  async function prepare(kinds, { mode = 'IMAGE', onProgress, signal } = {}) {
    for (const k of kinds) { if (signal?.aborted) throw abortError(); await get(k, { mode, onProgress, signal }); }
  }

  /**
   * Run one task on one frame.
   * @param {'face'|'gesture'|'pose'} kind
   * @param {any} source  canvas / ImageBitmap / video element
   * @param {{ mode?: 'IMAGE'|'VIDEO', ts?: number, signal?: AbortSignal }} [o]  `ts`: milliseconds, strictly increasing (VIDEO mode)
   */
  async function run(kind, source, { mode = 'IMAGE', ts = 0, signal } = {}) {
    const t = await get(kind, { mode, signal });
    if (signal?.aborted) throw abortError();
    // The gesture task names its calls `recognize…`; the others `detect…`.
    const result = mode === 'VIDEO'
      ? (kind === 'gesture' ? t.recognizeForVideo(source, ts) : t.detectForVideo(source, ts))
      : (kind === 'gesture' ? t.recognize(source) : t.detect(source));
    return normalise(kind, result);
  }

  /** Free a task (and with `mode`, only that mode's): the downloaded model file stays cached, only the running task goes. */
  function close(kind, mode) {
    for (const [key, p] of tasks) {
      if (kind && !key.startsWith(`${kind}:`)) continue;
      if (mode && !key.endsWith(`:${mode}`)) continue;
      p.then((t) => t.close?.()).catch(() => {});
      tasks.delete(key);
    }
  }

  return { get, prepare, run, close, loaded: (kind, mode = 'IMAGE') => tasks.has(`${kind}:${mode}`) };
}

/** The studio's shared loader. */
export const vision = createVisionLoader();
