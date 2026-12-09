// CHAPTER 4 (Upload): beat-cut crops of the toolbar, then shot-transitions E (whip-pan, brake form): a rail of real screenshots whips past
// and brakes onto the next step. Kept: 30f hold -> 12f full-speed leg covering 70% of the route -> 48f ease-out(cubic) tail -> still;
// directional blur sized to the frame speed (the library package is not installed here, so an SVG horizontal gaussian stands in for CameraMotionBlur).
import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { beatF } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';
import { Page, Pill, Stage, View, cl, oc } from './common';

const RAIL = ['upload', 'overview', 'browse-stock-media', 'preview', 'remove-delete', 'save-to-content'];
const END = (RAIL.length - 1) * 1920;
const dxAt = (R: number) => {
  // demo: interpolate(frame, [30, 42, 90], [0, 0.7*END, END], easing out cubic per segment)
  if (R <= 30) return 0;
  if (R <= 42) return END * 0.7 * oc((R - 30) / 12);
  return END * (0.7 + 0.3 * oc(Math.min(1, (R - 42) / 48)));
};
export const ch4Sfx = (D: number): StudioSfx[] => [{ at: beatF(2), src: 'click-camera', vol: 0.3 }, { at: D - 62, src: 'swoosh-quick', vol: 0.4 }];

export const Ch4: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const b = beatF;
  const R = f - (D - 91); // rail clock: whip 30-42, brake 42-90
  if (R >= 30) {
    const dx = dxAt(R);
    const sd = Math.min(110, Math.abs(dx - dxAt(R - 1)) * 0.16);
    return (
      <Stage>
        <svg width={0} height={0} style={{ position: 'absolute' }}><filter id="mb" x="-5%" y="0" width="110%" height="100%"><feGaussianBlur stdDeviation={`${sd} 0`} /></filter></svg>
        <div style={{ position: 'absolute', inset: 0, filter: sd > 0.4 ? 'url(#mb)' : undefined }}>
          {RAIL.map((file, k) => {
            const x = k * 1920 - dx;
            if (x < -1930 || x > 1930) return null;
            return <div key={file} style={{ position: 'absolute', left: x, top: 0, width: 1920, height: 1080 }}><Page file={file} />{k === 0 && <Pill i={3} />}</div>;
          })}
        </div>
      </Stage>
    );
  }
  let body: React.ReactNode;
  if (f < b(2) || f >= b(5)) body = <Page file="upload" />;
  else if (f < b(4)) body = <View file="upload" s={interpolate(f, [b(2), b(4)], [1.7, 1.86], cl)} cx={560} cy={330} />;
  else body = <View file="upload" s={interpolate(f, [b(4), b(5)], [1.5, 1.6], cl)} cx={interpolate(f, [b(4), b(5)], [740, 800], cl)} cy={330} />;
  return <Stage>{body}<Pill i={3} /></Stage>;
};
