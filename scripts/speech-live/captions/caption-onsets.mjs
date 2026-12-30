#!/usr/bin/env node
/**
 * ENG-033: the captions the app built from the Timed voice's own word times, read off the exported MP4.
 *   node scripts/speech-live/captions/caption-onsets.mjs <mp4> <captions.json> <out.json>
 * For every caption cue: the first frame in the lower part of the picture that differs from an empty frame near the cue start (offset in ms), and where the
 * highlighted (yellow) word is while each word is spoken (its centre must move to the right inside a line, word after word).
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [mp4, capFile, out] = process.argv.slice(2);
const caps = JSON.parse(fs.readFileSync(capFile, 'utf8')).cues;
const FPS = 24, W = 360, H = 360;
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', mp4, '-an', '-vf', `fps=${FPS},scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 30 });
const n = Math.floor(raw.length / (W * H * 3));
const px = (f, x, y) => { const i = (f * W * H + y * W + x) * 3; return [raw[i], raw[i + 1], raw[i + 2]]; };
const bright = new Array(n).fill(0), hiX = new Array(n).fill(null);
for (let f = 0; f < n; f++) {
  let c = 0, hx = 0, hn = 0;
  for (let y = Math.floor(H * 0.6); y < H; y++) for (let x = 0; x < W; x++) {
    const [r, g, b] = px(f, x, y);
    if (r > 200 && g > 200 && b > 200) c++;               // white caption text
    if (r > 200 && g > 150 && b < 90) { hn++; hx += x; }   // the yellow highlighted word
  }
  bright[f] = c; hiX[f] = hn > 15 ? { x: hx / hn / W, n: hn } : null;
}
const rows = caps.map((c) => {
  const lo = Math.max(0, Math.round((c.start - 0.5) * FPS)), hi = Math.min(n - 1, Math.round((c.start + 0.6) * FPS));
  let onset = null; for (let f = lo; f <= hi; f++) if (bright[f] > 40 && (f === 0 || bright[f - 1] <= 40 || f / FPS >= c.start - 0.05)) { onset = f; break; }
  // a caption that was already on screen (previous cue overlaps) counts from the first frame at or after the start whose text changed
  const words = c.words.map((w) => { const f = Math.min(n - 1, Math.round((w.start + 0.06) * FPS)); return { text: w.text, start: w.start, highlightCentreX: hiX[f] ? Number(hiX[f].x.toFixed(3)) : null }; });
  const xs = words.map((w) => w.highlightCentreX).filter((v) => v !== null);
  let rightwards = 0, steps = 0; for (let i = 1; i < xs.length; i++) { steps++; if (xs[i] >= xs[i - 1] - 0.005) rightwards++; }
  return { id: c.id, text: c.text, cueStartSec: c.start, onsetSec: onset === null ? null : Number((onset / FPS).toFixed(3)), onsetOffsetMs: onset === null ? null : Math.round((onset / FPS - c.start) * 1000), wordsWithHighlight: xs.length, wordsTotal: words.length, highlightStepsRightwards: `${rightwards}/${steps}`, words };
});
const offs = rows.map((r) => r.onsetOffsetMs).filter((v) => v !== null).sort((a, b) => a - b);
const res = { mp4, frames: n, fps: FPS, cues: rows.length, cuesWithOnset: offs.length, onsetOffsetMs: { min: offs[0], median: offs[Math.floor(offs.length / 2)], max: offs.at(-1) }, rows };
fs.writeFileSync(out, JSON.stringify(res, null, 2));
console.log(JSON.stringify({ ...res, rows: rows.map((r) => ({ t: r.text.slice(0, 24), start: r.cueStartSec, onset: r.onsetSec, ms: r.onsetOffsetMs, hi: `${r.wordsWithHighlight}/${r.wordsTotal}`, right: r.highlightStepsRightwards })) }, null, 1));
