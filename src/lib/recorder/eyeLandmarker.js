// src/lib/recorder/eyeLandmarker.js
//
// The recorder's face tracking for the experimental eye adjustment. It does NOT start a second engine: it takes part in the
// studio's one Face Landmarker (MediaPipe, `vision/loader.js`, VIDEO mode, the cached and size-checked model, the bundled
// WebAssembly), the same task the live coach and the eye-contact coach use. The task is started here only when the feature is
// switched on, a hold keeps it open while the adjustment uses it, and it is closed at the last release when nobody else
// (the coach) has been using it. It runs on the device (CPU/WebAssembly); nothing is uploaded.

const FACE = 'face';
const MODE = 'VIDEO';
const COACH_IDLE_MS = 1500; // the coach looks about 8 times a second; if nobody has looked for this long, nobody is using the task

let users = 0;

const spread = (lm) => {
  let x0 = 1; let x1 = 0; let y0 = 1; let y1 = 0;
  for (const p of lm) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  return (x1 - x0) * (y1 - y0);
};

/**
 * Take part in the shared Face Landmarker. `deps.vision` is injectable for tests (default: the studio's loader).
 * @returns {Promise<{ detect(video:CanvasImageSource, nowMs:number):{landmarks:any[]|null, blendshapes:any}|null, stats:{count:number,totalMs:number,lastMs:number}, release():void }>}
 */
export async function acquireFaceLandmarker(deps = {}) {
  const vision = deps.vision || (await import('../outreach/vision/loader.js')).vision;
  const release = vision.hold(FACE, MODE); // held before the load so a close asked for meanwhile waits
  users += 1;
  let task;
  try { task = await vision.get(FACE, { mode: MODE }); } catch (err) { users -= 1; release(); throw err; }
  const stats = { count: 0, totalMs: 0, lastMs: 0 };
  let released = false;
  return {
    stats,
    detect(video, nowMs) {
      if (released) return null;
      const ts = vision.stamp(FACE, MODE, nowMs, false); // timestamps grow across every user of the task
      const t0 = performance.now();
      let result;
      try { result = task.detectForVideo(video, ts); } catch { return null; }
      stats.lastMs = performance.now() - t0; stats.totalMs += stats.lastMs; stats.count += 1;
      const faces = result?.faceLandmarks || [];
      if (!faces.length) return { landmarks: null, blendshapes: null };
      // The task may follow several faces (the coach counts them); the adjustment edits the biggest one only.
      let at = 0;
      for (let i = 1; i < faces.length; i += 1) if (spread(faces[i]) > spread(faces[at])) at = i;
      return { landmarks: faces[at].map((p) => ({ x: p.x, y: p.y, z: p.z })), blendshapes: result.faceBlendshapes?.[at] || null };
    },
    release() {
      if (released) return;
      released = true;
      users -= 1;
      release();
      // Free the task when this was the last user and the coach is not using it; a coach that is running keeps it, and a
      // close the coach asked for while this held it has already happened at the release above.
      if (vision.idleFor(FACE, MODE) > COACH_IDLE_MS) vision.close(FACE, MODE);
    },
  };
}

/** For tests: how many adjustment users the shared task has. */
export const faceLandmarkerUsers = () => users;
