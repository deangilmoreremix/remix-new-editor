// cloner-depth-echo (ui-entrance, reused in a NEW layout), ported from demos/ui-entrance/cloner-depth-echo/ClonerDepthEcho.tsx.
// Kept (all tuned): N = 7 clones, GAP_Z 120, OBLIQUE offset dx = 64*idx / dy = -34*idx (pure translateZ is hidden behind the body), whole queue rotateY 16 deg, opacity 1 - (idx/N)*.8 linear, spread = spring(damping 14, stiffness 160, mass .8, 16 f)
// staggered 1.6 f per clone from SPREAD_START 18, HOLD_END 55, ONE synchronised ease-in-cubic merge of 10 f (spread staggered / merge synchronised on purpose), body pop 1.08 via sin(spring*PI) (damping 11, stiffness 200, mass .7, 18 f),
// back-to-front render, unmount at opacity <= .005, true stillness afterwards.
// Changed (layout): the first reel using this card ran two side-by-side stacks. Here ONE big 880x495 stack per chapter, one clip per chapter (clip A queue leans right, clip B is mirrored: dx -64, rotateY -16),
// 7 clones as in the demo, perspective origin on the hero; each chapter plays its whole 5 s clip (133 f chapter); backdrop = the dimmed last step screenshot.
import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ResultClip } from '../../StudioFilm';
import { Backdrop, LIME_EDGE, RESULTS, clamp, stepFile } from './common';

const FPS = 30, N = 7, GAP_Z = 120, SPREAD_START = 18, HOLD_END = 18 + 12 + 25, MERGE_DUR = 10;
const CW = 880, CH = 495;

export const Result: React.FC<{ clip: number; dir: 1 | -1 }> = ({ clip, dir }) => {
  const f = useCurrentFrame();
  const name = RESULTS[clip];
  const merge = interpolate(f, [HOLD_END, HOLD_END + MERGE_DUR], [0, 1], { easing: (t) => t * t * t, ...clamp });
  const popS = spring({ frame: f - (HOLD_END + MERGE_DUR), fps: FPS, config: { damping: 11, stiffness: 200, mass: 0.7 }, durationInFrames: 18 });
  const hero = f >= HOLD_END + MERGE_DUR ? 1 + 0.08 * Math.sin(popS * Math.PI) : 1;
  const enter = interpolate(f, [0, 10], [0, 1], clamp);
  const left = 960 - CW / 2 - dir * 170;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <Backdrop file={stepFile(3)} b={0.2} />
      <div style={{ position: 'absolute', inset: 0, perspective: 1600, perspectiveOrigin: `${50 + dir * 4}% 46%`, opacity: enter }}>
        <div style={{ position: 'absolute', left, top: 540 - CH / 2 + 50, width: CW, height: CH, transformStyle: 'preserve-3d', transform: `rotateY(${dir * 16}deg)` }}>
          {Array.from({ length: N }, (_, k) => N - k).map((idx) => {
            const spread = spring({ frame: f - SPREAD_START - (idx - 1) * 1.6, fps: FPS, config: { damping: 14, stiffness: 160, mass: 0.8 }, durationInFrames: 16 });
            const p = spread * (1 - merge);
            const op = (1 - (idx / N) * 0.8) * spread * (1 - merge);
            if (op <= 0.005) return null;
            return (
              <div key={idx} style={{ position: 'absolute', width: CW, height: CH, borderRadius: 24, overflow: 'hidden', border: `2px solid ${BRAND.lime}66`, opacity: op, transform: `translate3d(${(dir * 64 * idx * p).toFixed(2)}px, ${(-34 * idx * p).toFixed(2)}px, ${(-GAP_Z * idx * p).toFixed(2)}px)` }}>
                <ResultClip name={name} style={{ width: CW, height: CH }} />
              </div>
            );
          })}
          <div style={{ position: 'absolute', width: CW, height: CH, borderRadius: 24, overflow: 'hidden', boxShadow: LIME_EDGE, transform: `translateZ(0px) scale(${hero.toFixed(4)})` }}>
            <ResultClip name={name} style={{ width: CW, height: CH }} />
          </div>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 26, display: 'flex', justifyContent: 'center', zIndex: 100 }}>
        <div style={{ display: 'inline-flex', padding: '12px 34px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff', opacity: interpolate(f, [4, 14], [0, 1], clamp) }}>Result</div>
      </div>
    </AbsoluteFill>
  );
};
