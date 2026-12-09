// CHAPTER 5 (Save to content): beat-cut crops (search field, the empty-state hint that names the action), then shot-transitions F deep form (portal-wipe V2):
// the real empty-state block grows into the window with bezier(0.7,0,0.3,1) 40f (slow then fast), 2-layer parallax inside only (far page 0.08, near 2 real cards 0.3, no blur),
// spread eased out over 33f so it stops 8f after the window completes. Adapted: the far layer lands on exactly the next screenshot's framing and the two near cards leave
// the frame, so the next shot can start from a clean landed page.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { beatF } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';
import { LIME, Page, Pill, Shot, ShotAt, Stage, View, cl, oc } from './common';

const EL = { x: 96 + 594 * 1.2, y: 436 * 1.2, w: 384, h: 142, r: 14 }; // the empty-state block on the landed page
export const ch5Sfx = (D: number): StudioSfx[] => [{ at: beatF(2), src: 'click-camera', vol: 0.3 }, { at: D - 74 + 25, src: 'impact-cine-big', vol: 0.3, dur: 40 }, { at: D - 74 + 45, src: 'sparkle', vol: 0.25 }];

export const Ch5: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const b = beatF;
  const R = f - (D - 74); // demo clock: window 25-65, spread 40-73
  const t = interpolate(R, [25, 65], [0, 1], { ...cl, easing: Easing.bezier(0.7, 0, 0.3, 1) });
  let body: React.ReactNode;
  if (f < b(2)) body = <Page file="save-to-content" />;
  else if (f < b(4)) body = <View file="save-to-content" s={interpolate(f, [b(2), b(4)], [1.7, 1.85], cl)} cx={1060} cy={300} />;
  else if (f < b(5)) body = <View file="save-to-content" s={interpolate(f, [b(4), b(5)], [1.7, 1.85], cl)} cx={754} cy={495} />;
  else if (t <= 0) body = <Page file="save-to-content" />;
  else {
    const x = EL.x * (1 - t), y = EL.y * (1 - t), w = EL.w + (1920 - EL.w) * t, h = EL.h + (1080 - EL.h) * t, r = EL.r * (1 - t);
    const spread = interpolate(R, [40, 73], [0, 1], { ...cl, easing: oc });
    const inner = 0.42 + 0.58 * t;
    const nearOp = 1 - interpolate(spread, [0.5, 1], [0, 1], cl);
    const k = Math.min(1.58, Math.max(1, w / EL.w));
    body = (
      <>
        <Page file="save-to-content" />
        <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: r, overflow: 'hidden', boxShadow: t < 1 ? `0 0 0 2px ${LIME}, 0 0 40px ${LIME}55` : 'none' }}>
          <div style={{ position: 'absolute', width: 1920, height: 1080, left: '50%', top: '50%', transform: `translate(-50%, -50%) scale(${inner})`, background: '#030303', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', inset: 0, transform: `scale(${0.93 + 0.07 * spread})`, transformOrigin: '960px 540px' }}><Page file="remove-delete" /></div>
            <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + spread * 0.3})`, transformOrigin: '960px 540px', opacity: nearOp }}>
              <div style={{ position: 'absolute', left: 90, top: 640, width: 330, height: 330, borderRadius: 18, overflow: 'hidden', boxShadow: `0 0 0 2px ${LIME}88` }}>
                <ShotAt file="remove-delete" s={1.6} cx={410} cy={468} tx={165} ty={165} />
              </div>
              <div style={{ position: 'absolute', left: 1440, top: 120, width: 330, height: 330, borderRadius: 18, overflow: 'hidden', boxShadow: `0 0 0 2px ${LIME}88` }}>
                <ShotAt file="remove-delete" s={1.6} cx={850} cy={468} tx={165} ty={165} />
              </div>
            </div>
          </div>
          <div style={{ position: 'absolute', inset: 0, opacity: Math.max(0, 1 - t * 2.4), overflow: 'hidden', background: '#030303' }}>
            <ShotAt file="save-to-content" s={1.2 * k} cx={754} cy={495} tx={w / 2} ty={h / 2} />
          </div>
        </div>
      </>
    );
  }
  return <Stage>{body}<Pill i={4} hideFrom={D - 74 + 22} /></Stage>;
};
