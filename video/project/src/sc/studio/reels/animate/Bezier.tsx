// bezier-source-converge-merge (ui-entrance) - fresh protagonist. Kept from the demo (all values in its 440x240 design canvas; 1 unit = 4 px here):
// path "M -22,y L 74,y C 186,y 214,120 332,120" per lane, hub (332,120); draw-on dash with seg(t,.04+i*.045,+.17,outQuad); node walks the REAL curve
// (arc-length table, f0 = first x>=74), conv = seg(t,.34,.74,inOutCubic), 3-stage size 44->15 (first 75%) -> 0 (last 25%), node opacity only fades after conv>.92;
// packets: pkCycle=(seg(t,.1,.74,linear)*2)%1 (two whole cycles), phase i*.13, alpha 1-|c-.5|*.6, off at .7-.76; erase seg(t,.78,.9,outQuad) with dashoffset
// pushed negative (retracts from the start); hub badge in seg(t,.16,.26), receive pulse outBack +12% (.7-.78) then back (.78-.86); 168f timeline.
// Changed: nodes are REAL hi-res crops of the step's own screenshot controls (rounded, lime ring) instead of grey S1..S4 circles (shrink by scaling the
// crop box, so it stays sharp); hub badge = real circular crop; line + packets lime on the near-black skin; the "endCap" caption slot (.84+) becomes the
// reveal of the full real screenshot (frames 160-190) with the badge handing over to it; lane count 4 or 5 (y spacing 56 / 48).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, lerp, seg } from '../../../Motion';
import { ChapterPill, Crop, Shot } from './common';

const S = 4, OX = 80, OY = 60; // design -> px
const XC = 332, YC = 120;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export type BzNode = { file: string; x: number; y: number; w: number; h: number; k?: number; r?: number };
export type BzCfg = { n: number; back: string; lanes: { y: number; node: BzNode }[]; badge: { file: string; cx: number; cy: number; rad: number } };

type Pt = { x: number; y: number };
const cubic = (y0: number, u: number): Pt => {
  const v = 1 - u;
  return { x: v * v * v * 74 + 3 * v * v * u * 186 + 3 * v * u * u * 214 + u * u * u * XC, y: v * v * v * y0 + 3 * v * v * u * y0 + 3 * v * u * u * YC + u * u * u * YC };
};
const SAMPLES = 1600, LINE_LEN = 96;
const mkGeom = (y0: number) => {
  const cum: number[] = [0];
  let px = 74, py = y0, acc = 0;
  for (let k = 1; k <= SAMPLES; k++) { const p = cubic(y0, k / SAMPLES); acc += Math.hypot(p.x - px, p.y - py); cum.push(acc); px = p.x; py = p.y; }
  const len = LINE_LEN + acc;
  const pointAt = (s: number): Pt => {
    const sc = Math.max(0, Math.min(len, s));
    if (sc <= LINE_LEN) return { x: -22 + sc, y: y0 };
    const target = sc - LINE_LEN;
    let lo = 0, hi = SAMPLES;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < target) lo = mid + 1; else hi = mid; }
    const i = Math.max(1, lo), s0 = cum[i - 1], s1 = cum[i];
    return cubic(y0, (i - 1 + (s1 > s0 ? (target - s0) / (s1 - s0) : 0)) / SAMPLES);
  };
  let f0 = 0.2;
  for (let k = 1; k <= 160; k++) { const q = k / 160; if (pointAt(len * q).x >= 74) { f0 = q; break; } } // finer scan than the demo's 40 steps
  return { len, pointAt, f0 };
};
const geomCache: Record<number, ReturnType<typeof mkGeom>> = {};
const geom = (y: number) => (geomCache[y] ??= mkGeom(y));

export const Bezier: React.FC<{ cfg: BzCfg }> = ({ cfg }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 167);
  const conv = seg(t, 0.34, 0.74, E.inOutCubic);
  const erase = seg(t, 0.78, 0.9, E.outQuad);
  const pkCycle = (seg(t, 0.1, 0.74, E.linear) * 2) % 1;
  const bp = seg(t, 0.16, 0.26, E.outCubic);
  const badgeScale = lerp(bp, 0.7, 1) * (1 + seg(t, 0.7, 0.78, E.outBack) * 0.12 - seg(t, 0.78, 0.86, E.outQuad) * 0.12);
  const rv = seg(f, 160, 190, E.outCubic);
  const B = 34 * S; // badge px
  const bk = B / (cfg.badge.rad * 2);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 55% 55% at 72% 50%, rgba(217,255,0,0.07), transparent 70%)' }} />
      {/* real screenshot: faint backdrop, then the reveal after the merge */}
      <div style={{ position: 'absolute', left: 240, top: 140, opacity: 0.1 + rv * 0.9, transform: `scale(${lerp(rv, 1.12, 1)})`, borderRadius: 22, overflow: 'hidden', boxShadow: rv > 0 ? `0 0 0 3px ${BRAND.lime}, 0 0 60px rgba(217,255,0,0.25)` : undefined }}>
        <Shot file={cfg.back} />
      </div>
      <div style={{ position: 'absolute', left: OX, top: OY, width: 440 * S, height: 240 * S, opacity: 1 - rv }}>
        <svg width={440 * S} height={240 * S} viewBox="0 0 440 240" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
          {cfg.lanes.map((ln, i) => {
            const { len } = geom(ln.y);
            const draw = seg(t, 0.04 + i * 0.045, 0.04 + i * 0.045 + 0.17, E.outQuad);
            const off = erase > 0 ? -erase * len : len * (1 - draw);
            return <path key={i} d={`M -22,${ln.y} L 74,${ln.y} C 186,${ln.y} 214,${YC} ${XC},${YC}`} fill="none" stroke={BRAND.lime} strokeWidth={0.9} strokeDasharray={len} strokeDashoffset={off.toFixed(1)} opacity={(draw * (1 - clamp01((erase - 0.85) / 0.15)) * 0.85).toFixed(3)} />;
          })}
        </svg>
        {cfg.lanes.map((ln, i) => {
          const { len, pointAt, f0 } = geom(ln.y);
          const frac = f0 + (1 - f0) * conv;
          const pt = pointAt(len * frac);
          const size = conv < 0.75 ? lerp(conv / 0.75, 44, 15) : lerp((conv - 0.75) / 0.25, 15, 0);
          const sc = size / 44;
          const appear = seg(t, 0.02 + i * 0.04, 0.02 + i * 0.04 + 0.1, E.outCubic);
          const nd = ln.node, k = nd.k ?? 1.9;
          const nw = nd.w * k, nh = nd.h * k;
          const pf = f0 + (1 - f0) * ((pkCycle + i * 0.13) % 1);
          const q = pointAt(len * pf);
          const pkOn = seg(t, 0.1, 0.16) * (1 - seg(t, 0.7, 0.76));
          return (
            <React.Fragment key={i}>
              <div style={{ position: 'absolute', left: 0, top: 0, width: nw, height: nh, transform: `translate(${(pt.x * S - nw / 2).toFixed(1)}px,${(pt.y * S - nh / 2).toFixed(1)}px) scale(${Math.max(0.001, sc * appear).toFixed(4)})`, transformOrigin: '50% 50%', opacity: appear * (conv > 0.92 ? clamp01((1 - conv) / 0.08) : 1), willChange: 'transform' }}>
                <Crop file={nd.file} x={nd.x} y={nd.y} w={nd.w} h={nd.h} k={k} r={nd.r ?? 999} style={{ boxShadow: '0 10px 34px rgba(0,0,0,0.55)' }} />
              </div>
              <div style={{ position: 'absolute', left: 0, top: 0, width: 28, height: 28, borderRadius: '50%', border: `6px solid ${BRAND.lime}`, boxSizing: 'border-box', background: 'rgba(217,255,0,0.25)', transform: `translate(${(q.x * S - 14).toFixed(1)}px,${(q.y * S - 14).toFixed(1)}px)`, opacity: pkOn * (1 - Math.abs(((pkCycle + i * 0.13) % 1) - 0.5) * 0.6) }} />
            </React.Fragment>
          );
        })}
        <div style={{ position: 'absolute', left: XC * S - B / 2, top: YC * S - B / 2, width: B, height: B, borderRadius: '50%', overflow: 'hidden', opacity: bp, transform: `scale(${badgeScale})`, boxShadow: `0 0 0 5px ${BRAND.lime}, 0 0 50px rgba(217,255,0,0.45)` }}>
          <Crop file={cfg.badge.file} x={cfg.badge.cx - cfg.badge.rad} y={cfg.badge.cy - cfg.badge.rad} w={cfg.badge.rad * 2} h={cfg.badge.rad * 2} k={bk} r={999} />
        </div>
      </div>
      <ChapterPill n={cfg.n} />
    </AbsoluteFill>
  );
};
