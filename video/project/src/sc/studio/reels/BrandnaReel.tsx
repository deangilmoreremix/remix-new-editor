// Brand DNA Editor reel. Recipes: spotlight-hero-card (open = step 1) / graze-face-tour (fresh; steps 2, 4, 5, 7, 8) + ai-stream-response (steps 3, 6, oblique variant) /
// cloner-depth-echo (result, final Save screenshot) / slam-entrance-moves form B score-slam (close). 8 steps in order, then Result, then close.
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './brandna/Open';
import { Graze, G2, G4, G5, G7, G8 } from './brandna/Graze';
import { Stream, S3, S6 } from './brandna/Stream';
import { Result } from './brandna/Result';
import { Close } from './brandna/Close';
import { stepFile } from './brandna/common';

const gz = (n: number, segs: typeof G2): StudioItem => ({
  id: `bn-s${n}`, beats: 10, render: () => <Graze n={n} file={stepFile(n)} segs={segs} />,
  sfx: [{ at: 14, src: 'air-woosh-quick', vol: 0.4 }, { at: 62, src: 'sweep-short', vol: 0.3 }, { at: 100, src: 'hit-weak', vol: 0.3 }],
});
const st = (n: number, p: typeof S3): StudioItem => ({
  id: `bn-s${n}`, beats: 10, render: () => <Stream n={n} {...p} />,
  sfx: [{ at: 18, src: 'transition-soft', vol: 0.3 }, { at: 42, src: 'swoosh-quick', vol: 0.2 }, { at: 75, src: 'swoosh-quick', vol: 0.16 }, { at: 116, src: 'click-camera', vol: 0.3 }],
});

export const BRANDNA_ITEMS: StudioItem[] = [
  { id: 'bn-open', beats: 10, render: () => <Open />, sfx: [{ at: 4, src: 'sparkle-touch', vol: 0.35 }, { at: 48, src: 'swoosh-quick', vol: 0.5 }, { at: 60, src: 'sparkle', vol: 0.35 }, { at: 130, src: 'transition-snap', vol: 0.45 }] },
  gz(2, G2),
  st(3, S3),
  gz(4, G4),
  gz(5, G5),
  st(6, S6),
  gz(7, G7),
  gz(8, G8),
  { id: 'bn-result', beats: 12, render: () => <Result />, sfx: [{ at: 40, src: 'click-camera', vol: 0.3 }, { at: 100, src: 'swoosh-quick', vol: 0.45 }, { at: 117, src: 'impact-cine-big', vol: 0.4 }] },
  { id: 'bn-close', beats: 8, render: () => <Close />, sfx: [{ at: 12, src: 'air-woosh-quick', vol: 0.5 }, { at: 14, src: 'impact-cine-big', vol: 0.6 }, { at: 40, src: 'sparkle', vol: 0.35 }] },
];
export const BRANDNA_BEATS = BRANDNA_ITEMS.reduce((a, i) => a + i.beats, 0);
