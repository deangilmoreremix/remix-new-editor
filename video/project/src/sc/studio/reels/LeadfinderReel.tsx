// Lead Finder "full process" reel. Recipes: dataviz-landscape-open (open) / beat-step-list-theme-cycle (fresh; steps 2, 3, 7 = the app's real lists)
// / line-boil as "detail lamp" loupes (steps 1, 4, 5, 6, 8) / product-card-progressive-assemble (result, final screenshot only) / marker-underline-title (close).
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './leadfinder/Open';
import { BoilChapter, Loupe } from './leadfinder/Boil';
import { ListCycle, ListSpec } from './leadfinder/ListCycle';
import { Result } from './leadfinder/Result';
import { Close } from './leadfinder/Close';

const nicheRows = Array.from({ length: 20 }, (_, i) => ({ c: 316 + 19.95 * i, h: 19.95 }));
const NICHES: ListSpec = { x0: 86, x1: 497, y0: 306, y1: 705, rows: nicheRows, z: 1.9, pillPad: 6 };
const BUSINESSES: ListSpec = { x0: 70, x1: 945, y0: 264, y1: 729, rows: [{ c: 335, h: 140 }, { c: 497, h: 158 }, { c: 655, h: 137 }], z: 1.0, pillPad: 6 };
const STATUS: ListSpec = { x0: 74, x1: 930, y0: 374, y1: 770, rows: [{ c: 397, h: 47 }, { c: 534, h: 215 }, { c: 710, h: 120 }], z: 1.0, pillPad: 6 };

const L = (o: Loupe) => o;
const L1 = L({ w: 1020, h: 380, cx: 754, cy: 290, z0: 1.0, z1: 1.08 });
const L4 = L({ w: 1020, h: 420, cx: 500, cy: 545, z0: 1.12, z1: 1.2, left: true });
const L5 = L({ w: 800, h: 440, cx: 1085, cy: 250, z0: 1.7, z1: 1.85 });
const L6 = L({ w: 1020, h: 460, cx: 505, cy: 535, z0: 1.0, z1: 1.1, left: true });
const L8 = L({ w: 1020, h: 300, cx: 679, cy: 470, z0: 1.12, z1: 1.2 });

const boilSfx = [{ at: 2, src: 'sweep-short', vol: 0.3 }];
const listSfx = [{ at: 30, src: 'hit-weak', vol: 0.3 }, { at: 45, src: 'hit-weak', vol: 0.3 }, { at: 59, src: 'hit-weak', vol: 0.3 }];

export const LEADFINDER_ITEMS: StudioItem[] = [
  { id: 'lf-open', beats: 9, render: (D) => <Open D={D} />, sfx: [{ at: 4, src: 'riser-cine', vol: 0.3 }, { at: 94, src: 'impact-cine-big', vol: 0.3 }] },
  { id: 'lf-s1', beats: 8, render: (D) => <BoilChapter D={D} step={1} loupe={L1} />, sfx: boilSfx },
  { id: 'lf-s2', beats: 9, render: () => <ListCycle step={2} spec={BUSINESSES} beats={2} themeOffset={0} />, sfx: listSfx.slice(0, 2) },
  { id: 'lf-s3', beats: 9, render: () => <ListCycle step={3} spec={NICHES} beats={3} themeOffset={2} />, sfx: listSfx },
  { id: 'lf-s4', beats: 8, render: (D) => <BoilChapter D={D} step={4} loupe={L4} />, sfx: boilSfx },
  { id: 'lf-s5', beats: 8, render: (D) => <BoilChapter D={D} step={5} loupe={L5} />, sfx: [{ at: 2, src: 'swoosh-quick', vol: 0.3 }] },
  { id: 'lf-s6', beats: 9, render: (D) => <BoilChapter D={D} step={6} loupe={L6} />, sfx: boilSfx },
  { id: 'lf-s7', beats: 9, render: () => <ListCycle step={7} spec={STATUS} beats={2} themeOffset={4} />, sfx: listSfx.slice(0, 2) },
  { id: 'lf-s8', beats: 8, render: (D) => <BoilChapter D={D} step={8} loupe={L8} />, sfx: [{ at: 2, src: 'sweep-short', vol: 0.3 }] },
  { id: 'lf-result', beats: 13, render: (D) => <Result D={D} />, sfx: [{ at: 2, src: 'riser-cine', vol: 0.25 }, { at: 24, src: 'sparkle', vol: 0.3 }, { at: 76, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 'lf-close', beats: 8, render: () => <Close />, sfx: [{ at: 36, src: 'click-camera', vol: 0.4 }] },
];
export const LEADFINDER_BEATS = LEADFINDER_ITEMS.reduce((a, i) => a + i.beats, 0);
