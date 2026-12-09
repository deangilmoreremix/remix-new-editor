// OPEN: text-as-mask. Tuned timeline kept (20f hold, 80f drift, 30f bezier(0.4,0,0.2,1) takeover, scale 1->26, content counter-scale 1/S,
// un-masked cover layer fades in 0.25-0.9). Surface: the real overview screenshot shows through the letters of the studio name.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { BASE, LIME, Page, ST, cl } from './common';

const WORDS = ST.name.toUpperCase().split(' ');
const MASK_SVG = (fill: string, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">${WORDS.map((w, k) => `<text x="960" y="${k === 0 ? 470 : 810}" font-family="Inter, Helvetica, Arial, sans-serif" font-size="330" font-weight="900" letter-spacing="-8" text-anchor="middle" fill="${fill}" ${extra}>${w}</text>`).join('')}</svg>`;
const MASK_URL = `url("data:image/svg+xml,${encodeURIComponent(MASK_SVG('white'))}")`;
const ORIGIN = '50% 36%'; // inside the solid stem of the middle T of the first word

export const openSfx = (): StudioSfx[] => [{ at: 16, src: 'riser-cine', vol: 0.22, dur: 90 }, { at: 124, src: 'impact-cine-big', vol: 0.42, dur: 45 }];

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const endT = interpolate(f, [100, 130], [0, 1], { ...cl, easing: Easing.bezier(0.4, 0, 0.2, 1) });
  const driftX = interpolate(f, [20, 100], [110, -110], cl);
  const dx = f < 100 ? driftX : interpolate(endT, [0, 1], [-110, 0]);
  const dy = 170 * (1 - endT); // the page rides 170px low inside the letters so the banner art sits in the strokes
  const dashS = interpolate(endT, [0, 1], [1.15, 1]);
  const maskS = interpolate(endT, [0, 1], [1, 26]);
  const cover = interpolate(endT, [0.25, 0.9], [0, 1], cl);
  const outline = interpolate(endT, [0, 0.5], [1, 0], cl) * interpolate(f, [0, 12], [0, 1], cl);
  const motion: React.CSSProperties = { position: 'absolute', inset: 0, transform: `translate(${dx}px, ${dy}px) scale(${dashS})`, transformOrigin: '50% 50%' };
  const content = <div style={motion}><div style={{ position: 'absolute', inset: 0, background: BASE }} /><Page file="overview" /></div>;
  return (
    <div style={{ width: 1920, height: 1080, background: BASE, position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${maskS})`, transformOrigin: ORIGIN, opacity: outline }}>
        <div style={{ position: 'absolute', inset: 0, backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(MASK_SVG('none', `stroke="${LIME}" stroke-width="3"`))}")`, filter: `drop-shadow(0 0 14px ${LIME}aa)` }} />
      </div>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${maskS})`, transformOrigin: ORIGIN, WebkitMaskImage: MASK_URL, maskImage: MASK_URL, WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskSize: '1920px 1080px', maskSize: '1920px 1080px' }}>
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 / maskS})`, transformOrigin: ORIGIN }}>{content}</div>
      </div>
      <div style={{ position: 'absolute', inset: 0, opacity: cover }}>{content}</div>
    </div>
  );
};
