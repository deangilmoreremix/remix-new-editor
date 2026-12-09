import React from 'react';
import { interpolate, useCurrentFrame, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { CL, Full, Pill, SANS, Win } from './kit';

const FILE = 'analytics-tab';
const NEG = 'invert(1) grayscale(1) contrast(1.4)';

// impact-feedback B (hit-counter, numerals dropped): three cards slam in 30 anim-frames apart (10 f ease-in(quad) fall), every hit freezes the WHOLE
// frame for 2 f (one remap df drives every layer), lime burst ring with escalating peak 1.3/1.45/1.6 decaying exp(-t/2.4) and card rotation -2/-4/-6.
const HITS = [22, 52, 82];
const CARDS: [number, number, number][] = [[84, 128, 420], [510, 225, 460], [0, 0, 420]];
const remap = (f: number) => {
  let d = f;
  for (let i = 0; i < HITS.length; i++) { const hr = HITS[i] + 2 * i; if (f >= hr + 2) d -= 2; else if (f >= hr) { d = HITS[i]; return d; } }
  return d;
};

export const Hit: React.FC = () => {
  const f = useCurrentFrame();
  const df = remap(f);
  const peaks = [1.3, 1.45, 1.6], rots = [-2, -4, -6];
  return (
    <div style={{ width: 1920, height: 1080, background: BRAND.bg, position: 'relative', overflow: 'hidden' }}>
      <div style={{ opacity: 0.16 }}><Full file={FILE} cx={720} cy={450 + df * 0.2} s={1.333} /></div>
      <div style={{ position: 'absolute', left: 80, top: 90, fontFamily: SANS, fontWeight: 900, fontSize: 84, color: BRAND.lime, letterSpacing: -2, textShadow: `0 0 30px ${BRAND.lime}66` }}>Result</div>
      {CARDS.map((c, i) => {
        const hit = HITS[i];
        const fall = interpolate(df, [hit - 10, hit], [0, 1], { ...CL, easing: Easing.in(Easing.quad) });
        const t = df - hit;
        const shake = df >= hit ? 6 * Math.exp(-t / 2.4) * (t % 2 === 0 ? 1 : -1) : 0;
        const y = 380 + (1 - fall) * -560 + shake;
        const x = 80 + i * 600;
        const rot = df >= hit ? rots[i] * Math.exp(-t / 6) : -rots[i] * (1 - fall) * 0.6;
        const vis = df >= hit - 10;
        const pulse = df >= hit ? peaks[i] * Math.exp(-t / 2.4) : 0;
        return (
          <React.Fragment key={i}>
            {vis ? <div style={{ position: 'absolute', left: x, top: y, transform: `rotate(${rot}deg)` }}>
              <Win file={FILE} x={c[0]} y={c[1]} s={CW / c[2]} w={CW} h={320} style={{ borderRadius: 24, border: `3px solid ${BRAND.lime}`, boxShadow: `0 0 34px ${BRAND.lime}55, 0 24px 50px rgba(0,0,0,.6)`, background: BRAND.bg }} />
            </div> : null}
            {df >= hit && pulse > 0.05 ? <div style={{ position: 'absolute', left: x + CW / 2 - 300 * pulse / 1.6, top: 540 - 300 * pulse / 1.6 + 0, width: 600 * pulse / 1.6, height: 600 * pulse / 1.6, borderRadius: 999, border: `${6 * pulse}px solid ${BRAND.lime}`, opacity: Math.min(1, pulse), pointerEvents: 'none' }} /> : null}
          </React.Fragment>
        );
      })}
      {f >= HITS[2] + 6 ? <Pill n={4} label="Analytics tab" /> : null}
      {/* flash on real frames (also lives through the freeze) */}
      {HITS.map((h, i) => { const hr = h + 2 * i; const o = interpolate(f, [hr, hr + 6], [0.18, 0], CL); return o > 0 && f >= hr ? <div key={i} style={{ position: 'absolute', inset: 0, background: BRAND.lime, opacity: o, mixBlendMode: 'screen' }} /> : null; })}
    </div>
  );
};
const CW = 560;

// impact-feedback C (anime-impact): 6 f crash push (ease-in cubic) to the card centre, then 3 f of whole-frame negative (invert+grayscale),
// 30 wedge speed lines (shape changes each frame) and red/cyan chroma copies +-8px (screen), frame 4 everything gone, 6px exp-decay shake (tau 2.2 f).
const T0 = 14, T1 = 20; // crash window; impact frames T1..T1+3
export const Anime: React.FC = () => {
  const f = useCurrentFrame();
  const k = interpolate(f, [T0, T1], [0, 1], { ...CL, easing: Easing.in(Easing.cubic) });
  const s = 1.333 + (1.9 - 1.333) * k;
  const cy = 450 - 100 * k;
  const imp = f >= T1 && f < T1 + 3;
  const t = f - (T1 + 3);
  const shake = t >= 0 ? 6 * Math.exp(-t / 2.2) : 0;
  const sx = shake * (t % 2 === 0 ? 1 : -1), sy = shake * 0.6 * (t % 3 === 0 ? -1 : 1);
  const scene = (dx = 0, dy = 0, style: React.CSSProperties = {}) => <div style={{ position: 'absolute', inset: 0, transform: `translate(${dx}px, ${dy}px)`, ...style }}><Full file={FILE} cx={754} cy={cy} s={s} /></div>;
  const wedges = Array.from({ length: 30 }, (_, i) => {
    const a = (i / 30) * Math.PI * 2 + ((f * 7 + i * 13) % 5) * 0.01;
    const w = 0.035 + ((i * 37 + f * 11) % 7) * 0.008;
    const r = 1500, r0 = 150 + ((i * 53 + f * 29) % 9) * 22;
    const p = (ang: number, rad: number) => `${960 + Math.cos(ang) * rad},${540 + Math.sin(ang) * rad}`;
    return <polygon key={i} points={`${p(a - w, r)} ${p(a + w, r)} ${p(a, r0)}`} fill="#000" />;
  });
  return (
    <div style={{ width: 1920, height: 1080, background: BRAND.bg, position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `translate(${sx}px, ${sy}px)`, filter: imp ? NEG : undefined, filterOrigin: undefined } as React.CSSProperties}>
        {scene()}
      </div>
      {imp ? <>
        <div style={{ position: 'absolute', inset: 0, mixBlendMode: 'screen', opacity: 0.75, filter: `${NEG} sepia(1) hue-rotate(-50deg) saturate(8)` }}>{scene(-8, 0)}</div>
        <div style={{ position: 'absolute', inset: 0, mixBlendMode: 'screen', opacity: 0.75, filter: `${NEG} sepia(1) hue-rotate(150deg) saturate(8)` }}>{scene(8, 0)}</div>
        <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>{wedges}</svg>
      </> : null}
      {f >= T1 + 3 ? <Pill n={4} label="Analytics tab" /> : null}
    </div>
  );
};
