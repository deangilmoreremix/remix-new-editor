// Synthetic faces, hands and bodies for the vision tests: the same point layout the models return, with known answers.

/** A 4×4 head-pose matrix (column by column) from angles in degrees, rotation Z(roll)·Y(yaw)·X(pitch), with a scale. */
export function poseMatrix({ yaw = 0, pitch = 0, roll = 0, scale = 1 } = {}) {
  const r = (d) => (d * Math.PI) / 180;
  const [cy, sy, cx, sx, cz, sz] = [Math.cos(r(yaw)), Math.sin(r(yaw)), Math.cos(r(pitch)), Math.sin(r(pitch)), Math.cos(r(roll)), Math.sin(r(roll))];
  const R = [
    [cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz],
    [cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz],
    [-sy, sx * cy, cx * cy],
  ];
  const m = [];
  for (let c = 0; c < 4; c += 1) for (let rr = 0; rr < 4; rr += 1) m.push(c < 3 && rr < 3 ? R[rr][c] * scale : (c === 3 && rr === 3 ? 1 : 0));
  return m;
}

/**
 * A 478-point face. Every point sits inside a box of `w`×`h` around (cx, cy); the points the checks read are placed on
 * purpose. `roll` tilts the whole face (degrees, clockwise in the picture); `turn` moves the nose toward a cheek;
 * `gazeH`/`gazeV` place the irises inside the eyes (0.5 = centred).
 */
export function face({ cx = 0.5, cy = 0.42, w = 0.22, h = 0.34, roll = 0, turn = 0, gazeH = 0.5, gazeV = 0.5, irises = true } = {}) {
  const pts = Array.from({ length: irises ? 478 : 468 }, (_, i) => {
    const a = i * 2.39996; const rad = Math.sqrt(i / 478) * 0.5;
    return { x: cx + Math.cos(a) * rad * w, y: cy + Math.sin(a) * rad * h, z: 0 };
  });
  const ey = cy - 0.12 * h; const lid = 0.05 * h;
  const set = (i, x, y) => { pts[i] = { x, y, z: 0 }; };
  set(33, cx - 0.30 * w, ey); set(133, cx - 0.10 * w, ey);
  set(263, cx + 0.30 * w, ey); set(362, cx + 0.10 * w, ey);
  set(159, cx - 0.20 * w, ey - lid); set(145, cx - 0.20 * w, ey + lid);
  set(386, cx + 0.20 * w, ey - lid); set(374, cx + 0.20 * w, ey + lid);
  set(234, cx - 0.5 * w, cy); set(454, cx + 0.5 * w, cy);
  set(1, cx + turn * w, cy + 0.12 * h);
  if (irises) {
    set(468, cx - 0.30 * w + gazeH * 0.20 * w, ey - lid + gazeV * 2 * lid);
    set(473, cx + 0.10 * w + gazeH * 0.20 * w, ey - lid + gazeV * 2 * lid);
  }
  if (!roll) return pts;
  const t = (roll * Math.PI) / 180;
  return pts.map((p) => { const dx = p.x - cx; const dy = p.y - cy; return { ...p, x: cx + dx * Math.cos(t) - dy * Math.sin(t), y: cy + dx * Math.sin(t) + dy * Math.cos(t) }; });
}

/** One face as the loader returns it. */
export const faceRead = (opts = {}, { smile = 0, blink = 0, yaw = 0, pitch = 0, roll } = {}) => ({
  pts: face(opts),
  blend: { mouthSmileLeft: smile, mouthSmileRight: smile, eyeBlinkLeft: blink, eyeBlinkRight: blink },
  matrix: poseMatrix({ yaw, pitch, roll: roll ?? opts.roll ?? 0 }),
});

/** A frame with one face (or none) at time t. */
export const faceFrame = (t, opts, extra) => ({ t, faces: opts === null ? [] : [faceRead(opts, extra)], hands: [], poses: [] });

/**
 * 21 hand points with the wrist at (x, y). `fingers` says which of index/middle/ring/pinky are out (true) or curled
 * (false). The hand points up the picture.
 */
export function hand({ x = 0.5, y = 0.8, fingers = { index: true, middle: true, ring: true, pinky: true }, gesture = null, side = 'Right' } = {}) {
  const pts = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
  const set = (i, px, py) => { pts[i] = { x: px, y: py, z: 0 }; };
  set(0, x, y);
  [['index', 5, -0.03], ['middle', 9, 0], ['ring', 13, 0.03], ['pinky', 17, 0.06]].forEach(([name, mcp, dx]) => {
    const out = fingers[name];
    set(mcp, x + dx, y - 0.08);
    set(mcp + 1, x + dx, y - (out ? 0.13 : 0.12));
    set(mcp + 2, x + dx, y - (out ? 0.16 : 0.10));
    set(mcp + 3, x + dx, y - (out ? 0.19 : 0.095));
  });
  [1, 2, 3, 4].forEach((i, k) => set(i, x - 0.04 - k * 0.012, y - 0.03 - k * 0.012));
  return { pts, side, gesture };
}

/** A body with the shoulders at the given heights (image-left, image-right) and the nose at `noseX`. */
export function body({ left = 0.8, right = 0.8, noseX = 0.5, sx = [0.35, 0.65] } = {}) {
  const pts = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, v: 1 }));
  pts[0] = { x: noseX, y: 0.45, z: 0, v: 1 };
  pts[12] = { x: sx[0], y: left, z: 0, v: 1 };
  pts[11] = { x: sx[1], y: right, z: 0, v: 1 };
  return { pts };
}
