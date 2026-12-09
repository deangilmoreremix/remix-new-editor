// icon-performance-moves (fresh protagonist), both variants of the card, ported from demos/effects/icon-performance-moves (AttentionBounce.tsx, PopBurstConfirm.tsx).
// B attention-bounce kept: 4 jumps (start 12/30/50/72, dur 16/18/20/24, peaks ascending), parabola 4t(1-t), air stretch, landing squash 1.2x/0.8x over 6f, 3f pre-squat before jump 1,
// 3 dust puffs per landing (sin-hash, 12f life), shadow shrinking with height, camera push 1->1.08 over f72-88 (inOut quad) and held, function panel pops at f98-110 (out back 1.8) after settle, still after f110.
// A pop-burst kept: rest to f20, shrink to 0.6 (f20-23), hold 3f, release at f27: scale 0.6->1.35 (out cubic, 6f) -> 1 (out back 2, f33-44), 10 radial line particles (14f, out cubic, sin-jitter angle),
// expanding stroke ring (20f, fades), tag pops f40-50 (out back 2.6), true stillness after.
// Changed (surface): the performer is a REAL cut-out of the step screenshot (lime ring included) instead of a drawn app icon: it first slides out of its native place in the screenshot (f0-12, the
// screenshot dims behind it), then performs. Jump heights are scaled to a fixed 380px reference (not the crop height) so wide/short crops still read; peaks (0.45/0.65/0.85/1.05) are slightly lower than
// the demo (0.5-1.2) to stay under the step pill. Bounce panel = a second real crop; burst tag = the step label (no invented copy); the burst ring is a rounded rectangle (the performer is not square) and the
// particles fly on an ellipse. Crop scale is capped so that scale x camera push / overshoot stays <= ~2x of CSS size (texture is 2x).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, NEON, OX, Pill, Rect, Shot, STEPS, clamp, stepFile } from './common';

const GROUND = 940;
const JH = 380;
const bgDim = (f: number) => interpolate(f, [0, 12], [1, 0.3], clamp);
const slide = (f: number) => Easing.inOut(Easing.cubic)(interpolate(f, [0, 12], [0, 1], clamp));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

type Perf = { n: number; rect: Rect; k: number; pop?: { rect: Rect; k: number } };
const JUMPS = [
  { start: 12, dur: 16, peak: 0.45 * JH }, { start: 30, dur: 18, peak: 0.65 * JH },
  { start: 50, dur: 20, peak: 0.85 * JH }, { start: 72, dur: 24, peak: 1.05 * JH },
];

export const Bounce: React.FC<Perf & { pop: { rect: Rect; k: number } }> = ({ n, rect, k, pop }) => {
  const f = useCurrentFrame();
  const file = stepFile(n);
  const W = rect.w * k, H = rect.h * k;
  const PW = pop.rect.w * pop.k, PH = pop.rect.h * pop.k;
  const CX = (1920 - (W + 70 + PW)) / 2 + W / 2;
  const u = slide(f);
  const kk = lerp(1.2, k, u);

  let y = 0, squash = 0, stretch = 0;
  JUMPS.forEach((j) => {
    const t = (f - j.start) / j.dur;
    if (t > 0 && t < 1) { y = j.peak * 4 * t * (1 - t); stretch = Math.abs(1 - 2 * t) * 0.14; }
    const land = j.start + j.dur;
    if (f >= land && f < land + 6) squash = Math.max(squash, 1 - (f - land) / 6);
  });
  if (f >= 9 && f < 12) squash = Math.max(squash, ((f - 9) / 3) * 0.7);
  const sx = 1 + squash * 0.2 - stretch * 0.5, sy = 1 - squash * 0.2 + stretch;
  const zoom = 1 + 0.08 * Easing.inOut(Easing.quad)(interpolate(f, [72, 88], [0, 1], clamp));

  const dusts: { x: number; y: number; r: number; op: number }[] = [];
  JUMPS.forEach((j, ji) => {
    const life = (f - (j.start + j.dur)) / 12;
    if (life <= 0 || life >= 1) return;
    for (let q = 0; q < 3; q++) {
      const seed = ji * 3 + q, dir = q === 1 ? 0 : q === 0 ? -1 : 1;
      const spread = (60 + 40 * Math.abs(Math.sin(seed * 5.7))) * (ji + 2) * 0.45;
      const e = Easing.out(Easing.cubic)(life);
      dusts.push({ x: CX + dir * (W * 0.42 + spread * e) + (dir === 0 ? 30 * Math.sin(seed * 3.1) * e : 0), y: GROUND - 14 - 46 * e * (0.6 + 0.5 * Math.abs(Math.sin(seed * 2.3))), r: 12 + 6 * Math.abs(Math.sin(seed * 4.9)) - 8 * life, op: (1 - life) * 0.8 });
    }
  });
  const panelT = Easing.out(Easing.back(1.8))(interpolate(f, [98, 110], [0, 1], clamp));

  // performer position: slides from its native screenshot place to the ground spot, then jumps
  const nativeL = OX + rect.x * 1.2, nativeT = rect.y * 1.2;
  const finalL = CX - W / 2, finalT = GROUND - H - y;
  const left = lerp(nativeL, finalL, u), top = lerp(nativeT, finalT, u);
  const sh = 1 - y / (JH * 2.4);

  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: OX, top: 0, filter: `brightness(${bgDim(f)})` }}><Shot file={file} /></div>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${zoom})`, transformOrigin: `${CX}px ${GROUND - H / 2}px` }}>
        <div style={{ position: 'absolute', left: 120, top: GROUND, width: 1680, height: 6, borderRadius: 3, background: BRAND.lime, opacity: 0.55 * u, boxShadow: `0 0 16px ${BRAND.lime}66` }} />
        {dusts.map((d, i) => <div key={i} style={{ position: 'absolute', left: d.x - d.r, top: d.y - d.r, width: d.r * 2, height: d.r * 2, borderRadius: d.r, background: '#8a93a6', opacity: d.op }} />)}
        <div style={{ position: 'absolute', left: CX - W * 0.42 * sh, top: GROUND + 14, width: W * 0.84 * sh, height: 26, borderRadius: '50%', background: 'rgba(0,0,0,0.6)', filter: 'blur(6px)', opacity: u * (1 - (y / (JH * 1.6)) * 0.5) }} />
        <div style={{ position: 'absolute', left, top, transform: `scale(${sx}, ${sy})`, transformOrigin: '50% 100%', borderRadius: 18, boxShadow: NEON }}>
          <Crop file={file} x={rect.x} y={rect.y} w={rect.w} h={rect.h} k={kk} r={18} />
        </div>
        {panelT > 0 ? (
          <div style={{ position: 'absolute', left: CX + W / 2 + 70, top: GROUND - PH, transform: `scale(${panelT})`, transformOrigin: 'left bottom', opacity: Math.min(1, panelT * 1.5), borderRadius: 18, boxShadow: NEON }}>
            <Crop file={file} x={pop.rect.x} y={pop.rect.y} w={pop.rect.w} h={pop.rect.h} k={pop.k} r={18} />
          </div>
        ) : null}
      </div>
      <Pill n={n} op={interpolate(f, [4, 14], [0, 1], clamp)} />
    </AbsoluteFill>
  );
};

const POP = 27;
export const Burst: React.FC<Perf> = ({ n, rect, k }) => {
  const f = useCurrentFrame();
  const file = stepFile(n);
  const W = rect.w * k, H = rect.h * k;
  const CX = 960, CY = 470;
  const u = slide(f);
  const kk = lerp(1.2, k, u);
  const scale = (() => {
    if (f <= 20) return 1;
    if (f <= 23) return interpolate(f, [20, 23], [1, 0.6], { easing: Easing.in(Easing.quad) });
    if (f <= POP) return 0.6;
    if (f <= 33) return interpolate(f, [POP, 33], [0.6, 1.35], { easing: Easing.out(Easing.cubic) });
    return interpolate(f, [33, 44], [1.35, 1], { ...clamp, easing: Easing.out(Easing.back(2)) });
  })();
  const pt = interpolate(f, [POP, POP + 14], [0, 1], clamp);
  const pe = Easing.out(Easing.cubic)(pt);
  const rt = interpolate(f, [POP, POP + 20], [0, 1], clamp);
  const re = Easing.out(Easing.cubic)(rt);
  const tagT = Easing.out(Easing.back(2.6))(interpolate(f, [40, 50], [0, 1], clamp));
  const nativeL = OX + rect.x * 1.2, nativeT = rect.y * 1.2;
  const left = lerp(nativeL, CX - W / 2, u), top = lerp(nativeT, CY - H / 2, u);
  const rx0 = W / 2 + 40, ry0 = H / 2 + 40;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: OX, top: 0, filter: `brightness(${bgDim(f)})` }}><Shot file={file} /></div>
      {rt > 0 && rt < 1 ? (
        <div style={{ position: 'absolute', left: CX - (W + 24) / 2 * (1 + 1.1 * re), top: CY - (H + 24) / 2 * (1 + 1.1 * re) , width: (W + 24) * (1 + 1.1 * re), height: (H + 24) * (1 + 1.1 * re), borderRadius: 34 + 80 * re, border: `${16 - 12 * rt}px solid ${BRAND.lime}`, opacity: 0.85 * (1 - rt), boxSizing: 'border-box' }} />
      ) : null}
      {pt > 0 && pt < 1 ? (
        <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0 }}>
          {Array.from({ length: 10 }).map((_, i) => {
            const ang = ((i * 36 + 9 * Math.sin(i * 7.31)) * Math.PI) / 180;
            const d = 1 + 0.8 * pe, d2 = d + 0.22 * (1 - pt);
            return <line key={i} x1={CX + Math.cos(ang) * rx0 * d * 1.1} y1={CY + Math.sin(ang) * ry0 * d * 1.25} x2={CX + Math.cos(ang) * rx0 * d2 * 1.1} y2={CY + Math.sin(ang) * ry0 * d2 * 1.25} stroke={i % 5 < 2 ? BRAND.lime : '#fff'} strokeWidth={12} strokeLinecap="round" opacity={1 - pt} />;
          })}
        </svg>
      ) : null}
      <div style={{ position: 'absolute', left, top, transform: `scale(${scale})`, transformOrigin: '50% 50%', borderRadius: 18, boxShadow: NEON }}>
        <Crop file={file} x={rect.x} y={rect.y} w={rect.w} h={rect.h} k={kk} r={18} />
      </div>
      {tagT > 0 ? (
        <div style={{ position: 'absolute', left: 0, right: 0, top: CY + H / 2 + 80, display: 'flex', justifyContent: 'center' }}>
          <div style={{ transform: `scale(${tagT})`, transformOrigin: '50% 0%', padding: '14px 44px', borderRadius: 999, background: BRAND.lime, color: '#05070b', fontFamily: BRAND.font, fontWeight: 900, fontSize: 44 }}>{STEPS[n - 1].label}</div>
        </div>
      ) : null}
      <Pill n={n} op={interpolate(f, [4, 14], [0, 1], clamp)} />
    </AbsoluteFill>
  );
};
