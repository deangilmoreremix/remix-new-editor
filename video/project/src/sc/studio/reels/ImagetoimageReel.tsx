// Image to Image reel. Recipes: brace-expand (open), draw-svg-trace (fresh protagonist: steps 1-4 close-ups), runway-ground-skim (step 1, variant: content column only,
// lateral camera slide), card-flip-reveal (result), grain-dissolve (close). Steps in order: 1 Open the studio, 2 Start editing, 3 Example transformations,
// 4 Powerful image editing cards, then Result, then close.
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { studioById } from '../data';
import { Open } from './imagetoimage/Open';
import { Skim } from './imagetoimage/Skim';
import { Trace } from './imagetoimage/Trace';
import { Flip } from './imagetoimage/Flip';
import { Close } from './imagetoimage/Close';

const RESULTS = studioById('imagetoimage').results;
const sfxTrace = [{ at: 12, src: 'sweep-short', vol: 0.35 }, { at: 56, src: 'hit-weak', vol: 0.45 }];

export const IMAGETOIMAGE_ITEMS: StudioItem[] = [
  { id: 'open', beats: 8, render: () => <Open />, sfx: [{ at: 14, src: 'transition-soft', vol: 0.5 }, { at: 24, src: 'hit-weak', vol: 0.4 }] },
  { id: 's1', beats: 12, render: () => <Skim n={1} />, sfx: [{ at: 6, src: 'air-woosh-quick', vol: 0.5 }, { at: 40, src: 'hit-weak', vol: 0.4 }, { at: 70, src: 'sparkle', vol: 0.3 }] },
  { id: 's2a', beats: 9, render: () => <Trace n={2} R={{ x: 325, y: 385, w: 1450, h: 840 }} D={{ x: 199, y: 125, w: 1522, h: 882 }} T={{ x: 337, y: 965, w: 1421, h: 251 }} rx={40} under={{ x1: 926, x2: 1168, y: 1048 }} />, sfx: [...sfxTrace, { at: 76, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 's2b', beats: 8, render: () => <Trace n={2} R={{ x: 560, y: 965, w: 975, h: 250 }} D={{ x: 277, y: 365, w: 1365, h: 350 }} T={{ x: 883, y: 1113, w: 146, h: 62 }} rx={24} />, sfx: sfxTrace },
  { id: 's3a', beats: 9, render: () => <Trace n={3} R={{ x: 325, y: 385, w: 1450, h: 560 }} D={{ x: 90, y: 230, w: 1740, h: 672 }} T={{ x: 337, y: 393, w: 1421, h: 542 }} rx={40} under={{ x1: 382, x2: 741, y: 480 }} />, sfx: [...sfxTrace, { at: 76, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 's3b', beats: 8, render: () => <Trace n={3} R={{ x: 370, y: 530, w: 1355, h: 370 }} D={{ x: 113, y: 310, w: 1694, h: 462 }} T={{ x: 382, y: 545, w: 428, h: 160 }} rx={36} />, sfx: sfxTrace },
  { id: 's4a', beats: 9, render: () => <Trace n={4} R={{ x: 325, y: 440, w: 1450, h: 450 }} D={{ x: 90, y: 270, w: 1740, h: 540 }} T={{ x: 337, y: 458, w: 1421, h: 419 }} rx={40} under={{ x1: 382, x2: 704, y: 543 }} />, sfx: [...sfxTrace, { at: 76, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 's4b', beats: 8, render: () => <Trace n={4} R={{ x: 1042, y: 595, w: 690, h: 250 }} D={{ x: 480, y: 365, w: 960, h: 348 }} T={{ x: 1059, y: 610, w: 316, h: 213 }} rx={36} />, sfx: sfxTrace },
  { id: 'result', beats: 16, render: () => <Flip clips={RESULTS} />, sfx: [{ at: 36, src: 'click-camera', vol: 0.5 }, { at: 46, src: 'click-camera', vol: 0.5 }] },
  { id: 'close', beats: 8, render: () => <Close />, sfx: [{ at: 20, src: 'riser-cine', vol: 0.4 }, { at: 56, src: 'impact-cine-big', vol: 0.55 }] },
];
export const IMAGETOIMAGE_BEATS = IMAGETOIMAGE_ITEMS.reduce((a, i) => a + i.beats, 0);
