// rhythm-interrupt-moves B "jump-cut-punch-in" (demos/rhythm/rhythm-interrupt-moves/JumpCutPunchIn.tsx) on a real step screenshot.
// Kept (tuned): same transform-origin pinned on the target for all three stops, zero-tween hard cuts at f35 and f70, 2 f brightness .92 tick pulse on each jump, stop ratios >= 1.46x (card: < 1.5x reads as a shake,
// so 0.8 -> 1.28 -> 1.9 = 1.6x / 1.48x), final stop still >= 45 f (here 63+ f), tick SFX on each jump (pinned from the reel file).
// Changed: FakeDashboard -> the real screenshot (1440x900 texture at 2880x1800 stays sharp up to 1.9x); the dashed target marker is dropped (the screenshot already carries the lime highlight);
// the step pill stays fixed (not scaled). Image layout is shifted per chapter so the target sits at T on the stage.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { PAGE, Pill, Shot } from './common';

export type JumpConf = { file: string; step: number; o: [number, number]; t: [number, number]; s?: [number, number, number] };

export const JumpReel: React.FC<{ conf: JumpConf; f: number }> = ({ conf, f }) => {
  const [s0, s1, s2] = conf.s ?? [0.8, 1.28, 1.9];
  const s = f < 35 ? s0 : f < 70 ? s1 : s2;
  const b = (f >= 35 && f <= 36) || (f >= 70 && f <= 71) ? 0.92 : 1;
  return (
    <AbsoluteFill style={{ background: PAGE, overflow: 'hidden', filter: `brightness(${b})` }}>
      <div style={{ position: 'absolute', left: conf.t[0] - conf.o[0], top: conf.t[1] - conf.o[1], width: 1440, height: 900, transformOrigin: `${conf.o[0]}px ${conf.o[1]}px`, transform: `scale(${s})` }}>
        <Shot file={conf.file} />
      </div>
      <Pill step={conf.step} f={f} a={0} b={8} />
    </AbsoluteFill>
  );
};
