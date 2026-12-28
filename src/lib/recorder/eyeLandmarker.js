// src/lib/recorder/eyeLandmarker.js
//
// The recorder's face tracking for the experimental eye adjustment. It uses the studio's loader (`vision/loader.js`: the same
// cached, size-checked model file and the bundled WebAssembly, so no second download and no new dependency) but its OWN
// one-face VIDEO task (kind `face1`, numFaces 1). A task made for several faces re-detects every frame, which read a weak
// look-away about a third smaller and cost more per frame; with one face it tracks from the previous landmarks. The live coach
// keeps its four-face task (`face`, it counts people), so the two never share an instance: when only the adjustment is on, only
// the one-face task runs; when both are on, two tasks run (one per user). The task is started here only when the feature is
// switched on, a hold keeps it open while the adjustment uses it, and it is closed at the last release. It runs on the device
// (CPU/WebAssembly); nothing is uploaded.

const FACE = 'face1';
const MODE = 'VIDEO';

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
      // The task follows one face; if a result ever holds more, the adjustment edits the biggest one only.
      let at = 0;
      for (let i = 1; i < faces.length; i += 1) if (spread(faces[i]) > spread(faces[at])) at = i;
      return { landmarks: faces[at].map((p) => ({ x: p.x, y: p.y, z: p.z })), blendshapes: result.faceBlendshapes?.[at] || null };
    },
    release() {
      if (released) return;
      released = true;
      users -= 1;
      release();
      // Free the task at the last release: close() waits while another adjustment still holds it. The coach's own task
      // (`face`) is a different one and is not touched.
      vision.close(FACE, MODE);
    },
  };
}

/** For tests: how many adjustment users the one-face task has. */
export const faceLandmarkerUsers = () => users;
