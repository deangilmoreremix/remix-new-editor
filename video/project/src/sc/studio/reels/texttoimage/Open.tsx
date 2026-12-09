// OPEN: flying-words (typography). Word tunnel along z, tuned values kept: perspective 1100 (design coords 480x270 via DesignStage),
// z -1750 -> +800 linear, golden-angle placement, radius 82+rand*165 (y*0.6), life curve [0,1,.5,.2,0] @ [0,.25,.6,.85,1],
// drift .5+u*1.35, blur from u>.86 ((u-.86)*26), centre glow breathing, 22 always-mounted items, one cycle = 90f (as the demo's 2 cycles/180f).
// Changed: word list = the allowed copy strings (repeated to 22 items), lime/white palette on #05070b, font Inter 800 smaller (phrases are longer than
// the demo's words), a lime title "Text to Image" fades in over the tunnel (hold >= 30f).
import React from 'react';
import { useCurrentFrame, interpolate } from 'remotion';
import { DesignStage, lerp, rand } from '../../../Motion';
import { BRAND } from '../../../beat';
import { STUDIO_NAME } from './common';
import type { StudioSfx } from '../../StudioFilm';

const PHRASES = [STUDIO_NAME, 'Open the studio', 'Example prompts', 'Why choose our text to image cards', 'Result', 'smartvid.app', 'Every creative tool, one place.'];
const N = 22;
const ITEMS = Array.from({ length: N }, (_, i) => {
  const a = i * 2.39996 + rand(i * 7 + 1) * 0.8;
  const r = 82 + rand(i * 13 + 2) * 165;
  const lime = rand(i * 5 + 4) > 0.45;
  return { text: PHRASES[i % PHRASES.length], fs: 11 + rand(i + 3) * 8, x: Math.cos(a) * r, y: Math.sin(a) * r * 0.6, rz: (rand(i + 21) - 0.5) * 14, ph: i / N, c: lime ? BRAND.lime : '#ffffff' };
});
const OP = [0, 1, 0.5, 0.2, 0];
const OT = [0, 0.25, 0.6, 0.85, 1];
const curve = (u: number) => { for (let k = 0; k < 4; k++) if (u <= OT[k + 1]) { const p = (u - OT[k]) / (OT[k + 1] - OT[k]); return OP[k] + (OP[k + 1] - OP[k]) * p; } return 0; };

export const openSfx = (): StudioSfx[] => [{ at: 0, src: 'air-woosh-quick', vol: 0.3 }, { at: 34, src: 'sparkle', vol: 0.25 }];

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / 90; // cycles
  const ti = interpolate(f, [26, 44], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <DesignStage bg={`radial-gradient(60% 60% at 50% 50%,#0d1408,${BRAND.bg} 75%)`}>
        <div style={{ position: 'absolute', inset: 0, perspective: 1100, overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, transformStyle: 'preserve-3d' }}>
            {ITEMS.map((it, i) => {
              const u = (t + it.ph) % 1;
              const z = lerp(u, -1750, 800);
              const drift = 0.5 + u * 1.35;
              return (
                <div key={i} style={{ position: 'absolute', left: 0, top: 0, whiteSpace: 'nowrap', fontWeight: 800, fontSize: it.fs, lineHeight: 1, fontFamily: BRAND.font, letterSpacing: '0.5px', color: it.c, textShadow: `0 0 10px ${BRAND.lime}66`, margin: '-8px 0 0 -40px', transform: `translate3d(${it.x * drift}px,${it.y * drift}px,${z}px) rotateZ(${it.rz}deg)`, opacity: curve(u), filter: u > 0.86 ? `blur(${(u - 0.86) * 26}px)` : 'none' }}>{it.text}</div>
              );
            })}
          </div>
          <div style={{ position: 'absolute', left: '50%', top: '50%', width: 220, height: 220, margin: -110, borderRadius: '50%', background: 'radial-gradient(circle,rgba(217,255,0,.18),transparent 68%)', filter: 'blur(6px)', opacity: 0.75 + Math.sin(t * Math.PI * 2) * 0.12 }} />
        </div>
      </DesignStage>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', opacity: ti, transform: `scale(${0.94 + 0.06 * ti})` }}>
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 168, letterSpacing: -4, color: '#fff', textShadow: `0 0 50px ${BRAND.lime}88, 0 6px 30px #000`, padding: '10px 60px', borderRadius: 40, border: `4px solid ${BRAND.lime}`, background: 'rgba(5,7,11,0.55)', boxShadow: `0 0 40px ${BRAND.lime}55` }}>{STUDIO_NAME}</div>
      </div>
    </div>
  );
};
