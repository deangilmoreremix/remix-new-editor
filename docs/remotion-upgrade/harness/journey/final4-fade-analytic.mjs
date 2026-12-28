// Joint visibility of "something beneath the end card" (shown at 1 - card opacity) and each end-card piece (card opacity x its own entrance), per frame, from Remotion's own spring/interpolate/Easing and the product's itemEntrance.
import { interpolate, Easing, spring } from 'remotion'
const fps = 30
const clamp01 = (v) => Math.max(0, Math.min(1, v))
const entrance = (index, frame) => { const start = index * 6; if (frame < start) return 0; const p = clamp01(spring({ frame: frame - start, fps, config: { damping: 22, stiffness: 140 } })); return clamp01(p * 1.6) }
let peak = { v: 0 }
const rows = []
for (let f = 0; f <= 16; f++) {
  const fade = interpolate(f, [0, 15], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
  const beneath = 1 - fade
  const per = [0, 1, 2, 3].map((i) => +Math.min(beneath, fade * entrance(i, f)).toFixed(3))
  const m = Math.max(...per); if (m > peak.v) peak = { v: m, frame: f }
  rows.push({ f, cardOpacity: +fade.toFixed(3), beneathVisible: +beneath.toFixed(3), jointPerPiece: per })
}
console.log(JSON.stringify({ peak, rows }, null, 1))
