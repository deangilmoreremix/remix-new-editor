// cloner-depth-echo (ui-entrance) ported from demos/ui-entrance/cloner-depth-echo. Kept (all tuned): copies stepped back in Z at 120px gaps with the OBLIQUE offset dx=64*idx / dy=-34*idx (the pillar-visibility
// "gate": pure translateZ is hidden behind the body), whole queue rotateY 16deg, opacity 1 -> 0.2 linear down the queue, spread = spring(damping 14, stiffness 160, mass .8, 16f)
// staggered 1.6f per clone, hold 25f, merge = ONE synchronised ease-in-cubic 10f (spread asymmetric to merge on purpose), body pops 1.08x via sin(spring*PI) (damping 11, stiffness 200, mass .7, 18f)
// at the moment of merging, clones rendered back-to-front, unmounted at opacity <= .005, true stillness afterwards. SPREAD_START 18, HOLD_END 55, MERGE_DUR 10 as in the demo.
// Changed: grey card -> the two REAL 5 s result clips (16:9, each a clone stack of its own: left stack rotateY +16deg with dx +, right stack rotateY -16deg with dx -); 6 clones each
// instead of 7 (two stacks must fit the frame; gap/offset/opacity law unchanged: opacity 1-(idx/N)*.8); card 740x416 (demo 520x340); backdrop = the real Upscale screenshot (dimmed, blurred).
// The clips run from f0 for their full 5 s (150f) and the cards leave at f158 (exit 22f) before the chapter ends.
import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ResultClip } from '../../StudioFilm';
import { LIME_EDGE, OX, RESULTS, Shot, clamp, stepFile } from './common';

const FPS = 30, N = 6, GAP_Z = 120, SPREAD_START = 18, HOLD_END = 18 + 12 + 25, MERGE_DUR = 10;
const CW = 740, CH = 416;

const Stack: React.FC<{ clip: string; side: 'L' | 'R'; delay: number }> = ({ clip, side, delay }) => {
  const f = useCurrentFrame() - delay;
  const sgn = side === 'L' ? 1 : -1;
  const merge = interpolate(f, [HOLD_END, HOLD_END + MERGE_DUR], [0, 1], { easing: (t) => t * t * t, ...clamp });
  const popS = spring({ frame: f - (HOLD_END + MERGE_DUR), fps: FPS, config: { damping: 11, stiffness: 200, mass: 0.7 }, durationInFrames: 18 });
  const heroScale = f >= HOLD_END + MERGE_DUR ? 1 + 0.08 * Math.sin(popS * Math.PI) : 1;
  const enter = interpolate(f + delay, [0, 12], [0, 1], clamp);
  const left = side === 'L' ? 104 : 1920 - 104 - CW;
  return (
    <div style={{ position: 'absolute', inset: 0, perspective: 1600, perspectiveOrigin: side === 'L' ? '58% 46%' : '42% 46%', opacity: enter }}>
      <div style={{ position: 'absolute', left, top: 372, width: CW, height: CH, transformOrigin: '50% 50%', transformStyle: 'preserve-3d', transform: `rotateY(${sgn * 16}deg)` }}>
        {Array.from({ length: N }, (_, k) => N - k).map((idx) => {
          const spread = spring({ frame: f - SPREAD_START - (idx - 1) * 1.6, fps: FPS, config: { damping: 14, stiffness: 160, mass: 0.8 }, durationInFrames: 16 });
          const p = spread * (1 - merge);
          const z = -GAP_Z * idx * p;
          const dx = sgn * 26 * idx * p;
          const dy = -16 * idx * p;
          const op = (1 - (idx / N) * 0.8) * spread * (1 - merge);
          if (op <= 0.005) return null;
          return (
            <div key={idx} style={{ position: 'absolute', transform: `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, ${z.toFixed(2)}px)`, opacity: op, width: CW, height: CH, borderRadius: 22, overflow: 'hidden', border: `2px solid ${BRAND.lime}66` }}>
              <ResultClip name={clip} style={{ width: CW, height: CH }} />
            </div>
          );
        })}
        <div style={{ position: 'absolute', width: CW, height: CH, borderRadius: 22, overflow: 'hidden', transform: `translateZ(0px) scale(${heroScale.toFixed(4)})`, boxShadow: LIME_EDGE }}>
          <ResultClip name={clip} style={{ width: CW, height: CH }} />
        </div>
      </div>
    </div>
  );
};

export const Result: React.FC = () => {
  const f = useCurrentFrame();
  const exit = interpolate(f, [158, 180], [0, 1], clamp);
  const pillOp = interpolate(f, [4, 14], [0, 1], clamp) * (1 - exit);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: OX, top: 0, filter: 'brightness(0.22) blur(7px)' }}><Shot file={stepFile(7)} /></div>
      <div style={{ position: 'absolute', inset: 0, opacity: 1 - exit, transform: `translateY(${exit * 36}px)` }}>
        <Stack clip={RESULTS[0]} side="L" delay={0} />
        <Stack clip={RESULTS[1]} side="R" delay={4} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 6, display: 'flex', justifyContent: 'center', opacity: pillOp, zIndex: 100 }}>
        <div style={{ display: 'inline-flex', padding: '10px 28px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 30, color: '#fff' }}>Result</div>
      </div>
    </AbsoluteFill>
  );
};
