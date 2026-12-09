// Text to Video reel. Recipes: gradient-word-sweep (open) / list-stack-press (fresh protagonist: steps 1, 2, 3, 4) + before-after-slider-scrub (steps 2, 3, 4, different form: cropped region, tilt, other axes)
// / chip-lift-to-user-pill (result) / outro-group-photo-launch (close). 4 steps, so steps 2-4 get two chapters each (different real crops of the same screenshot, same step label).
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { R, stepFile } from './texttovideo/common';
import { Open } from './texttovideo/Open';
import { Stack, Piece, CamKey } from './texttovideo/Stack';
import { Slider } from './texttovideo/Slider';
import { Result } from './texttovideo/Result';
import { Close } from './texttovideo/Close';

const [S1, S2, S3, S4] = [1, 2, 3, 4].map(stepFile);

const cam = (cy0: number, cy1: number, cx = 760): CamKey[] => [
  { frame: 0, cx, cy: cy0, zoom: 1.2 }, { frame: 12, cx, cy: cy0 + 30, zoom: 1.12 }, { frame: 18, cx, cy: (cy0 + cy1) / 2, zoom: 1.05 },
  { frame: 56, cx, cy: cy1 - 20, zoom: 0.97 }, { frame: 82, cx, cy: cy1, zoom: 0.95 },
];

const P1: Piece[] = [
  { file: S1, r: R.hero, k: 1.3, x: 95, y: 110 },
  { file: S1, r: R.reimaginedHead, k: 1.3, x: 95, y: 358 },
  { file: S1, r: R.f1, k: 1.5, x: 218, y: 520 },
  { file: S1, r: R.f3, k: 1.5, x: 586, y: 520 },
  { file: S1, r: R.f4, k: 1.5, x: 954, y: 520 },
];
const P2: Piece[] = [
  { file: S2, r: R.p1, k: 1.5, x: 225, y: 340 }, { file: S2, r: R.p2, k: 1.5, x: 725, y: 340 }, { file: S2, r: R.p3, k: 1.5, x: 1225, y: 340 },
  { file: S2, r: R.p4, k: 1.5, x: 225, y: 543 }, { file: S2, r: R.p5, k: 1.5, x: 725, y: 543 },
];
const P3: Piece[] = [
  { file: S3, r: R.promptsHead, k: 1.3, x: 95, y: 130 },
  { file: S3, r: [371, 631, 1352, 160], k: 1.3, x: 128, y: 275 },
  { file: S3, r: [371, 815, 893, 160], k: 1.3, x: 128, y: 445 },
  { file: S3, r: R.cta, k: 1.3, x: 95, y: 620 },
];
const P4: Piece[] = [
  { file: S4, r: R.reimaginedHead, k: 1.3, x: 95, y: 120 },
  { file: S4, r: R.f1, k: 1.7, x: 150, y: 320 },
  { file: S4, r: R.f3, k: 1.7, x: 560, y: 400 },
  { file: S4, r: R.f4, k: 1.7, x: 970, y: 480 },
];
const cam4 = (cy0: number, cy1: number, cx: number): CamKey[] => cam(cy0, cy1, cx).slice(0, 5);

const stackSfx = (n: number) => [{ at: 4, src: 'transition-soft', vol: 0.4 }, { at: 6 + 12 * (n - 1) + 22, src: 'click-camera', vol: 0.35 }, { at: 6 + 12 * (n - 1) + 6, src: 'swoosh-quick', vol: 0.3 }];
const slideSfx = [{ at: 14, src: 'air-woosh-quick', vol: 0.5 }, { at: 36, src: 'hit-weak', vol: 0.35 }];

export const TEXTTOVIDEO_ITEMS: StudioItem[] = [
  { id: 'tv-open', beats: 8, render: (D) => <Open D={D} />, sfx: [{ at: 0, src: 'sparkle-touch', vol: 0.4 }, { at: 8, src: 'riser-cine', vol: 0.3, dur: 26 }, { at: 34, src: 'impact-cine-big', vol: 0.45 }, { at: 44, src: 'sparkle', vol: 0.3 }] },
  { id: 'tv-s1', beats: 10, render: (D) => <Stack n={1} pieces={P1} cam={cam(300, 500)} D={D} />, sfx: stackSfx(5) },
  { id: 'tv-s2a', beats: 9, render: (D) => <Stack n={2} pieces={P2} cam={cam(420, 570, 960)} D={D} />, sfx: stackSfx(5) },
  { id: 'tv-s2b', beats: 10, render: () => <Slider n={2} before={S3} after={S2} region={R.promptsCard} k={1.5} axis="x" fromEnd end={58} ry={-6} cy={575} />, sfx: slideSfx },
  { id: 'tv-s3a', beats: 10, render: () => <Slider n={3} before={S2} after={S3} region={R.promptsAndCta} k={1.5} axis="y" fromEnd end={55} rx={5} cy={585} />, sfx: slideSfx },
  { id: 'tv-s3b', beats: 7, render: (D) => <Stack n={3} pieces={P3} cam={cam(330, 440)} D={D} />, sfx: stackSfx(4) },
  { id: 'tv-s4a', beats: 7, render: (D) => <Stack n={4} pieces={P4} cam={cam4(330, 470, 760)} D={D} />, sfx: stackSfx(4) },
  { id: 'tv-s4b', beats: 10, render: () => <Slider n={4} before={S1} after={S4} region={R.reimaginedCard} k={1.5} axis="x" end={55} ry={5} cy={570} />, sfx: slideSfx },
  { id: 'tv-result', beats: 16, render: (D) => <Result D={D} />, sfx: [{ at: 6, src: 'click-camera', vol: 0.4 }, { at: 150, src: 'swoosh-quick', vol: 0.45 }, { at: 186, src: 'sparkle', vol: 0.35 }] },
  { id: 'tv-close', beats: 8, render: (D) => <Close D={D} />, sfx: [{ at: 4, src: 'riser-cine', vol: 0.3, dur: 40 }, { at: 42, src: 'impact-cine-big', vol: 0.5 }, { at: 62, src: 'sparkle', vol: 0.3 }] },
];
export const TEXTTOVIDEO_BEATS = TEXTTOVIDEO_ITEMS.reduce((a, i) => a + i.beats, 0);
