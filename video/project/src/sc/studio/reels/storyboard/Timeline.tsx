// CHAPTERS 1-2: timeline-travel (data). The camera accelerates along a horizontal tick axis, a card springs up at each tick as the
// camera reaches it, then the last tick is hit with a hard brake and a push-in. Cards = crops of the REAL step screenshot,
// the last tick's card is the whole screenshot.
// Kept from the demo: TRAVEL f12-104, zoom to f114 (1 -> 1.28, out cubic), camX curve [0,.15,.88,1] -> [0,.055,.9,1] inOut(quad),
// pop 6f before the camera arrives (reverse-looked-up from camX), spring damping 11 / stiffness 160 / mass .9 / 26f, scaleY from the
// bottom edge, minor tick dots as speed reference, world layer only moves in translateX.
// Changed: cards 480x320 (crops) and a 1056x660 final card instead of 360x240 so the UI stays readable; axis at y=900 so the big
// card stands above it; 10 beats so the end still lasts >= 30f. No tick text (copy rule).
import React from 'react';
import { Easing, interpolate, spring, useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { Crop, LIME, Pill, Stage, stepOf } from './common';

const AXIS_Y = 900, GAP = 1400;
const TICKS = [960, 960 + GAP, 960 + GAP * 2, 960 + GAP * 3];
const WORLD_W = 960 + GAP * 3 + 960;
const TRAVEL_START = 12, TRAVEL_END = 104, ZOOM_END = 114;
const CW = 480, CH = 320, FW = 1056, FH = 660;

const camXAt = (f: number) => {
  const t = interpolate(f, [TRAVEL_START, TRAVEL_END], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return interpolate(t, [0, 0.15, 0.88, 1], [0, 0.055, 0.9, 1], { easing: Easing.inOut(Easing.quad) }) * (TICKS[3] - 960);
};
const popFrameOf = (tx: number) => { for (let f = TRAVEL_START; f <= TRAVEL_END; f++) if (camXAt(f) >= tx - 960) return f; return TRAVEL_END; };
const POPS = TICKS.map((x) => popFrameOf(x) - 6);

export const timelineSfx = (): StudioSfx[] => [
  { at: 8, src: 'swoosh-quick', vol: 0.3 },
  ...POPS.slice(0, 3).map((p) => ({ at: Math.max(0, p + 4), src: 'hit-weak', vol: 0.22 })),
  { at: TRAVEL_END - 2, src: 'impact-cine-big', vol: 0.4, dur: 40 },
];

export const TimelineTravel: React.FC<{ i: number; crops: [number, number, number][] }> = ({ i, crops }) => {
  const f = useCurrentFrame();
  const { file } = stepOf(i);
  const camX = camXAt(f);
  const zoom = interpolate(f, [TRAVEL_END, ZOOM_END], [1, 1.28], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <Stage>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${zoom})`, transformOrigin: '960px 540px' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: WORLD_W, height: 1080, transform: `translateX(${-camX}px)` }}>
          <div style={{ position: 'absolute', left: 200, top: AXIS_Y - 3, width: WORLD_W - 400, height: 6, background: 'rgba(255,255,255,0.16)', borderRadius: 3 }} />
          {Array.from({ length: 19 }).map((_, k) => (
            <div key={k} style={{ position: 'absolute', left: 960 + k * (GAP / 5) - 2, top: AXIS_Y - 12, width: 4, height: 24, background: 'rgba(255,255,255,0.28)', borderRadius: 2 }} />
          ))}
          {TICKS.map((tx, k) => {
            const pop = POPS[k];
            const s = spring({ frame: f - pop, fps: 30, config: { damping: 11, stiffness: 160, mass: 0.9 }, durationInFrames: 26 });
            const last = k === 3;
            const w = last ? FW : CW, h = last ? FH : CH;
            return (
              <div key={k} style={{ position: 'absolute', left: tx, top: 0 }}>
                <div style={{ position: 'absolute', left: -3, top: AXIS_Y - 28, width: 6, height: 56, background: LIME, borderRadius: 3 }} />
                {f >= pop && (
                  <div style={{ position: 'absolute', left: -w / 2, top: AXIS_Y - 36 - h, width: w, height: h, transform: `scaleY(${s}) scaleX(${0.6 + 0.4 * s})`, transformOrigin: '50% 100%', opacity: Math.min(1, s * 2) }}>
                    {last ? (
                      <Crop file={file} x={0} y={0} w={1440} h={900} scale={FW / 1440} style={{ borderRadius: 18, boxShadow: `0 0 0 3px ${LIME}, 0 0 44px ${LIME}66` }} />
                    ) : (
                      <Crop file={file} x={crops[k][0]} y={crops[k][1]} w={crops[k][2]} scale={CW / crops[k][2]} style={{ borderRadius: 16, boxShadow: `0 0 0 2px ${LIME}aa, 0 0 26px ${LIME}33` }} />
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
