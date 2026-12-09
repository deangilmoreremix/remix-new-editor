// Video to Video reel. Recipes: lead-word-zoom-assemble (open), morph-from-primitive (fresh) + avatar-bracket-carousel (new form) across the 3 step images,
// cloner-depth-echo (result, one clip per chapter), slam-entrance-moves form C (close). The studio has only 3 screenshots, so each step gets 2-3 chapters on DIFFERENT regions of the same image.
import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { Open } from './videotovideo/Open';
import { Morph } from './videotovideo/Morph';
import { Carousel } from './videotovideo/Carousel';
import { Result } from './videotovideo/Result';
import { Close } from './videotovideo/Close';

const mSfx = [{ at: 14, src: 'swoosh-quick', vol: 0.35 }, { at: 32, src: 'sweep-short', vol: 0.35 }, { at: 56, src: 'sparkle-touch', vol: 0.35 }];
const cSfx = [{ at: 37, src: 'sparkle-touch', vol: 0.3 }, { at: 72, src: 'sparkle-touch', vol: 0.3 }, { at: 106, src: 'sparkle-touch', vol: 0.3 }];
const rSfx = [{ at: 18, src: 'click-camera', vol: 0.35 }, { at: 56, src: 'sweep-fast', vol: 0.4 }, { at: 66, src: 'hit-weak', vol: 0.5 }];
const R = (x: number, y: number, w = 600, hh = 337.5) => ({ x, y, w, h: hh });

export const VIDEOTOVIDEO_ITEMS: StudioItem[] = [
  { id: 'open', beats: 8, render: () => <Open />, sfx: [{ at: 6, src: 'air-woosh-quick', vol: 0.4 }, { at: 36, src: 'sparkle', vol: 0.3 }] },
  { id: 's1-morph', beats: 9, render: () => <Morph n={1} rect={{ x: 100, y: 70, w: 1300, h: 345 }} k={1.3} />, sfx: mSfx },
  { id: 's1-car', beats: 11, render: () => <Carousel n={1} rects={[R(86, 76), R(760, 60), R(0, 40), R(860, 40, 540, 304)]} k={1.27} axis="x" step={900} />, sfx: cSfx },
  { id: 's2-morph', beats: 9, render: () => <Morph n={2} rect={{ x: 80, y: 66, w: 1348, h: 200 }} k={1.36} cy={520} />, sfx: mSfx },
  { id: 's2-car', beats: 11, render: () => <Carousel n={2} rects={[R(86, 70), R(840, 70), R(500, 60), R(0, 40)]} k={1.27} axis="x" step={900} />, sfx: cSfx },
  { id: 's3-morph', beats: 9, render: () => <Morph n={3} rect={{ x: 88, y: 292, w: 1330, h: 400 }} k={1.25} cy={570} />, sfx: mSfx },
  { id: 's3-car', beats: 11, render: () => <Carousel n={3} rects={[R(92, 80), R(820, 80), R(92, 290), R(830, 300)]} k={1.27} axis="x" step={900} />, sfx: cSfx },
  { id: 's3-car-y', beats: 11, render: () => <Carousel n={3} rects={[R(92, 80, 1323, 295), R(92, 298, 1323, 295), R(92, 420, 1323, 295), R(92, 505, 1323, 295)]} k={0.86} axis="y" step={330} pad={26} />, sfx: cSfx },
  { id: 'result-a', beats: 9, render: () => <Result clip={0} dir={1} />, sfx: rSfx },
  { id: 'result-b', beats: 9, render: () => <Result clip={1} dir={-1} />, sfx: rSfx },
  { id: 'close', beats: 8, render: () => <Close />, sfx: [{ at: 20, src: 'impact-cine-big', vol: 0.5 }, { at: 24, src: 'hit-weak', vol: 0.3 }, { at: 56, src: 'sparkle', vol: 0.3 }] },
];
export const VIDEOTOVIDEO_BEATS = VIDEOTOVIDEO_ITEMS.reduce((a, i) => a + i.beats, 0);
