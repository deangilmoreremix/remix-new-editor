// CHAPTERS 2,4,6: timeline-travel (camera), a DIFFERENT form from the storyboard reel: the axis runs along the TOP third, cards HANG down from it
// (scaleY from their top edge), and the camera travels RIGHT-TO-LEFT (world slides right) instead of left-to-right.
// Kept from demo: travel f12-104, zoom to f114 (1 -> 1.28 out cubic), speed curve [0,.15,.88,1]->[0,.055,.9,1] inOut(quad), pop 6f before the camera reaches each
// tick (reverse-looked-up from the camera curve), spring damping 11 / stiffness 160 / mass .9 / 26f, minor tick dots as the speed reference, only the world layer moves.
// Changed: cards are real crops of the step image (480x300), last card = whole step image 1056x660, lime ticks, no tick text, axis y=190, 11 beats so the end holds > 60f.
import React from 'react';
import { Easing, interpolate, spring, useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { Crop, LIME, Pill, Stage, stepOf } from './common';
import type { C3 } from './Hub';

const AXIS_Y = 190, GAP = 1400;
const TICKS = [0, 1, 2, 3].map((k) => 960 + GAP * k); // k=3 is where the camera starts, k=0 is the stop (final big card)
const WORLD_W = 960 + GAP * 3 + 960;
const T0 = 12, T1 = 104, ZEND = 114;
const CW = 480, CH = 300, FW = 1056, FH = 660;
const camXAt = (f: number) => {
  const t = interpolate(f, [T0, T1], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return GAP * 3 - interpolate(t, [0, 0.15, 0.88, 1], [0, 0.055, 0.9, 1], { easing: Easing.inOut(Easing.quad) }) * GAP * 3;
};
const popOf = (tx: number) => { for (let f = T0; f <= T1; f++) if (camXAt(f) <= tx - 960) return f; return T1; };
const POPS = TICKS.map((x) => popOf(x) - 6);

export const timelineSfx = (): StudioSfx[] => [
  { at: 8, src: 'swoosh-quick', vol: 0.3 },
  ...[3, 2, 1].map((k) => ({ at: Math.max(0, POPS[k] + 4), src: 'hit-weak', vol: 0.22 })),
  { at: T1 - 2, src: 'impact-cine-big', vol: 0.4, dur: 40 },
];

export const Timeline: React.FC<{ i: number; crops: C3[] }> = ({ i, crops }) => {
  const f = useCurrentFrame();
  const { file } = stepOf(i);
  const camX = camXAt(f);
  const zoom = interpolate(f, [T1, ZEND], [1, 1.28], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <Stage>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${zoom})`, transformOrigin: '960px 540px' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: WORLD_W, height: 1080, transform: `translateX(${-camX}px)` }}>
          <div style={{ position: 'absolute', left: 200, top: AXIS_Y - 3, width: WORLD_W - 400, height: 6, background: 'rgba(255,255,255,0.16)', borderRadius: 3 }} />
          {Array.from({ length: 19 }).map((_, k) => (
            <div key={k} style={{ position: 'absolute', left: 960 + k * (GAP / 5) - 2, top: AXIS_Y - 12, width: 4, height: 24, background: 'rgba(255,255,255,0.28)', borderRadius: 2 }} />
          ))}
          {TICKS.map((tx, k) => {
            const s = spring({ frame: f - POPS[k], fps: 30, config: { damping: 11, stiffness: 160, mass: 0.9 }, durationInFrames: 26 });
            const last = k === 0;
            const w = last ? FW : CW, h = last ? FH : CH;
            const c = crops[2 - (k - 1)] ?? crops[0]; // k=3 -> crops[0], k=2 -> crops[1], k=1 -> crops[2]
            return (
              <div key={k} style={{ position: 'absolute', left: tx, top: 0 }}>
                <div style={{ position: 'absolute', left: -3, top: AXIS_Y - 28, width: 6, height: 56, background: LIME, borderRadius: 3 }} />
                {f >= POPS[k] && (
                  <div style={{ position: 'absolute', left: -w / 2, top: AXIS_Y + 36, width: w, height: h, transform: `scaleY(${s}) scaleX(${0.6 + 0.4 * s})`, transformOrigin: '50% 0%', opacity: Math.min(1, s * 2) }}>
                    {last ? (
                      <Crop file={file} x={0} y={0} w={1440} scale={FW / 1440} style={{ borderRadius: 18, boxShadow: `0 0 0 3px ${LIME}, 0 0 44px ${LIME}66` }} />
                    ) : (
                      <Crop file={file} x={c[0]} y={c[1]} w={c[2]} scale={CW / c[2]} style={{ borderRadius: 16, boxShadow: `0 0 0 2px ${LIME}aa, 0 0 26px ${LIME}33` }} />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <Pill i={i} />
    </Stage>
  );
};
