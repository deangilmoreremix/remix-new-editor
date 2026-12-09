// Smart Video Academy "full process" reel. Recipes: split-flap-title (open) / transition-hidden-cut (fresh: the seam between every pair of chapters; form A invisible-cut x7, form C light-leak-burn x1) /
// smear-multiples (reused, diagonal real-crop form, one per chapter, steps 1-9) / spotlight-sweep-moves (result: mirrored form A + form C from the opposite corner, on the last step screenshot) /
// logo-shrink-wordmark-lockup (close).
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './academy/Open';
import { Chapter, ChapterSpec } from './academy/Chapter';
import { Result } from './academy/Result';
import { Close } from './academy/Close';
import { SeamSpec } from './academy/Seam';
import { STEPS } from './academy/common';
import { beatF } from '../../beat';

const A = (dir: 1 | -1, file: string): SeamSpec => ({ kind: 'A', dir, file });
const C: SeamSpec = { kind: 'C' };
// seams[i] = the seam between item i and item i+1 (item 0 = open, items 1..9 = the nine step chapters)
const SEAMS: SeamSpec[] = [
  A(1, 'template-editor'), A(-1, 'lesson-page-see-tab'), A(1, 'bookmarks'), C, A(-1, 'progress-tracking'),
  A(1, 'hub-all-tracks'), A(-1, 'track-page'), A(1, 'lesson-page-learn-tab'), A(-1, 'lesson-page-create-tab'),
];
const spec = (n: number, card: ChapterSpec['card'], ks: number, land: [number, number]): ChapterSpec => ({
  n, file: STEPS[n - 1].file, card, ks, land, seamIn: SEAMS[n - 1], seamOut: n < 9 ? SEAMS[n] : null,
});
const CH: ChapterSpec[] = [
  spec(1, { x: 0, y: 56, w: 70, h: 420 }, 1.9, [1180, 560]),
  spec(2, { x: 242, y: 386, w: 332, h: 128 }, 1.9, [1360, 330]),
  spec(3, { x: 242, y: 250, w: 500, h: 495 }, 1.35, [1380, 520]),
  spec(4, { x: 306, y: 416, w: 560, h: 236, fade: true }, 1.7, [1380, 330]),
  spec(5, { x: 306, y: 328, w: 594, h: 272 }, 1.6, [1280, 330]),
  spec(6, { x: 306, y: 328, w: 560, h: 184, fade: true }, 1.7, [1330, 780]),
  spec(7, { x: 88, y: 455, w: 640, h: 156, fade: true }, 1.75, [1300, 300]),
  spec(8, { x: 242, y: 128, w: 560, h: 204 }, 1.7, [1400, 760]),
  spec(9, { x: 237, y: 343, w: 700, h: 270 }, 1.5, [1220, 300]),
];
const sfxA = (D: number) => [{ at: Math.max(0, D - 9), src: 'swoosh-quick', vol: 0.35 }];
const chItem = (c: ChapterSpec): StudioItem => ({
  id: `ac-s${c.n}`, beats: 9, render: (D) => <Chapter spec={c} D={D} />,
  sfx: [{ at: 36, src: 'sweep-short', vol: 0.3 }, { at: 58, src: 'hit-weak', vol: 0.3 }, ...(c.seamOut?.kind === 'A' ? sfxA(beatF(9)) : c.seamOut?.kind === 'C' ? [{ at: beatF(9) - 27, src: 'transition-soft', vol: 0.4 }] : [])],
});

export const ACADEMY_ITEMS: StudioItem[] = [
  { id: 'ac-open', beats: 9, render: (D) => <Open D={D} seamOut={SEAMS[0]} />, sfx: [{ at: 22, src: 'click-camera', vol: 0.3 }, { at: 60, src: 'click-camera', vol: 0.3 }, ...sfxA(beatF(9))] },
  ...CH.map(chItem),
  { id: 'ac-result', beats: 17, render: () => <Result />, sfx: [{ at: 8, src: 'sweep-short', vol: 0.3 }, { at: 136, src: 'riser-cine', vol: 0.3 }, { at: 238, src: 'sparkle', vol: 0.25 }] },
  { id: 'ac-close', beats: 9, render: () => <Close />, sfx: [{ at: 36, src: 'impact-cine-big', vol: 0.4 }, { at: 96, src: 'sparkle', vol: 0.3 }] },
];
export const ACADEMY_BEATS = ACADEMY_ITEMS.reduce((a, i) => a + i.beats, 0);
