// Effects reel: 96 beats (~47 s). Chapters in step order; every cut lands on a whole beat.
//  open     glitch-cycle                             (wordmark + step 1 lead-in)
//  ch 1     print-texture-transitions (ink bleed)    step 1 Open the studio   (wordmark -> overview)
//  ch 2     riso-print-hits A (misregistration hit)  step 2 Image effects
//  ch 3     line-boil                                step 3 Video effects
//  ch 4     riso-print-hits B (beat pump)            step 4 Motion controls
//  ch 5     print-texture-transitions (ink bleed)    step 5 Motion graphics   (motion controls -> motion graphics)
//  ch 6     line-boil (+ slow push to Compare)       step 6 Compare
//  result   tear-streak-transitions                  step 7 Result actions + both result clips
//  close    cel-flash-stomp
import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { StepPill } from '../StudioFilm';
import { interpolate, useCurrentFrame } from 'remotion';
import { beatF } from '../../beat';
import { OpenReel, GlitchStage } from './effects/Open';
import { InkBleed } from './effects/Ink';
import { RisoHit, RisoPump } from './effects/Riso';
import { BoilChapter } from './effects/Boil';
import { ResultReel } from './effects/Result';
import { CloseReel } from './effects/Close';
import { Shot, ShotSlot, Stage, STU, TITLE_POS } from './effects/common';

const B = { open: 13, c1: 9, c2: 10, c3: 10, c4: 10, c5: 10, c6: 10, result: 16, close: 8 };
export const EFFECTS_BEATS = Object.values(B).reduce((a, b) => a + b, 0);

const fade = (f: number, a: number, b: number) => interpolate(f, [a, b], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

const Page: React.FC<{ step: number }> = ({ step }) => (
  <Stage><ShotSlot><Shot file={STU.steps[step - 1].file} /></ShotSlot></Stage>
);

const Ch1: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <>
      <InkBleed old={<GlitchStage t={1} />} nu={<Page step={1} />} cx={800} cy={420} start={15} end={89} />
      <div style={{ ...TITLE_POS, opacity: fade(f, 70, 88) }}><StepPill n={1} label={STU.steps[0].label} /></div>
    </>
  );
};

const Ch5: React.FC = () => {
  const f = useCurrentFrame();
  const old = fade(f, 36, 46), nu = fade(f, 52, 66);
  return (
    <>
      <InkBleed old={<div style={{ position: 'absolute', inset: 0, filter: 'brightness(0.4)' }}><Page step={4} /></div>} nu={<Page step={5} />} cx={1028} cy={201} start={15} end={89} />
      <div style={{ ...TITLE_POS, opacity: 1 - old }}><StepPill n={4} label={STU.steps[3].label} /></div>
      <div style={{ ...TITLE_POS, opacity: nu }}><StepPill n={5} label={STU.steps[4].label} /></div>
    </>
  );
};

export const EFFECTS_ITEMS: StudioItem[] = [
  { id: 'fx-open', beats: B.open, render: () => <OpenReel />, sfx: [{ at: 0, src: 'sweep-short', vol: 0.3 }, { at: 42, src: 'transition-snap', vol: 0.25 }, { at: 84, src: 'transition-snap', vol: 0.25 }, { at: 126, src: 'transition-snap', vol: 0.25 }, { at: 160, src: 'hit-weak', vol: 0.35 }] },
  { id: 'fx-ch1', beats: B.c1, render: () => <Ch1 />, sfx: [{ at: 14, src: 'swoosh-quick', vol: 0.3 }, { at: 90, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 'fx-ch2', beats: B.c2, render: () => <RisoHit step={2} />, sfx: [{ at: 22, src: 'air-woosh-quick', vol: 0.3 }, { at: 30, src: 'hit-weak', vol: 0.5 }, { at: 74, src: 'click-camera', vol: 0.35 }] },
  { id: 'fx-ch3', beats: B.c3, render: () => <BoilChapter step={3} on={30} off={118} />, sfx: [{ at: 2, src: 'sweep-short', vol: 0.3 }, { at: 118, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 'fx-ch4', beats: B.c4, render: () => <RisoPump step={4} hitBeats={[3, 4, 5, 6]} />, sfx: [{ at: 44, src: 'hit-weak', vol: 0.4 }, { at: 59, src: 'hit-weak', vol: 0.4 }, { at: 74, src: 'hit-weak', vol: 0.4 }, { at: 89, src: 'impact-cine-big', vol: 0.35 }] },
  { id: 'fx-ch5', beats: B.c5, render: () => <Ch5 />, sfx: [{ at: 15, src: 'transition-soft', vol: 0.4 }, { at: 90, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 'fx-ch6', beats: B.c6, render: () => <BoilChapter step={6} on={30} off={118} push={{ cx: 1169, cy: 780, to: 1.1 }} />, sfx: [{ at: 2, src: 'sweep-short', vol: 0.3 }, { at: 118, src: 'click-camera', vol: 0.4 }] },
  { id: 'fx-result', beats: B.result, render: () => <ResultReel />, sfx: [{ at: 0, src: 'transition-soft', vol: 0.35 }, { at: 106, src: 'transition-snap', vol: 0.5 }, { at: 124, src: 'sparkle', vol: 0.35 }] },
  { id: 'fx-close', beats: B.close, render: () => <CloseReel />, sfx: [{ at: 0, src: 'hit-weak', vol: 0.45 }, { at: 30, src: 'hit-weak', vol: 0.45 }, { at: 59, src: 'impact-cine-big', vol: 0.4 }] },
];
export const EFFECTS_FRAMES = beatF(EFFECTS_BEATS);
