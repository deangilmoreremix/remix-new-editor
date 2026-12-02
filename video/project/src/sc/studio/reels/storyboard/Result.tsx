// RESULT: montage-rhythm-moves (rhythm), two式 back to back on the final screenshot + the two 5 s result clips.
//  Part 1 = B wright-triple-cut: whole page hold, three 10f hard-cut close-ups of the real UI (static 4 / action 3 / static 3),
//           f55 whip back to the page (6f, poly(5) out, two echo copies while fast) and result clip 1 pops in lit (glow ramp f57-84).
//  Part 2 = A drop-blackout-slam: hard cut to pure black (nothing on screen), then clip 2 slams in (scale 1.35 -> 1 in 5f out cubic,
//           10px shake exp(-t/2.5) zeroed at t>=14, lime ring 80 -> 900px over 16f), then >= 50f still.
// Kept: all frame numbers of both demos (hold 25, 10f close-ups, whip at 55, echoes .35/.18 at +110/+220, glow ramp 57-84, pop 1.07;
//       slam 5f/1.35, shake 10px tau 2.5 12f, ring 16f, true stillness), black is completely empty.
// Changed: black lasts 15f (one beat) instead of 12f so the slam lands on a beat; close-up "actions" are a 3f punch-in + lime flash on the
//          real crop (no fake cursor / no redrawn switch); lime ring/border instead of white.
import React from 'react';
import { AbsoluteFill, Easing, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { rand } from '../../../Motion';
import { ResultClip, type StudioSfx } from '../../StudioFilm';
import { BASE, Crop, Page, LIME, ResultPill, Stage, neon, stepOf } from './common';

const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const FILE = () => stepOf(6).file; // the final step screenshot
// NOTE: data.ts lists two result clips for this studio but the files are byte-identical; clip 2 therefore starts 2 s into the file so the two beats show different moments.
const CLIP1 = 'storyboard-anim-clip', CLIP2 = 'astronaut-clip';

export const resultSfxB = (): StudioSfx[] => [
  { at: 25, src: 'click-camera', vol: 0.35 }, { at: 35, src: 'click-camera', vol: 0.35 }, { at: 45, src: 'click-camera', vol: 0.35 },
  { at: 55, src: 'swoosh-quick', vol: 0.3 }, { at: 58, src: 'sparkle', vol: 0.22, dur: 50 },
];
export const resultSfxA = (): StudioSfx[] => [{ at: 15, src: 'impact-cine-big', vol: 0.5, dur: 60 }];

const CLOSE = [ // [x, y] window origin on the 1440x900 screenshot, shown at 1.8x in a 1400x800 card
  [60, 255], [662, 270], [96, 456],
];
const CloseStage: React.FC<{ k: number; t: number }> = ({ k, t }) => {
  const p = interpolate(t, [4, 7], [0, 1], { easing: Easing.out(Easing.cubic), ...cl });
  const [x, y] = CLOSE[k];
  return (
    <Stage>
      <div style={{ position: 'absolute', left: 260, top: 140, width: 1400, height: 800, borderRadius: 28, overflow: 'hidden', boxShadow: neon(0.45, 44) }}>
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.06 * p})`, transformOrigin: '50% 50%' }}>
          <Crop file={FILE()} x={x} y={y} w={1400 / 1.8} h={800 / 1.8} scale={1.8} />
        </div>
        <div style={{ position: 'absolute', inset: 0, background: LIME, opacity: p > 0 ? 0.14 * (1 - p) : 0 }} />
      </div>
    </Stage>
  );
};

export const ResultB: React.FC = () => {
  const f = useCurrentFrame();
  const file = FILE();
  if (f < 25) return <Stage bg={BASE}><Page file={file} /><ResultPill /></Stage>;
  if (f < 35) return <CloseStage k={0} t={f - 25} />;
  if (f < 45) return <CloseStage k={1} t={f - 35} />;
  if (f < 55) return <CloseStage k={2} t={f - 45} />;
  const t = f - 55;
  const whipX = t >= 6 ? 0 : interpolate(t, [0, 6], [900, 0], { easing: Easing.out(Easing.poly(5)), ...cl });
  const speeding = t < 4;
  const glow = interpolate(f, [57, 84], [0, 1], cl);
  const pop = f >= 64 ? 1 : interpolate(f, [57, 60, 64], [1, 1.07, 1], { easing: Easing.out(Easing.cubic), ...cl });
  const page = (x: number, o: number, key: string) => (
    <div key={key} style={{ position: 'absolute', inset: 0, transform: `translateX(${x}px)`, opacity: o }}><Page file={file} /></div>
  );
  return (
    <Stage bg={BASE}>
      {speeding && page(whipX + 220, 0.18, 'e2')}
      {speeding && page(whipX + 110, 0.35, 'e1')}
      {page(whipX, 1, 'm')}
      <div style={{ position: 'absolute', inset: 0, background: `rgba(3,3,3,${0.62 * glow})` }} />
      <div style={{ position: 'absolute', left: 448, top: 272, width: 1024, height: 576, transform: `translateX(${whipX}px) scale(${pop})`, borderRadius: 24, overflow: 'hidden', opacity: glow, boxShadow: `0 0 0 4px ${LIME}, 0 0 ${80 * glow}px ${LIME}88` }}>
        <Sequence from={55}><ResultClip name={CLIP1} style={{ width: 1024, height: 576 }} /></Sequence>
      </div>
      <ResultPill from={55} />
    </Stage>
  );
};

export const ResultA: React.FC = () => {
  const f = useCurrentFrame();
  const SLAM = 15;
  if (f < SLAM) return <AbsoluteFill style={{ background: '#000' }} />;
  const t = f - SLAM;
  const sc = interpolate(t, [0, 5], [1.35, 1], { easing: Easing.out(Easing.cubic), ...cl });
  const amp = t >= 14 ? 0 : 10 * Math.exp(-t / 2.5);
  const sx = amp === 0 ? 0 : (rand(f * 3.7 + 1) - 0.5) * 2 * amp, sy = amp === 0 ? 0 : (rand(f * 7.1 + 2) - 0.5) * 2 * amp;
  const ringR = interpolate(t, [0, 16], [80, 900], { easing: Easing.out(Easing.cubic), ...cl });
  const ringO = interpolate(t, [0, 3, 16], [0.85, 0.55, 0], cl);
  return (
    <Stage bg={BASE}>
      <div style={{ position: 'absolute', inset: 0, transform: sx === 0 && sy === 0 ? undefined : `translate(${sx}px, ${sy}px)` }}>
        <Page file={FILE()} />
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(3,3,3,0.62)' }} />
        {t < 16 && <div style={{ position: 'absolute', left: 960 - ringR, top: 540 - ringR, width: ringR * 2, height: ringR * 2, borderRadius: '50%', border: `10px solid ${LIME}`, opacity: ringO }} />}
        <div style={{ position: 'absolute', left: 320, top: 180, width: 1280, height: 720, transform: `scale(${sc})`, transformOrigin: '50% 50%', borderRadius: 28, overflow: 'hidden', boxShadow: `0 0 0 4px ${LIME}, 0 0 90px ${LIME}88` }}>
          <Sequence from={SLAM - 60}><ResultClip name={CLIP2} style={{ width: 1280, height: 720 }} /></Sequence>
        </div>
      </div>
      <ResultPill from={SLAM + 6} />
    </Stage>
  );
};
