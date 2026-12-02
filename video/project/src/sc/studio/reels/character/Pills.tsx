// floating-glossy-label-pills (ui-entrance) ported from demos/ui-entrance/floating-glossy-label-pills/FloatingGlossyLabelPills.tsx.
// Kept (design 480x270 -> x4): 4-panel ring track, SP 232, panel top 75, BEATS 0.200/0.483/0.688 with d .185/.15/.15 (first beat 0.85*inOutCubic + 0.15*outCubic(0.28) tail),
// opening trackX -11 -> 0 over .19 outQuart, d-driven scale lerp(close,.62,1) / opacity lerp(min(1,close*2.4),.78,1) / blur d*1.3 / panel sink d*80 / pill sink d*92 (pill sinks more),
// 3-layer glossy pill (180deg gradient + inset white/dark shadow + 76% shine on the top 38%), drifting fog blobs, cursor hard-appears at .717 and outQuart-glides to the last pill's right end by .90.
// Changed: grey wireframe panels -> real screenshots (cropped to 1310x900 CSS so no count labels show), pill copy = the step numbers and labels, accent grey-blue -> lime (dark text on lime),
// white paper -> brand ink with lime fog, fixed pill width so the cursor end point stays valid (card pitfall: re-mark the cursor end when the copy changes).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { GuideImg } from '../../StudioFilm';
import { STEPS, stepFile } from './common';

const DEMO = 120, K = 4, W = 252 * K, CROPW = 1310, SP = 232 * K, PANEL_TOP = 75 * K, PW = 800;
const PANEL_H = Math.round(W * 900 / CROPW);
const BEATS = [{ b: 0.2, d: 0.185, tail: 0.28 }, { b: 0.483, d: 0.15, tail: 0 }, { b: 0.688, d: 0.15, tail: 0 }];
const FOGS = [{ left: '68%', top: '8%' }, { left: '4%', top: '60%' }, { left: '40%', top: '82%' }];

export const Pills: React.FC<{ steps: number[] }> = ({ steps }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / DEMO);
  let trackX = -11 * K * (1 - seg(t, 0, 0.19, E.outQuart));
  for (const B of BEATS) {
    const p = B.tail ? 0.85 * seg(t, B.b, B.b + B.d, E.inOutCubic) + 0.15 * seg(t, B.b, B.b + B.tail, E.outCubic) : seg(t, B.b, B.b + B.d, E.inOutCubic);
    trackX += p * SP;
  }
  const N = steps.length, RING = N * SP;
  const cp = seg(t, 0.717, 0.9, E.outQuart);
  const cur = { x0: 1620, y0: 150, x1: 960 + PW / 2 - 80, y1: 112 + 45 + 36 };
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(55% 75% at 106% 42%, rgba(217,255,0,.30), transparent 70%), radial-gradient(42% 50% at -6% 88%, rgba(120,150,0,.30), transparent 70%), radial-gradient(48% 40% at 12% -10%, rgba(217,255,0,.18), transparent 70%)' }} />
      {FOGS.map(({ left, top }, i) => (
        <div key={i} style={{ position: 'absolute', left, top, width: 960, height: 640, borderRadius: '50%', filter: 'blur(200px)', background: 'rgba(217,255,0,.10)', transform: `translate(${Math.sin(t * Math.PI * 2 * 0.5 + i * 2.1) * 72}px,${Math.cos(t * Math.PI * 2 * 0.4 + i) * 48}px)` }} />
      ))}
      {steps.map((s, i) => {
        let wx = trackX - i * SP;
        wx = ((wx % RING) + RING * 1.5) % RING - RING / 2;
        const d = Math.min(1, Math.abs(wx) / SP), close = 1 - d, sc = lerp(close, 0.62, 1);
        return (
          <div key={i} style={{ position: 'absolute', left: '50%', top: 0, width: W, height: 1080, marginLeft: -W / 2, transform: `translateX(${wx}px)`, opacity: lerp(Math.min(1, close * 2.4), 0.78, 1), filter: `blur(${d * 1.3 * K}px)`, zIndex: close > 0.5 ? 2 : 1 }}>
            <div style={{ position: 'absolute', left: 0, top: PANEL_TOP, width: W, height: PANEL_H, borderRadius: 32, overflow: 'hidden', transformOrigin: '50% 0', background: BRAND.bg, boxShadow: `0 0 0 6px rgba(217,255,0,.55), 0 56px 136px rgba(0,0,0,.6)`, transform: `translateY(${d * 80 * K}px) scale(${sc})` }}>
              <GuideImg studio="character" file={stepFile(s)} style={{ position: 'absolute', left: 0, top: 0, width: 1440 * (W / CROPW), height: 900 * (W / CROPW), maxWidth: 'none' }} />
            </div>
            <div style={{ position: 'absolute', left: '50%', top: 28 * K, width: PW, textAlign: 'center', boxSizing: 'border-box', padding: '14px 0', borderRadius: 999, whiteSpace: 'nowrap', fontFamily: BRAND.font, fontWeight: 900, fontSize: 52, color: '#05070b', background: 'linear-gradient(180deg,#f2ff8a 0%,#d9ff00 45%,#8fa800 100%)', boxShadow: 'inset 0 8px 12px rgba(255,255,255,.65), inset 0 -16px 32px rgba(40,50,0,.5), 0 48px 112px rgba(120,150,0,.35)', transform: `translateX(-50%) translateY(${d * 92 * K}px) scale(${sc})` }}>
              {s}&nbsp;&nbsp;{STEPS[s - 1].label}
              <div style={{ position: 'absolute', left: '12%', top: 10, width: '76%', height: '38%', borderRadius: 999, background: 'linear-gradient(180deg,rgba(255,255,255,.75),rgba(255,255,255,0))', pointerEvents: 'none' }} />
            </div>
          </div>
        );
      })}
      <div style={{ position: 'absolute', width: 0, height: 0, borderLeft: '32px solid #0d0d11', borderRight: '16px solid transparent', borderBottom: '56px solid transparent', filter: 'drop-shadow(0 0 3px #fff) drop-shadow(0 0 3px #fff) drop-shadow(0 8px 12px rgba(0,0,0,.5))', transform: 'rotate(-16deg)', opacity: seg(t, 0.717, 0.725), zIndex: 5, left: lerp(cp, cur.x0, cur.x1), top: lerp(cp, cur.y0, cur.y1) }} />
    </AbsoluteFill>
  );
};
