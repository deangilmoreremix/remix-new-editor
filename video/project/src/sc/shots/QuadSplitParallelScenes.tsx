// Port of demos/rhythm/quad-split-parallel-scenes/QuadSplitParallelScenes.tsx (card quad-split-parallel-scenes).
// Kept from the demo: hard 2x2 split with NO transition (all four panes are on screen from frame 0), 63f timeline (t = f/62),
// staggered key beats so no two heavy events share a frame: TL slow inQuad push 1 -> 1.45 (origin moved 50% 78% -> 58% 24%: the page's content sits at the top) the whole time,
// TR whip push 0.42-0.54 to 2.1 with sin-envelope blur, BL three outBack pops at 0.24/0.46/0.56, BR chain
// (slide 0.12-0.3, cursor bezier tour 0.3 -> 0.42 click -> 0.62-0.74 second leg -> 0.74 click -> 0.8-0.88 pop outBack).
// Changed: the demo's placeholder mini-UIs -> the top viewport (page rect 0,0,1920,1080) of four real pages
// (avatar, lipsync, character, influencer), each cut with Slice; per-pane internal motion is a camera move across its page
// that follows the demo's event times. Grey cell fills -> #05070b with rounded corners and a lime hairline.
// The demo's 63f timeline plays as is, then t holds at 1: everything is dead still for the rest of the shot.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BRAND, beatF } from '../beat';
import { E, lerp, seg } from '../Motion';
import { Slice } from '../Slice';

export const QUAD_BEATS = 6; // ~88f: 63f demo + ~25f still
export const QUAD_SFX_HINTS = [
  { at: 0, kind: 'impact', note: 'hard cut into the quad' },
  { at: 15, kind: 'pop', note: 'BL word 1' },
  { at: 26, kind: 'click', note: 'BR click 1' },
  { at: 26, kind: 'whoosh', note: 'TR whip push begins (0.42)' },
  { at: 29, kind: 'pop', note: 'BL word 2' },
  { at: 35, kind: 'pop', note: 'BL word 3' },
  { at: 46, kind: 'click', note: 'BR click 2' },
  { at: 50, kind: 'pop', note: 'BR pop (chain tail)' },
] as const;

const DEMO_F = 63;
const GAP = 20;
const CW = (1920 - GAP * 3) / 2; // 930
const CH = (1080 - GAP * 3) / 2; // 510
const BASE = Math.max(CW / 1920, CH / 1080); // page top viewport scaled into the cell (cover)
const RADIUS = 26;

const PAGES = ['avatar', 'lipsync', 'character', 'influencer'] as const;

const qBez = (a: number[], b: number[], c: number[], t: number): [number, number] => {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
};

type Cam = { scale: number; ox: number; oy: number; tx?: number; blur?: number };

const camFor = (i: number, t: number): Cam => {
  if (i === 0) {
    // TL: slow inQuad push the whole shot
    return { scale: lerp(E.inQuad(t), 1, 1.45), ox: 58, oy: 24 };
  }
  if (i === 1) {
    // TR: whip push 0.42-0.54, sin blur envelope; drifts a touch before it so the pane is never dead
    const zip = seg(t, 0.42, 0.54, E.inOutCubic);
    return { scale: lerp(zip, 1.0 + 0.06 * seg(t, 0, 0.42), 2.1), ox: 80, oy: 14, blur: Math.sin(zip * Math.PI) * 12 };
  }
  if (i === 2) {
    // BL: three outBack pops (0.24 / 0.46 / 0.56), each a step push across the page
    const k1 = seg(t, 0.24, 0.34, E.outBack);
    const k2 = seg(t, 0.46, 0.56, E.outBack);
    const k3 = seg(t, 0.56, 0.66, E.outBack);
    const drift = seg(t, 0, 0.24);
    return { scale: 1.02 + 0.03 * drift + 0.1 * k1 + 0.1 * k2 + 0.1 * k3, ox: 66 + 6 * k2 + 8 * k3, oy: 16 + 6 * k3 };
  }
  // BR: slide in 0.12-0.3, cursor bezier tour, click 0.42 / 0.74, pop 0.8-0.88
  const slide = seg(t, 0.12, 0.3, E.outBack);
  const m1 = seg(t, 0.3, 0.42, E.inOutCubic);
  const m2 = seg(t, 0.62, 0.74, E.inOutCubic);
  const p = m2 > 0 ? qBez([44, 66], [66, 52], [82, 68], m2) : qBez([88, 30], [50, 40], [44, 66], m1);
  const c1 = seg(t, 0.42, 0.47);
  const c2 = seg(t, 0.74, 0.79);
  const pop = seg(t, 0.8, 0.88, E.outBack);
  return {
    scale: 1.22 + 0.1 * Math.sin(c1 * Math.PI) + 0.1 * Math.sin(c2 * Math.PI) + 0.08 * pop,
    ox: p[0],
    oy: p[1] * 0.8,
    tx: (1 - slide) * 3,
  };
};

const Pane: React.FC<{ i: number; t: number }> = ({ i, t }) => {
  const c = camFor(i, t);
  const col = i % 2;
  const row = i >> 1;
  return (
    <div
      style={{
        position: 'absolute',
        left: GAP + col * (CW + GAP),
        top: GAP + row * (CH + GAP),
        width: CW,
        height: CH,
        borderRadius: RADIUS,
        overflow: 'hidden',
        background: BRAND.bg,
        boxShadow: '0 20px 60px rgba(0,0,0,0.55)',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: 1920,
          height: 1080,
          transformOrigin: '0 0',
          // zoom k about the cell point O (ox%, oy% of the cell): final = O + k * (BASE * P - O)
          transform: `translate(${(c.ox / 100) * CW * (1 - c.scale) + (c.tx ?? 0) * CW * 0.01}px, ${(c.oy / 100) * CH * (1 - c.scale)}px) scale(${BASE * c.scale})`,
          filter: c.blur ? `blur(${c.blur}px)` : undefined,
        }}
      >
        <Slice page={PAGES[i]} rect={{ x: 0, y: 0, w: 1920, h: 1080 }} />
      </div>
      {/* lime hairline + faint inner glow */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: RADIUS,
          boxShadow: `inset 0 0 0 1.5px ${BRAND.lime}, inset 0 0 28px rgba(217,255,0,0.10)`,
          pointerEvents: 'none',
        }}
      />
    </div>
  );
};

export const QuadSplitParallelScenes: React.FC<{ D: number }> = ({ D }) => {
  const f = Math.min(useCurrentFrame(), Math.max(DEMO_F - 1, D - 1));
  const t = Math.min(1, f / (DEMO_F - 1)); // demo timeline, then true stillness
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      {[0, 1, 2, 3].map((i) => (
        <Pane key={i} i={i} t={t} />
      ))}
    </AbsoluteFill>
  );
};

export const QUAD_DEFAULT_D = beatF(QUAD_BEATS);
