import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND, beatF } from '../../../beat';
import { BG, CL, LIME, STUDIO_NAME, Win } from './common';

// type-rhythm-sync, variant A font-weight-pump (demo FontWeightPump.tsx). Kept: envelope env=(1-t/10)^0.8 (t = frames after the hit, exactly 0 from t>=10),
// stroke 10px*env + fontWeight jump 400 -> 900 while env > 0.15, accent beats (3rd and 5th) add scaleX 1+0.08*env, one active hit at a time (hit spacing > 10 f),
// 5 beat dots below that flash and grow on the hit, dead still after the last decay (>= 30 f).
// Changed: hits are on whole beats of the BGM (beatF 1..5, spacing 14.8 f, not 20 f), so the pulse follows the kick; ink is white on #05070b, the dots are lime;
// a dimmed real hero strip of the studio sits behind the title; subtitle smartvid.app fades in after the last hit.
export const HITS = [1, 2, 3, 4, 5].map((b) => beatF(b) - beatF(0));
const ACC = new Set([2, 4]);
const DECAY = 10;
const envAt = (f: number, b: number) => { const t = f - b; return t < 0 || t >= DECAY ? 0 : Math.pow(1 - t / DECAY, 0.8); };

export const OpenPump: React.FC = () => {
  const f = useCurrentFrame();
  let env = 0, act = -1;
  HITS.forEach((b, i) => { const e = envAt(f, b); if (e > env) { env = e; act = i; } });
  const stroke = 10 * env;
  const weight = env > 0.15 ? 900 : 400;
  const scaleX = act >= 0 && ACC.has(act) ? 1 + 0.08 * env : 1;
  const bd = interpolate(f, [0, 20], [0, 1], CL);
  const sub = interpolate(f, [HITS[4] + 10, HITS[4] + 26], [0, 1], CL);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 109, top: 60, opacity: 0.34 * bd, WebkitMaskImage: 'linear-gradient(180deg,transparent,#000 25%,#000 75%,transparent)' }}>
        <Win file="overview" x={99} y={88} w={1309} h={241} k={1.3} />
      </div>
      <div style={{ position: 'absolute', left: 360, top: 220, width: 1200, height: 640, background: 'radial-gradient(ellipse at center, rgba(217,255,0,0.08) 0%, rgba(0,0,0,0) 65%)' }} />
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontFamily: BRAND.font, fontSize: 200, fontWeight: weight, color: '#fff', letterSpacing: 6, whiteSpace: 'nowrap', WebkitTextStroke: `${stroke}px #fff`, transform: `scaleX(${scaleX})`, opacity: interpolate(f, [0, 8], [0, 1], CL) }}>{STUDIO_NAME}</div>
      </div>
      <div style={{ position: 'absolute', top: 700, left: 0, width: 1920, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 32, color: LIME, letterSpacing: '0.3em', opacity: sub }}>smartvid.app</div>
      <div style={{ position: 'absolute', left: 0, bottom: 130, width: 1920, display: 'flex', justifyContent: 'center', gap: 56 }}>
        {HITS.map((b, i) => {
          const e = envAt(f, b);
          return (
            <div key={i} style={{ width: 26, height: 26, borderRadius: 13, background: 'rgba(255,255,255,0.18)', position: 'relative', transform: `scale(${1 + 0.8 * e})` }}>
              <div style={{ position: 'absolute', inset: 0, borderRadius: 13, background: LIME, boxShadow: `0 0 18px ${LIME}`, opacity: e > 0.02 ? Math.min(1, 0.3 + e * 1.2) : 0 }} />
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
export const openSfx = () => [{ at: HITS[2], src: 'hit-weak', vol: 0.18 }, { at: HITS[4], src: 'hit-weak', vol: 0.22 }, { at: HITS[4] + 12, src: 'sparkle', vol: 0.25 }];
