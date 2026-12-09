// OPEN: aurora-bloom-bg-flip (effects). Kept from the demo: grey #ececec -> #0a0a12 (not pure black), 3 blur(60px) blobs rising
// (translateY 32%->-6%, scale 1->1.25, t .04-.62 outCubic), flip t .63-.70 inOutQuad (~0.36 s) with blob opacity 1->0.4 and white blob 1-flip,
// orange core drift +-8% at 2.2 cycles, A sentence word blur-out (stagger .04, .10, inQuad), empty gap, B sentence outQuint blur-in (stagger .06, .11)
// with purple->white colour settle .16 later, bg written per frame with mix(). Timeline is the demo's 156 f (chapter is 162 f, 6 f still at the end).
// Changed: sentences = "smartvid.app" -> "Explore", Inter 900 at 26 design px (104 px).
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { DesignStage, E, lerp, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';

export const openSfx = (): StudioSfx[] => [{ at: 6, src: 'sweep-short', vol: 0.22 }, { at: 98, src: 'impact-cine-big', vol: 0.35 }, { at: 118, src: 'sparkle', vol: 0.25 }];

const mix = (a: number[], b: number[], k: number) => `rgb(${Math.round(a[0] + (b[0] - a[0]) * k)},${Math.round(a[1] + (b[1] - a[1]) * k)},${Math.round(a[2] + (b[2] - a[2]) * k)})`;
const DEEPP = [124, 92, 255], WHITE = [245, 245, 250], LIGHT = [236, 236, 236], DARK = [10, 10, 18];
const WA = ['smartvid.app'];
const WB = ['Explore'];
const FONT = `900 26px ${BRAND.font}`;

export const Open: React.FC = () => {
  const t = Math.min(1, useCurrentFrame() / 156);
  const rise = seg(t, 0.04, 0.62, E.outCubic);
  const flip = seg(t, 0.63, 0.7, E.inOutQuad);
  const blob = (extra: React.CSSProperties) => ({ position: 'absolute' as const, borderRadius: '50%', filter: 'blur(60px)', ...extra });
  return (
    <DesignStage bg={mix(LIGHT, DARK, flip)}>
      <div style={{ position: 'absolute', inset: '-10%', transform: `translateY(${lerp(rise, 32, -6)}%) scale(${lerp(rise, 1, 1.25)})`, opacity: lerp(flip, 1, 0.4) }}>
        <div style={blob({ left: '8%', bottom: '-45%', width: '90%', height: '85%', background: 'radial-gradient(circle,rgba(107,79,224,.85) 0%,rgba(107,79,224,0) 68%)' })} />
        <div style={blob({ left: '32%', bottom: '-32%', width: '44%', height: '46%', background: 'radial-gradient(circle,rgba(217,122,74,.9) 0%,rgba(217,122,74,0) 66%)', transform: `translateX(${Math.sin(t * Math.PI * 2.2) * 8}%)` })} />
        <div style={blob({ left: '-12%', bottom: '-40%', width: '64%', height: '60%', background: 'radial-gradient(circle,rgba(255,255,255,.8) 0%,rgba(255,255,255,0) 62%)', opacity: 1 - flip })} />
      </div>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', font: FONT, letterSpacing: '-0.02em' }}>
        <div style={{ position: 'absolute' }}>
          {WA.map((w, i) => { const o = seg(t, 0.46 + i * 0.04, 0.56 + i * 0.04, E.inQuad); return <span key={i} style={{ display: 'inline-block', margin: '0 .18em', color: '#1a1a1a', opacity: 1 - o, filter: `blur(${o * 8}px)` }}>{w}</span>; })}
        </div>
        <div style={{ position: 'absolute' }}>
          {WB.map((w, i) => { const d0 = 0.76 + i * 0.06; const a = seg(t, d0, d0 + 0.11, E.outQuint); const c = seg(t, d0 + 0.1, d0 + 0.26, E.outQuad); return <span key={i} style={{ display: 'inline-block', margin: '0 .18em', opacity: a, filter: `blur(${(1 - a) * 8}px)`, color: mix(DEEPP, WHITE, c) }}>{w}</span>; })}
        </div>
      </div>
    </DesignStage>
  );
};
