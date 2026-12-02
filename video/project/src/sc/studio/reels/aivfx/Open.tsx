// aurora-bloom-bg-flip (open). Kept from the demo: three blur blobs rise seg(.04-.62, outCubic) translateY 32%->-6% + scale 1->1.25; flip seg(.63-.70, inOutQuad)
// (~0.36 s) light #ececec -> #0a0a12 (not pure black), blobs opacity 1->.4, white melt layer 1-flip; orange-core-style centre blob drifts translateX +-8% (2.2 cycles);
// sentence A word-by-word blur-out (inQuad, blur->8px) .46-.56, ~0.6 s empty gap, sentence B word blur-in (outQuint, stagger .06, .11 each) then colour settle (.10 later, .16 long);
// bg colour written per frame with mix(), no CSS transitions. Timeline in a 155 f design time; the last frames hold.
// Changed: blobs are lime + teal (the whole group, blobs and sentence-B colour together, swapped to brand), blur 240 px (design space x4), sentences are our strings
// ("Every creative tool, one place." / "AI VFX"), and the real overview screenshot rises with the blobs (it is the first step image) and stays after the flip.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, lerp, seg } from '../../../Motion';
import { ChapterPill, NAME, Shot } from './common';

const mix = (a: number[], b: number[], k: number) => `rgb(${Math.round(a[0] + (b[0] - a[0]) * k)},${Math.round(a[1] + (b[1] - a[1]) * k)},${Math.round(a[2] + (b[2] - a[2]) * k)})`;
const LIME = [217, 255, 0], WHITE = [245, 247, 250], LIGHT = [236, 236, 236], DARK = [10, 10, 18];
const WA = 'Every creative tool, one place.'.split(' ');
const WB = NAME.split(' ');
const FONT = `900 92px/1 ${BRAND.font}`;

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 155);
  const rise = seg(t, 0.04, 0.62, E.outCubic);
  const flip = seg(t, 0.63, 0.7, E.inOutQuad);
  const cardY = lerp(seg(t, 0.04, 0.5, E.outCubic), 760, 0);
  return (
    <div style={{ position: 'absolute', inset: 0, background: mix(LIGHT, DARK, flip), overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: '-10%', transform: `translateY(${lerp(rise, 32, -6)}%) scale(${lerp(rise, 1, 1.25)})`, opacity: lerp(flip, 1, 0.4) }}>
        <div style={{ position: 'absolute', borderRadius: '50%', filter: 'blur(240px)', left: '8%', bottom: '-45%', width: '90%', height: '85%', background: 'radial-gradient(circle,rgba(190,235,0,.85) 0%,rgba(190,235,0,0) 68%)' }} />
        <div style={{ position: 'absolute', borderRadius: '50%', filter: 'blur(240px)', left: '32%', bottom: '-32%', width: '44%', height: '46%', background: 'radial-gradient(circle,rgba(30,190,160,.9) 0%,rgba(30,190,160,0) 66%)', transform: `translateX(${Math.sin(t * Math.PI * 2.2) * 8}%)` }} />
        <div style={{ position: 'absolute', borderRadius: '50%', filter: 'blur(240px)', left: '-12%', bottom: '-40%', width: '64%', height: '60%', background: 'radial-gradient(circle,rgba(255,255,255,.8) 0%,rgba(255,255,255,0) 62%)', opacity: 1 - flip }} />
      </div>
      <div style={{ position: 'absolute', left: 456, top: 318 + cardY, borderRadius: 22, overflow: 'hidden', boxShadow: `0 30px 90px rgba(0,0,0,${lerp(flip, 0.35, 0.6)}), 0 0 0 2px ${BRAND.lime}66` }}>
        <Shot file="overview" k={0.7} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 150, height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', font: FONT }}>
        <div style={{ position: 'absolute', whiteSpace: 'nowrap' }}>
          {WA.map((w, i) => {
            const out = seg(t, 0.44 + i * 0.03, 0.54 + i * 0.03, E.inQuad);
            return <span key={i} style={{ display: 'inline-block', margin: '0 .18em', color: '#111', opacity: 1 - out, filter: `blur(${out * 8}px)` }}>{w}</span>;
          })}
        </div>
        <div style={{ position: 'absolute', whiteSpace: 'nowrap', fontSize: 150 }}>
          {WB.map((w, i) => {
            const d0 = 0.76 + i * 0.06;
            const a = seg(t, d0, d0 + 0.11, E.outQuint);
            const c = seg(t, d0 + 0.1, d0 + 0.26, E.outQuad);
            return <span key={i} style={{ display: 'inline-block', margin: '0 .18em', opacity: a, filter: `blur(${(1 - a) * 8}px)`, color: mix(LIME, WHITE, c) }}>{w}</span>;
          })}
        </div>
      </div>
      <ChapterPill n={1} at={130} />
    </div>
  );
};
