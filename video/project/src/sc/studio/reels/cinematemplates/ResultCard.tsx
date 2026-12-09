// RESULT: product-card-progressive-assemble (ui-entrance). The detail card builds itself field by field around the 5 s AI result clip.
// Kept (ProductCardProgressiveAssemble.tsx, recipe frames F(f)=f/60 -> t): image f0 / title f4 / three chips pop f8,10,12 / price row f16 / three body lines f30,32,34 / three swatches pop f40,42,44;
// every field lands with seg(t,F,F+0.1,outCubic): rise = translateY(6 -> 0) + opacity, pop = scale(outBack, 0.4 -> 1); the price demotion is a HARD cut at f26 (old value shrinks, greys, line-through)
// with the accent value springing in (E.spring(nk,.35), 1.15 -> 1, window .12); highlight blocks scaleX 0 -> 1 from the left, start F(30+li*2+4), travel .085; whole card breathes
// scale 1 -> 1.06 over t 0..0.75 outQuad; ~1.2 s of stillness at the end is kept.
// Changed: the card is dark (skin) with a lime neon outline; the "fields" are REAL crops of the screenshots (never retyped): title = the app's own heading, chips = its three chips, old price = the
// standby/placeholder row (demoted, struck) and the accent value = the action bar (Download / Publish) springing in, body lines = real control rows with a lime highlight sweep, swatches = real thumbnails;
// the product image is the result clip. Card B (second clip) runs the same recipe 1.45x faster with different crops.
import React from 'react';
import { AbsoluteFill, Easing } from 'remotion';
import { useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { ResultClip } from '../../StudioFilm';
import { BRAND } from '../../../beat';
import { Crop, LIME, Rect, ResultPill, lerp, seg } from './common';

const E = {
  outCubic: (x: number) => 1 - Math.pow(1 - x, 3),
  outQuad: (x: number) => x * (2 - x),
  outBack: (t: number, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
  spring: (t: number, bounce = 0.25) => { const w = 8 + 8 * (1 - bounce); return 1 - Math.exp(-6 * t) * Math.cos(w * t * bounce * 2.2); },
};
void Easing;
const F = (f: number) => f / 60;
const fieldStyle = (t: number, f0: number, mode: 'rise' | 'pop' = 'rise'): React.CSSProperties => {
  const k = seg(t, F(f0), F(f0) + 0.1, E.outCubic);
  return { opacity: Math.min(1, k * 2), transform: mode === 'pop' ? `scale(${lerp(E.outBack(Math.min(1, k)), 0.4, 1)})` : `translateY(${lerp(k, 6, 0)}px)` };
};
type C = { file: string; r: Rect };
export type CardDef = { clip: string; title: C; titleK: number; chips: C[]; old: C; oldK: [number, number]; neu: C; neuK: number; lines: { c: C; k: number; hl?: [number, number] }[]; sw: C[]; swK: number; speed: number };

export const resultSfx = (): StudioSfx[] => [{ at: 4, src: 'transition-soft', vol: 0.28 }, { at: 58, src: 'click-camera', vol: 0.26 }, { at: 62, src: 'sparkle-touch', vol: 0.28 }];

const Frame: React.FC<{ c: C; k: number; style?: React.CSSProperties; r?: number }> = ({ c, k, style, r = 12 }) => (
  <Crop file={c.file} r={c.r} k={k} style={{ borderRadius: r, outline: '1px solid rgba(255,255,255,0.10)', ...style }} />
);

export const ProductCardAssemble: React.FC<{ def: CardDef }> = ({ def }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, (f * def.speed) / 150);
  const push = seg(t, 0, 0.75, E.outQuad);
  const cut = t >= F(26);
  const nk = seg(t, F(26), F(26) + 0.12);
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(1200px 800px at 50% 45%, #12151b 0%, #05070b 70%)', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: 1560, height: 860, transform: `translate(-50%,-48%) scale(${lerp(push, 1, 1.06)})`, background: '#050608', borderRadius: 30, border: `2px solid ${LIME}`, boxShadow: `0 0 50px ${LIME}44, 0 30px 80px rgba(0,0,0,.6)`, display: 'flex', padding: 56, boxSizing: 'border-box', gap: 56, fontFamily: BRAND.font }}>
        <div style={{ flex: '0 0 520px', borderRadius: 20, overflow: 'hidden', background: '#000', position: 'relative', ...fieldStyle(t, 0) }}>
          <ResultClip name={def.clip} style={{ width: '100%', height: '100%' }} />
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minWidth: 0 }}>
          <div style={fieldStyle(t, 4)}><Frame c={def.title} k={def.titleK} r={8} style={{ outline: 'none', filter: 'brightness(1.4)' }} /></div>
          <div style={{ display: 'flex', gap: 12 }}>
            {def.chips.map((c, i) => <div key={i} style={fieldStyle(t, 8 + i * 2, 'pop')}><Frame c={c} k={1.9} r={99} /></div>)}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24, height: 80, ...fieldStyle(t, 16) }}>
            <div style={{ position: 'relative', filter: cut ? 'grayscale(1) brightness(0.8)' : 'none', opacity: cut ? 0.7 : 1, flex: 'none' }}>
              <Frame c={def.old} k={cut ? def.oldK[1] : def.oldK[0]} />
              {cut && <div style={{ position: 'absolute', left: -4, right: -4, top: '50%', height: 3, background: '#d7dae2', borderRadius: 2 }} />}
            </div>
            <div style={{ flex: 'none', opacity: Math.min(1, nk * 3), transform: `scale(${lerp(E.spring(nk, 0.35), 1.15, 1)})`, transformOrigin: 'left center' }}>
              <Frame c={def.neu} k={def.neuK} r={99} style={{ boxShadow: `0 0 22px ${LIME}55` }} />
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {def.lines.map((L, li) => (
              <div key={li} style={{ position: 'relative', alignSelf: 'flex-start', ...fieldStyle(t, 30 + li * 2) }}>
                <Frame c={L.c} k={L.k} />
                {L.hl && (
                  <div style={{ position: 'absolute', left: `${L.hl[0] * 100}%`, width: `${L.hl[1] * 100}%`, top: '14%', bottom: '14%', background: 'rgba(217,255,0,0.22)', borderRadius: 6, mixBlendMode: 'screen', transformOrigin: 'left center', transform: `scaleX(${seg(t, F(30 + li * 2 + 4), F(30 + li * 2 + 4) + 0.085, E.outCubic)})` }} />
                )}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 14 }}>
            {def.sw.map((c, i) => <div key={i} style={fieldStyle(t, 40 + i * 2, 'pop')}><Frame c={c} k={def.swK} r={16} /></div>)}
          </div>
        </div>
      </div>
      <ResultPill from={2} />
    </AbsoluteFill>
  );
};

const chip = (file: string, x: number, y: number, w: number, h: number): C => ({ file, r: { x, y, w, h } });
export const CARD_A: CardDef = {
  clip: 'faceless-clip', speed: 1,
  title: chip('quick-mode-vs-advanced', 526, 338, 461, 58), titleK: 1.8,
  chips: [chip('video-intent-panel', 837, 198, 59, 30), chip('video-intent-panel', 904, 198, 117, 30), chip('video-intent-panel', 1030, 198, 49, 30)],
  old: chip('video-intent-panel', 896, 362, 270, 58), oldK: [1.25, 0.9],
  neu: chip('result-preview', 518, 603, 472, 50), neuK: 1.2,
  lines: [{ c: chip('editable-output-tabs', 837, 245, 324, 31), k: 1.7, hl: [0.12, 0.42] }, { c: chip('video-intent-panel', 310, 252, 428, 61), k: 1.6, hl: [0.05, 0.4] }, { c: chip('video-intent-panel', 310, 327, 428, 61), k: 1.6 }],
  sw: [chip('result-preview', 387, 767, 79, 79), chip('result-preview', 475, 767, 79, 79), chip('result-preview', 564, 767, 79, 79)], swK: 1.3,
};
export const CARD_B: CardDef = {
  clip: 'faceless-niche-intro', speed: 1.45,
  title: chip('storyboard-hand-off', 526, 270, 461, 58), titleK: 1.8,
  chips: [chip('storyboard-hand-off', 662, 378, 59, 30), chip('storyboard-hand-off', 729, 378, 117, 30)],
  old: chip('storyboard-hand-off', 896, 668, 270, 58), oldK: [1.25, 0.9],
  neu: chip('storyboard-hand-off', 308, 482, 432, 68), neuK: 1.3,
  lines: [{ c: chip('storyboard-hand-off', 310, 631, 428, 66), k: 1.5, hl: [0.06, 0.4] }, { c: chip('storyboard-hand-off', 310, 706, 428, 66), k: 1.5, hl: [0.5, 0.45] }, { c: chip('editable-output-tabs', 837, 245, 324, 31), k: 1.7 }],
  sw: [chip('editable-output-tabs', 289, 786, 61, 46), chip('editable-output-tabs', 351, 786, 62, 46), chip('editable-output-tabs', 423, 786, 54, 46), chip('editable-output-tabs', 487, 786, 54, 46)], swK: 1.9,
};
