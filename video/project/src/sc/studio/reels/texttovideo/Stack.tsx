// list-stack-press (ui-entrance) ported from demos/ui-entrance/list-stack-press/ListStackPress.tsx. Kept (all tuned): cues from f6 every 12 f (first-card anticipation: counter lights + scale .96->1 in f0-6),
// each card flies 22 f from 600 px below with bezier(.45,.05,.25,1.12) overshoot, alternating +-2deg tilt settling flat, scale 1.06->1, in-air shadow 0 32 64 -> settled tight; every later arrival presses the
// settled stack down 6 px (pulse [cue,cue+4,cue+8] -> [0,6,0]); lime emphasis bar grows 2-4 f after landing (7 f grow + 5 f fade, 72% height, 40% width); one glaze sweep over the whole stack (420 px, 14deg,
// -700 -> 2600 over 14 f, last landing - 12 f); screen-space DigitRoll counter, one digit per landing, 8 f roll (< 12 f spacing, settles before the end); frontal camera that only follows the stack down (zoom 1.2->.95).
// Changed: the paper cards are REAL crops of the step screenshot; amber -> lime (translucent wash, no solid bar over text); layout per chapter (vertical list vs 3+2 grid vs rows); counter has no caption text.
// The tuned 88 f timeline is followed by a slow drift in the final hold (camera only) so the shot fills its beats.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BG, BRAND, CL, Crop, LIME, Pill, Rect, cropSize } from './common';

export type Piece = { file: string; r: Rect; k: number; x: number; y: number; radius?: number };
export type CamKey = { frame: number; cx: number; cy: number; zoom: number };
const FLY = Easing.bezier(0.45, 0.05, 0.25, 1.12);
const DUR = 22, ROLL = 8;
const TILTS = [2, -2, 2, -2, 2, -2];
const DIGITS = '0123456789';

const DigitRoll: React.FC<{ pos: number; lineH: number }> = ({ pos, lineH }) => (
  <span style={{ display: 'inline-flex', overflow: 'hidden', height: lineH }}>
    <span style={{ display: 'inline-block', height: lineH }}>
      <span style={{ display: 'block', transform: `translateY(${-pos * lineH}px)` }}>
        {(DIGITS + DIGITS).split('').map((d, j) => (
          <span key={j} style={{ display: 'block', fontFamily: BRAND.font, fontWeight: 900, fontSize: 110, lineHeight: `${lineH}px`, color: LIME, fontVariantNumeric: 'tabular-nums' }}>{d}</span>
        ))}
      </span>
    </span>
  </span>
);

export const Stack: React.FC<{ n: number; pieces: Piece[]; cam: CamKey[]; counterTop?: number; D: number }> = ({ n, pieces, cam, counterTop = 60, D }) => {
  const f = useCurrentFrame();
  const CUES = pieces.map((_, i) => 6 + 12 * i);
  const lastLand = CUES[CUES.length - 1] + DUR;
  let roll = 0;
  for (const c of CUES) roll += interpolate(f, [c + DUR, c + DUR + ROLL], [0, 1], { ...CL, easing: Easing.bezier(0.25, 0.8, 0.25, 1) });
  const ant = interpolate(f, [0, 6], [0, 1], { ...CL, easing: Easing.out(Easing.quad) });
  const press = (i: number) => {
    let m = 0;
    for (let j = i + 1; j < CUES.length; j++) m = Math.max(m, interpolate(f, [CUES[j], CUES[j] + 4, CUES[j] + 8], [0, 6, 0], CL));
    return m;
  };
  const gS = lastLand - 12;
  const glazeX = interpolate(f, [gS, gS + 14], [-700, 2600], { ...CL, easing: Easing.bezier(0.45, 0, 0.35, 1) });
  const glazeVis = interpolate(f, [gS - 1, gS + 4, gS + 10, gS + 13], [0, 1, 1, 0], CL);
  // camera: tuned keys then a drift over the final hold
  const keys = [...cam, { ...cam[cam.length - 1], frame: D, zoom: cam[cam.length - 1].zoom + 0.035 }];
  const fr = keys.map((k) => k.frame);
  const ease = (a: number, b: number) => (g: number) => interpolate(g, [a, b], [0, 1], { ...CL, easing: Easing.inOut(Easing.cubic) });
  const lerpKey = (key: 'cx' | 'cy' | 'zoom') => {
    let v = keys[0][key];
    for (let i = 0; i < keys.length - 1; i++) if (f >= fr[i]) v = keys[i][key] + (keys[i + 1][key] - keys[i][key]) * ease(fr[i], fr[i + 1])(f);
    return v;
  };
  const cx = lerpKey('cx'), cy = lerpKey('cy'), z = lerpKey('zoom');
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transformOrigin: '0 0', transform: `translate(${960 - cx * z}px, ${540 - cy * z}px) scale(${z})` }}>
        {pieces.map((p, i) => {
          const cue = CUES[i];
          const t = interpolate(f, [cue, cue + DUR], [0, 1], { ...CL, easing: FLY });
          if (t <= 0) return null;
          const settled = t >= 0.999;
          const [w, h] = cropSize(p.r, p.k);
          const dy = 600 * (1 - t) + (settled ? press(i) : 0);
          const rot = TILTS[i] * (1 - t);
          const sc = 1.06 - 0.06 * t;
          const air = 1 - t;
          const shadow = settled ? `0 0 0 2px ${LIME}aa, 0 0 22px ${LIME}33, 0 2px 8px rgba(0,0,0,.5)` : `0 0 0 2px ${LIME}aa, 0 32px 64px rgba(0,0,0,${0.55 * air + 0.2})`;
          const hs = cue + DUR;
          const grow = interpolate(f, [hs + 2, hs + 9], [0, 1], { ...CL, easing: Easing.bezier(0.3, 0, 0.2, 1) });
          const fade = interpolate(f, [hs + 9, hs + 14], [1, 0], CL);
          return (
            <div key={i} style={{ position: 'absolute', left: p.x, top: p.y, width: w, height: h, transform: `translateY(${dy}px) rotate(${rot}deg) scale(${sc})`, transformOrigin: 'center center', borderRadius: p.radius ?? 14, boxShadow: shadow }}>
              <Crop file={p.file} r={p.r} k={p.k} radius={p.radius ?? 14} />
              {grow > 0 && fade > 0 ? <div style={{ position: 'absolute', left: 0, top: h * 0.72, width: `${grow * 40}%`, height: 30, background: LIME, opacity: 0.16 * fade, borderRight: `2px solid ${LIME}`, mixBlendMode: 'screen', pointerEvents: 'none' }} /> : null}
            </div>
          );
        })}
        <div style={{ position: 'absolute', top: 0, height: 1080, left: glazeX, width: 420, transform: 'rotate(14deg)', opacity: glazeVis * 0.35, mixBlendMode: 'screen', background: 'linear-gradient(90deg, transparent, rgba(240,255,180,0.9) 45%, rgba(240,255,180,0.9) 55%, transparent)', pointerEvents: 'none' }} />
      </div>
      <div style={{ position: 'absolute', top: counterTop, right: 96, opacity: 0.3 + 0.7 * ant, transform: `scale(${0.96 + 0.04 * ant})`, transformOrigin: 'top right', pointerEvents: 'none' }}>
        <DigitRoll pos={roll} lineH={110 * 1.15} />
      </div>
      <Pill n={n} />
    </AbsoluteFill>
  );
};
