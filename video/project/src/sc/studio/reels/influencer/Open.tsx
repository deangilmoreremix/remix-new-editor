// text-as-mask (opening) ported from demos/opening/text-as-mask/TextAsMask.tsx.
// Kept (all tuned, frames of the 150 f demo): 0-20 hold, 20-100 uniform drift translateX +110 -> -110 inside the glyphs (scale 1.15 folded into the zoom),
// 100-130 one bezier(.4,0,.2,1) takeover: mask wrapper scale 1 -> 26 with transform-origin PINNED INSIDE A SOLID STROKE (the stem of the I in "AI"), content layer counter-scaled
// by 1/maskS (wrapper and content driven separately), plus the un-masked cover layer fading in over endT .25-.9 as the safety net, then still.
// Changed: SCALE/dashboard -> "AI INFLUENCER" over the real result screenshot (drift happens on the photo; the takeover lands on a tight 1.9x crop of the real result frame; the
// bright result photo is used because the overview banner is mostly dark inside glyphs). Two lines (AI 360 px, INFLUENCER 280 px) because the name does not fit one line at >= 360 px.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg } from '../../StudioFilm';
import { ID, clamp } from './common';

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><text x="960" y="495" font-family="Inter, Helvetica, Arial, sans-serif" font-size="360" font-weight="900" text-anchor="middle" fill="white">AI</text><text x="960" y="815" font-family="Inter, Helvetica, Arial, sans-serif" font-size="280" font-weight="900" text-anchor="middle" fill="white">INFLUENCER</text></svg>`;
const MASK = `url("data:image/svg+xml,${encodeURIComponent(SVG)}")`;
const ORIGIN = '1103px 364px'; // solid stem of the "I" in AI (computed from Inter Black metrics)

const lerp = (t: number, a: number, b: number) => a + (b - a) * t;

const Page: React.FC<{ u: number; dx: number }> = ({ u, dx }) => {
  const s = lerp(u, 2.19, 1.9); // css scale (1.15x folded in, as the demo's dashS 1.15 -> 1)
  const fx = 720, fy = 477; // css coords of the face region of the real result frame
  return (
    <div style={{ position: 'absolute', inset: 0, transform: `translateX(${dx}px)` }}>
      <GuideImg studio={ID} file="result-preview-and-save" style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${960 - fx * s}px, ${540 - fy * s}px) scale(${s})` }} />
    </div>
  );
};

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const endT = interpolate(f, [100, 130], [0, 1], { ...clamp, easing: Easing.bezier(0.4, 0, 0.2, 1) });
  const driftX = interpolate(f, [20, 100], [110, -110], clamp);
  const dx = f < 100 ? driftX : interpolate(endT, [0, 1], [-110, 0]);
  const maskS = interpolate(endT, [0, 1], [1, 26]);
  const cover = interpolate(endT, [0.25, 0.9], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${maskS})`, transformOrigin: ORIGIN, WebkitMaskImage: MASK, maskImage: MASK, WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskSize: '1920px 1080px', maskSize: '1920px 1080px' }}>
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 / maskS})`, transformOrigin: ORIGIN }}>
          <Page u={endT} dx={dx} />
        </div>
      </div>
      <div style={{ position: 'absolute', inset: 0, opacity: cover }}>
        <Page u={endT} dx={dx} />
      </div>
    </AbsoluteFill>
  );
};
