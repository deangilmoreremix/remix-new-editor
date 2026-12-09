// dataviz-landscape-open (opening). Ported from demos/opening/dataviz-landscape-open: trunk + 6 mid tributaries (tangent merge), 4 far lines with
// node dots, 2 blurred near lines, 3-layer parallax 0.6/1/1.4 at 3.2 px/f, zoom 1.0->1.06, draw-on out-cubic (trunk f0-38, tribs staggered 4-6f),
// dash flow 1.5 px/f, glow pad, hand-off glow. Changed: the fictional ID labels are real crops of the app's own business-name rows (no invented copy);
// trunk is lime; the end holds the studio wordmark >= 30 f; label times compressed (last pin f86) so it ends >= 15 f before the hand-off.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, STU } from './common';

const W = 1920, H = 1080, WORLD_W = 4200;
const outCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const growth = (f: number, s: number, d: number) => outCubic(Math.min(1, Math.max(0, (f - s) / d)));
type Pt = { x: number; y: number };
const trunkY = (x: number) => 480 + 55 * Math.sin((x - 300) / 1050);
const trunkSlope = (x: number) => (55 / 1050) * Math.cos((x - 300) / 1050);
const trunkPath = () => { const p: string[] = []; for (let x = -300; x <= WORLD_W + 100; x += 50) p.push(`${x === -300 ? 'M' : 'L'} ${x} ${trunkY(x).toFixed(1)}`); return p.join(' '); };
const cubicAt = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt => { const u = 1 - t; return { x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y }; };
type Trib = { p0: Pt; p1: Pt; p2: Pt; p3: Pt; opacity: number; growStart: number; growDur: number };
const makeTrib = (start: Pt, mergeX: number, opacity: number, growStart: number, growDur: number): Trib => {
  const end: Pt = { x: mergeX, y: trunkY(mergeX) }; const slope = trunkSlope(mergeX); const len = Math.hypot(1, slope);
  return { p0: start, p1: { x: start.x + (end.x - start.x) * 0.35, y: start.y + (end.y - start.y) * 0.12 }, p2: { x: end.x - 330 / len, y: end.y - (330 * slope) / len }, p3: end, opacity, growStart, growDur };
};
const MID: Trib[] = [
  makeTrib({ x: -380, y: 130 }, 1020, 0.62, 6, 32), makeTrib({ x: -260, y: 880 }, 1180, 0.55, 10, 32), makeTrib({ x: -60, y: 40 }, 1330, 0.7, 15, 32),
  makeTrib({ x: 60, y: 960 }, 1500, 0.5, 19, 32), makeTrib({ x: 320, y: 210 }, 1680, 0.6, 24, 32), makeTrib({ x: 420, y: 790 }, 1840, 0.55, 30, 32),
];
const tribPath = (t: Trib) => `M ${t.p0.x} ${t.p0.y} C ${t.p1.x} ${t.p1.y}, ${t.p2.x} ${t.p2.y}, ${t.p3.x} ${t.p3.y}`;
type Far = { p0: Pt; p1: Pt; p2: Pt; p3: Pt; growStart: number; growDur: number; op: number };
const FAR: Far[] = [
  { p0: { x: -300, y: 260 }, p1: { x: 700, y: 250 }, p2: { x: 2400, y: 330 }, p3: { x: 3400, y: 490 }, growStart: 12, growDur: 36, op: 0.3 },
  { p0: { x: -200, y: 700 }, p1: { x: 800, y: 690 }, p2: { x: 2500, y: 610 }, p3: { x: 3450, y: 492 }, growStart: 16, growDur: 36, op: 0.26 },
  { p0: { x: -350, y: 400 }, p1: { x: 900, y: 390 }, p2: { x: 2600, y: 420 }, p3: { x: 3500, y: 493 }, growStart: 22, growDur: 36, op: 0.33 },
  { p0: { x: -250, y: 590 }, p1: { x: 850, y: 600 }, p2: { x: 2650, y: 560 }, p3: { x: 3520, y: 494 }, growStart: 27, growDur: 36, op: 0.24 },
];
const farPath = (l: Far) => `M ${l.p0.x} ${l.p0.y} C ${l.p1.x} ${l.p1.y}, ${l.p2.x} ${l.p2.y}, ${l.p3.x} ${l.p3.y}`;
const NEAR = [
  { d: 'M 130 1270 C 480 830, 880 360, 1290 -130', growStart: 2, growDur: 40, op: 0.22, w: 9 },
  { d: 'M 1480 1240 C 1830 800, 2180 330, 2540 -110', growStart: 10, growDur: 40, op: 0.18, w: 7 },
];
// pins: real crops (css rect of the 1440x900 shot) of business-name rows; staggered 6-8 f, last at f86
type Pin = { trib: number; t: number; file: string; x: number; y: number; w: number; h: number; appear: number; above: boolean };
const PINS: Pin[] = [
  { trib: 0, t: 0.62, file: 'search-data-source', x: 94, y: 282, w: 130, h: 36, appear: 40, above: true },
  { trib: 1, t: 0.58, file: 'selected-business-and-website-research', x: 305, y: 59, w: 124, h: 22, appear: 47, above: false },
  { trib: 2, t: 0.66, file: 'search-data-source', x: 94, y: 437, w: 130, h: 36, appear: 55, above: true },
  { trib: 3, t: 0.6, file: 'pipeline-stages', x: 96, y: 664, w: 120, h: 36, appear: 62, above: false },
  { trib: 4, t: 0.68, file: 'search-data-source', x: 94, y: 593, w: 130, h: 36, appear: 70, above: true },
  { trib: 5, t: 0.64, file: 'pipeline-stages', x: 96, y: 439, w: 140, h: 36, appear: 78, above: false },
  { trib: 4, t: 0.86, file: 'selected-business-and-website-research', x: 81, y: 451, w: 92, h: 16, appear: 86, above: true },
];
const CONV: Pt = { x: 1850, y: trunkY(1850) };

export const Open: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const camX = f * 3.2;
  const zoom = interpolate(f, [0, D - 1], [1, 1.06]);
  const trunkGrow = growth(f, 0, 38);
  const flowOffset = -f * 1.5;
  const flowIn = (e: number) => interpolate(f, [e, e + 20], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const glow = interpolate(f, [80, 118], [0, 0.4], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const layer = (tx: number): React.CSSProperties => ({ position: 'absolute', left: 0, top: 0, width: WORLD_W, height: H, transform: `translateX(${tx}px)` });
  const wm = interpolate(f, [94, 106], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const wmE = outCubic(wm);
  const lime = BRAND.lime;
  return (
    <AbsoluteFill style={{ backgroundColor: '#050505', overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: '50% 50%' }}>
        <AbsoluteFill style={{ background: 'radial-gradient(120% 90% at 62% 45%, #0b0b0d 0%, #060607 55%, #040404 100%)' }} />
        <div style={layer(-camX * 0.6)}>
          <svg width={WORLD_W} height={H} style={{ position: 'absolute' }}>
            {FAR.map((l, i) => { const g = growth(f, l.growStart, l.growDur); return (
              <g key={i}>
                <path d={farPath(l)} fill="none" stroke="#fff" strokeWidth={1.3} strokeLinecap="round" opacity={l.op} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - g} />
                {[0.28, 0.55, 0.82].map((t, j) => { const p = cubicAt(l.p0, l.p1, l.p2, l.p3, t); return <circle key={j} cx={p.x} cy={p.y} r={3} fill="#fff" opacity={t <= g ? l.op + 0.08 : 0} />; })}
              </g>); })}
          </svg>
        </div>
        <div style={layer(-camX)}>
          <svg width={WORLD_W} height={H} style={{ position: 'absolute' }}>
            <g style={{ filter: 'blur(3px)' }}>
              <path d={trunkPath()} fill="none" stroke={lime} strokeWidth={7} strokeLinecap="round" opacity={0.2} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - trunkGrow} />
              {MID.map((t, i) => <path key={i} d={tribPath(t)} fill="none" stroke="#fff" strokeWidth={5.5} strokeLinecap="round" opacity={t.opacity * 0.18} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - growth(f, t.growStart, t.growDur)} />)}
            </g>
            <path d={trunkPath()} fill="none" stroke={lime} strokeWidth={2.8} strokeLinecap="round" opacity={0.85} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - trunkGrow} />
            {MID.map((t, i) => <path key={i} d={tribPath(t)} fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" opacity={t.opacity} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - growth(f, t.growStart, t.growDur)} />)}
            <path d={trunkPath()} fill="none" stroke="#fff" strokeWidth={2.8} strokeLinecap="round" opacity={0.3 * flowIn(38)} strokeDasharray="14 56" strokeDashoffset={flowOffset} />
            {MID.map((t, i) => <path key={`fl${i}`} d={tribPath(t)} fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" opacity={0.26 * flowIn(t.growStart + t.growDur)} strokeDasharray="14 56" strokeDashoffset={flowOffset} />)}
          </svg>
          {PINS.map((l, i) => {
            const tr = MID[l.trib]; const base = cubicAt(tr.p0, tr.p1, tr.p2, tr.p3, l.t);
            const fade = interpolate(f, [l.appear, l.appear + 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
            const drift = interpolate(f, [l.appear, D - 1], [0, 6], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
            const ah = cubicAt(tr.p0, tr.p1, tr.p2, tr.p3, Math.min(1, l.t + 0.02)); const dx = ah.x - base.x, dy = ah.y - base.y; const dl = Math.hypot(dx, dy) || 1;
            const px = base.x + (dx / dl) * drift, py = base.y + (dy / dl) * drift;
            const s = 1.5; const ch = l.h * s;
            return (
              <React.Fragment key={i}>
                <div style={{ position: 'absolute', left: px - 8, top: py - 8, width: 16, height: 16, background: lime, opacity: fade * 0.95 }} />
                <div style={{ position: 'absolute', left: px + 14, top: l.above ? py - ch - 22 : py + 20, opacity: fade * 0.95, borderRadius: 8, border: '1px solid rgba(255,255,255,0.25)', background: '#0e0e0e', overflow: 'hidden' }}>
                  <Crop file={l.file} x={l.x} y={l.y} w={l.w} h={l.h} s={s} />
                </div>
              </React.Fragment>
            );
          })}
          <div style={{ position: 'absolute', left: CONV.x - 420, top: CONV.y - 260, width: 840, height: 520, background: `radial-gradient(50% 50% at 50% 50%, ${lime}88 0%, ${lime}1f 45%, ${lime}00 72%)`, opacity: glow, filter: 'blur(18px)' }} />
        </div>
        <div style={{ ...layer(-camX * 1.4), filter: 'blur(13px)' }}>
          <svg width={WORLD_W} height={H} style={{ position: 'absolute' }}>
            {NEAR.map((l, i) => <path key={i} d={l.d} fill="none" stroke="#fff" strokeWidth={l.w} strokeLinecap="round" opacity={l.op} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - growth(f, l.growStart, l.growDur)} />)}
          </svg>
        </div>
        <AbsoluteFill style={{ background: 'radial-gradient(115% 95% at 50% 50%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.5) 100%)' }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: wmE }}>
        <div style={{ position: 'absolute', width: 1300, height: 420, background: 'radial-gradient(50% 50% at 50% 50%, rgba(5,5,5,0.92) 0%, rgba(5,5,5,0.7) 55%, rgba(5,5,5,0) 100%)' }} />
        <div style={{ position: 'relative', fontFamily: BRAND.font, fontWeight: 900, fontSize: 190, letterSpacing: -4, color: '#fff', transform: `scale(${0.94 + 0.06 * wmE})` }}>{STU.name}</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
