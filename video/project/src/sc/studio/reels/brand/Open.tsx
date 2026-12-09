// word-relay-geometry ported from demos/typography/word-relay-geometry/WordRelayGeometry.tsx (design grid 480x270, CSS zoom x4).
// Kept: three slots [0,.36]/[.32,.68]/[.64,1] with in 0.07 outCubic / out 0.05 inQuad, outline (1px #6a7186) -> fill clip reveal (window .12, outline keeps .25),
// dashed circle r=100 dash 5 7 scale .4->1 spinning with the global t*30deg, three solid circles r=62 at x -110/0/110 via pathLength trim with phase 0.06, exit trim subtracted,
// last word: sheen (100deg gradient, 280% size, 100%->0% sweep, window .08-.26) then white at .27-.34 with 18px glow, exit scale .86, 20 dust motes (seeded).
// Changed: relay clock compressed 180 -> 150 f (open must also show step 1); words are Brand / Studio / smartvid.app (allowed copy); Inter 900; geometry tinted lime-dim on #05070b;
// then the step-1 screenshot rises in after a >=30 f still wordmark hold.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, rand, seg } from '../../../Motion';
import { BG, BRAND, Framed, Pill, clamp01 } from './common';

const T_LEN = 150;
const CIRC_R = 78;
const PARTS = Array.from({ length: 20 }, (_, i) => ({ size: 1 + rand(i * 3) * 1.4, x: rand(i) * 100, ph: rand(i + 40), sp: 0.5 + rand(i + 80) * 0.8 }));
type Geom = { x: number; r: number; dash?: boolean; d?: number };
const SLOTS: { label: string; size: number; geom: Geom[]; t0: number; t1: number }[] = [
  { label: 'Brand', size: 56, geom: [{ x: 0, r: CIRC_R + 22, dash: true }], t0: 0, t1: 0.36 },
  { label: 'Studio', size: 56, geom: [{ x: -110, r: 62, d: 0 }, { x: 0, r: 62, d: 0.06 }, { x: 110, r: 62, d: 0.12 }], t0: 0.32, t1: 0.68 },
  { label: 'smartvid.app', size: 42, geom: [], t0: 0.64, t1: 1 },
];
const GEO = 'rgba(217,255,0,0.42)';

export const OpenReel: React.FC<{ D: number }> = ({ D }) => {
  void D;
  const f = useCurrentFrame();
  const t = clamp01(f / T_LEN);
  const out = seg(f, 178, 200, E.inQuad); // wordmark leaves after the >=30 f still hold (white at f=147)
  const rise = seg(f, 176, 206, E.outCubic);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 480, height: 270, zoom: 4, opacity: 1 - out * 0.9 }}>
        {PARTS.map((p, i) => {
          const y = (1 - ((t * p.sp + p.ph) % 1)) * 110 - 5;
          return <div key={i} style={{ position: 'absolute', width: p.size, height: p.size, borderRadius: '50%', background: '#fff', left: `${p.x}%`, top: `${y}%`, opacity: 0.12 + 0.18 * Math.sin((t * 3 + p.ph) * Math.PI * 2) ** 2 }} />;
        })}
        {SLOTS.map(({ label, size, geom, t0, t1 }, i) => {
          const isLast = i === SLOTS.length - 1;
          const tin = seg(t, t0, t0 + 0.07, E.outCubic);
          const tout = isLast ? 0 : seg(t, t1 - 0.05, t1, E.inQuad);
          const alive = tin > 0 && tout < 1;
          const fillp = seg(t, t0 + 0.06, t0 + 0.18, E.inOutCubic);
          const sh = seg(t, t0 + 0.05, t0 + 0.2, E.outQuad);
          const sweep = seg(t, t0 + 0.08, t0 + 0.26, E.inOutCubic);
          const white = seg(t, t0 + 0.27, t0 + 0.34, E.outQuad);
          return (
            <div key={label} style={{ position: 'absolute', inset: 0, opacity: alive ? tin * (1 - tout) : 0 }}>
              <svg viewBox="-240 -135 480 270" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
                {geom.map((g, k) => {
                  if (g.dash) {
                    const grow = seg(t, t0 + 0.01, t0 + 0.14, E.outCubic);
                    return <circle key={k} cx={g.x} cy={0} r={g.r} fill="none" stroke={GEO} strokeWidth={1.1} strokeDasharray="5 7" opacity={grow * (1 - tout)} transform={`rotate(${-90 + t * 30}) scale(${lerp(grow, 0.4, 1)})`} />;
                  }
                  const trim = seg(t, t0 + 0.02 + (g.d || 0), t0 + 0.14 + (g.d || 0), E.outCubic) - seg(t, t1 - 0.06, t1, E.inQuad) * (isLast ? 0 : 1);
                  return <circle key={k} cx={g.x} cy={0} r={g.r} fill="none" stroke={GEO} strokeWidth={1.1} pathLength={1} strokeDasharray="1" strokeDashoffset={1 - Math.max(0, trim)} transform="rotate(-90)" />;
                })}
              </svg>
              <div style={{ position: 'absolute', left: '50%', top: '50%', transform: `translate(-50%,-50%) scale(${lerp(tout, 1, 0.86)})`, fontFamily: BRAND.font, fontSize: size, fontWeight: 900, lineHeight: 1.3, whiteSpace: 'nowrap' }}>
                <div style={{ color: 'transparent', WebkitTextStroke: '1px #6a7186', opacity: isLast ? 1 - sh : 1 - fillp * 0.75 }}>{label}</div>
                {isLast ? (
                  <>
                    <div style={{ position: 'absolute', inset: 0, color: '#fff', opacity: white, textShadow: `0 0 ${white * 18}px rgba(255,255,255,.3)` }}>{label}</div>
                    <div style={{ position: 'absolute', inset: 0, color: 'transparent', backgroundImage: 'linear-gradient(100deg,#585f72 0%,#8d95aa 38%,#ffffff 50%,#8d95aa 62%,#585f72 100%)', backgroundSize: '280% 100%', WebkitBackgroundClip: 'text', backgroundClip: 'text', opacity: sh * (1 - white), backgroundPosition: `${lerp(sweep, 100, 0)}% 0` }}>{label}</div>
                  </>
                ) : (
                  <div style={{ position: 'absolute', inset: 0, color: '#fff', clipPath: `inset(-20% ${(1 - fillp) * 100}% -20% 0)` }}>{label}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {rise > 0 ? <Framed file="overview" style={{ opacity: rise, transform: `translateY(${(1 - rise) * 70}px) scale(${lerp(rise, 0.94, 1)})` }} /> : null}
      <Pill step={0} f={f} a={188} b={200} />
    </AbsoluteFill>
  );
};
