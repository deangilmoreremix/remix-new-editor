// Pixel helpers for the caption and cue checks: grab one frame of a real MP4 with ffmpeg and measure what is drawn on it.
import { execFileSync } from 'node:child_process';

/** One decoded RGB frame at `t` seconds: { rgb: Buffer, W, H } */
export function grabFrame(file, t, W, H) {
  const rgb = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 256 * 1024 * 1024 });
  if (rgb.length < W * H * 3) throw new Error(`no frame at ${t}s (${rgb.length} bytes)`);
  return { rgb, W, H };
}
export function probeSize(file) {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,duration', '-of', 'json', file], { encoding: 'utf8' }));
  return { W: j.streams[0].width, H: j.streams[0].height, duration: Number(j.streams[0].duration) };
}
const dist = (r, g, b, c) => Math.max(Math.abs(r - c[0]), Math.abs(g - c[1]), Math.abs(b - c[2]));
/** Bounding box of everything that differs from the plain background colour by more than `tol`, and the share of the frame it covers. */
export function drawnBox({ rgb, W, H }, bg = [48, 48, 48], tol = 36) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    if (dist(rgb[i], rgb[i + 1], rgb[i + 2], bg) > tol) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (!n) return null;
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, cx: (x0 + x1) / 2 / W, cy: (y0 + y1) / 2 / H, top: y0 / H, bottom: (y1 + 1) / H, left: x0 / W, right: (x1 + 1) / W, pixels: n };
}
/** Pixels within `tol` of a colour (optionally only inside a box). */
export function countColor({ rgb, W, H }, color, tol = 40, box = null) {
  let n = 0;
  const [bx0, by0, bx1, by1] = box ? [box.x0, box.y0, box.x1, box.y1] : [0, 0, W - 1, H - 1];
  for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) { const i = (y * W + x) * 3; if (dist(rgb[i], rgb[i + 1], rgb[i + 2], color) <= tol) n++; }
  return n;
}
/** How many pixels of colour A have a pixel of colour B within `radius` px (an outline sits right against the letters). */
export function touching(frame, a, b, radius = 6, tol = 40) {
  const { rgb, W, H } = frame; let n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    if (dist(rgb[i], rgb[i + 1], rgb[i + 2], a) > tol) continue;
    let hit = false;
    for (let dy = -radius; dy <= radius && !hit; dy += 2) for (let dx = -radius; dx <= radius && !hit; dx += 2) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const j = (yy * W + xx) * 3; if (dist(rgb[j], rgb[j + 1], rgb[j + 2], b) <= tol) hit = true;
    }
    if (hit) n++;
  }
  return n;
}
/** Rows of text: the vertical runs of rows that contain drawn pixels (a wrapped caption has more than one). */
export function textRows({ rgb, W, H }, bg = [48, 48, 48], tol = 36, minGap = 4) {
  const rows = []; let start = -1, gap = 0;
  for (let y = 0; y < H; y++) {
    let any = false;
    for (let x = 0; x < W && !any; x += 1) { const i = (y * W + x) * 3; if (dist(rgb[i], rgb[i + 1], rgb[i + 2], bg) > tol) any = true; }
    if (any) { if (start < 0) start = y; gap = 0; } else if (start >= 0 && ++gap >= minGap) { rows.push([start, y - gap]); start = -1; gap = 0; }
  }
  if (start >= 0) rows.push([start, H - 1]);
  return rows;
}
