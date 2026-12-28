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
    case 'face1': return { ...base, numFaces: 1, minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4, minTrackingConfidence: 0.4, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true };
    case 'face': return { ...base, numFaces: 4, minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4, minTrackingConfidence: 0.4, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true };
    case 'gesture': return { ...base, numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 };
    case 'pose': return { ...base, numPoses: 1, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4 };
    default: throw new Error(`Unknown vision task: ${kind}`);
  }
}

const CLASS = { face: 'FaceLandmarker', face1: 'FaceLandmarker', gesture: 'GestureRecognizer', pose: 'PoseLandmarker' };
// `face1` is the face task for ONE face (numFaces 1), used by the eye adjustment. With more than one face the library
// re-detects on every frame; with one it tracks from the previous landmarks, which reads gaze steadier and costs less per frame.
// It is a separate running task but the same model file (one download, one cache entry) and the same bundled engine.
const MODEL_OF = { face1: 'face' };

const pts = (list) => (Array.isArray(list) ? list.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0, v: p.visibility })) : []);
const sideOf = (h) => (Array.isArray(h) && h[0] ? { side: h[0].categoryName || h[0].displayName || null, score: h[0].score ?? null } : { side: null, score: null });

/** Library result → plain data. Anything missing becomes an empty list, never an error. */
export function normalise(kind, r) {
  if (!r) return kind === 'pose' ? { poses: [] } : kind === 'face' || kind === 'face1' ? { faces: [] } : { hands: [] };
  if (kind === 'face' || kind === 'face1') {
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
  // Several features can share one running task (the live coach and the eye adjustment share the face task). `holds` counts
  // the ones that keep it open: a close() asked for while it is held waits for the last release. `clocks` keeps VIDEO-mode
  // timestamps growing across every user of a task; `lastRun` says how recently any of them looked.
  const holds = new Map();
  const deferred = new Set();
  const clocks = new Map();
  const lastRun = new Map();
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const drop = (key) => {
    const p = tasks.get(key);
    if (!p) return;
    p.then((t) => t.close?.()).catch(() => {});
    tasks.delete(key); clocks.delete(key); lastRun.delete(key); deferred.delete(key);
  };

  function get(kind, { mode = 'IMAGE', onProgress, signal } = {}) {
    const key = `${kind}:${mode}`;
    deferred.delete(key); // asked for again: a close that was waiting for the last release no longer applies
    if (tasks.has(key)) return tasks.get(key);
    const model = models[MODEL_OF[kind] || kind];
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
      ? (kind === 'gesture' ? t.recognizeForVideo(source, stamp(kind, mode, ts)) : t.detectForVideo(source, stamp(kind, mode, ts)))
      : (kind === 'gesture' ? t.recognize(source) : t.detect(source));
    return normalise(kind, result);
  }

  /** A timestamp for a VIDEO-mode call that is later than every earlier one on this task, whoever made it. `track` records the call as a use for idleFor(). */
  function stamp(kind, mode, ts, track = true) {
    const key = `${kind}:${mode}`;
    const t = Math.max(Math.round(ts), (clocks.get(key) ?? -1) + 1);
    clocks.set(key, t);
    if (track) lastRun.set(key, now()); // a user that only holds the task (the eye adjustment) passes track=false so it does not look like the coach
    return t;
  }

  /** Keep a running task open for another user. Returns a one-shot release; at the last release a deferred close happens. */
  function hold(kind, mode = 'IMAGE') {
    const key = `${kind}:${mode}`;
    holds.set(key, (holds.get(key) || 0) + 1);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const n = (holds.get(key) || 1) - 1;
      if (n > 0) { holds.set(key, n); return; }
      holds.delete(key);
      if (deferred.delete(key)) drop(key);
    };
  }

  /** Free a task (and with `mode`, only that mode's): the downloaded model file stays cached, only the running task goes. A held task is freed at its last release. */
  function close(kind, mode) {
    for (const key of [...tasks.keys()]) {
      if (kind && !key.startsWith(`${kind}:`)) continue;
      if (mode && !key.endsWith(`:${mode}`)) continue;
      if ((holds.get(key) || 0) > 0) { deferred.add(key); continue; }
      drop(key);
    }
  }

  return {
    get, prepare, run, close, hold, stamp, drop: (kind, mode) => drop(`${kind}:${mode}`),
    /** Milliseconds since anyone last ran this task (Infinity when it is not running). */
    idleFor: (kind, mode = 'IMAGE') => (lastRun.has(`${kind}:${mode}`) ? now() - lastRun.get(`${kind}:${mode}`) : Infinity),
    loaded: (kind, mode = 'IMAGE') => tasks.has(`${kind}:${mode}`),
  };
}

/** The studio's shared loader. */
export const vision = createVisionLoader();
