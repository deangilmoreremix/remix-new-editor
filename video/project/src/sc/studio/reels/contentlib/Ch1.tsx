// CHAPTER 1 (Open the studio): beat cuts over real crops, then shot-transitions F (mask-wipe): the real "Browse Stock Media" button
// grows into the full window and the next step's screenshot grows out of it. Kept: 45f single bezier(0.5,0,0.2,1), window geometry
// and inner scene driven by the same t, inner scale 0.42 -> 1, face fades with opacity 1 - 2.2t (a little faster here: the face is a 8x-blown button).
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { beatF } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';
import { LIME, Page, Pill, Shot, ShotAt, Stage, View, cl } from './common';

// the button, css px on the 1440x900 screenshot (lime ring of the next screenshot)
const BTN = { x: 146, y: 274, w: 187, h: 46 };
export const ch1Sfx = (D: number): StudioSfx[] => [{ at: beatF(2), src: 'click-camera', vol: 0.25 }, { at: D - 46, src: 'sweep-short', vol: 0.3 }];

export const Ch1: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const b = beatF;
  const T0 = D - 46; // window start (45f)
  const t = interpolate(f, [T0, T0 + 45], [0, 1], { ...cl, easing: Easing.bezier(0.5, 0, 0.2, 1) });
  let body: React.ReactNode;
  if (f < b(2)) body = <Page file="overview" />;
  else if (f < b(4)) body = <View file="overview" s={interpolate(f, [b(2), b(4)], [1.6, 1.72], cl)} cx={610} cy={345} />;
  else if (f < b(6)) body = <View file="overview" s={interpolate(f, [b(4), b(6)], [1.55, 1.68], cl)} cx={interpolate(f, [b(4), b(6)], [640, 760], cl)} cy={330} />;
  else if (t <= 0) body = <Page file="overview" />;
  else {
    const g0 = { x: 96 + BTN.x * 1.2, y: BTN.y * 1.2, w: BTN.w * 1.2, h: BTN.h * 1.2, r: BTN.h * 0.6 };
    const x = g0.x * (1 - t), y = g0.y * (1 - t), w = g0.w + (1920 - g0.w) * t, h = g0.h + (1080 - g0.h) * t, r = g0.r * (1 - t);
    const inner = 0.42 + 0.58 * t;
    const k = Math.min(1.58, Math.max(1, w / g0.w));
    body = (
      <>
        <Page file="overview" />
        <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: r, overflow: 'hidden', boxShadow: t < 1 ? `0 0 0 2px ${LIME}, 0 0 34px ${LIME}66` : 'none' }}>
          <div style={{ position: 'absolute', width: 1920, height: 1080, left: '50%', top: '50%', transform: `translate(-50%, -50%) scale(${inner})`, overflow: 'hidden', background: '#030303' }}>
            <Page file="browse-stock-media" />
          </div>
          <div style={{ position: 'absolute', inset: 0, opacity: Math.max(0, 1 - t * 3), overflow: 'hidden', background: '#030303' }}>
            <ShotAt file="overview" s={1.2 * k} cx={BTN.x + BTN.w / 2} cy={BTN.y + BTN.h / 2} tx={w / 2} ty={h / 2} />
          </div>
        </div>
      </>
    );
  }
  return <Stage>{body}<Pill i={0} hideFrom={T0 - 2} /></Stage>;
};
