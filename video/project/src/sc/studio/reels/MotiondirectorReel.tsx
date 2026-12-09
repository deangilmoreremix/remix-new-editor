// Motion Director reel. Recipes: outline-word-fill (open), neon-frame-forerun (fresh protagonist: steps 1,2,3,4,5,7,9, each a different crop / mirror / hue pair),
// doc-park-left-pill-deal (reused, different form: panel crop parked off-left, real strips dealt as pills: steps 6 and 8), segmented-thumb-hero (result, over the final step screenshot),
// gradient-transition (close). Steps in order: 1 Open the studio ... 9 Export video, then Result, then close.
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './motiondirector/Open';
import { Neon, NeonCfg } from './motiondirector/Neon';
import { Park, ParkCfg } from './motiondirector/Park';
import { Thumb } from './motiondirector/Thumb';
import { Close } from './motiondirector/Close';
import { rc } from './motiondirector/common';

const LA: [string, string, string] = ['#d9ff00', '#ffb347', '#35e0c0'];
const AL: [string, string, string] = ['#ffb347', '#d9ff00', '#35e0c0'];
const TL: [string, string, string] = ['#35e0c0', '#d9ff00', '#9be000'];
const PK: [string, string, string] = ['#d9ff00', '#ff7ad0', '#ffb347'];

const N1: NeonCfg = { n: 1, R: rc(0, 0, 1600, 1000), k: 0.86, hues: LA, seed: 11, cells: [
  { r: rc(0, 0, 1600, 62), land: 0.24, h: 60 }, { r: rc(0, 62, 75, 350), land: 0.3, h: 80 }, { r: rc(0, 350, 75, 680), land: 0.36, h: 80 }, { r: rc(0, 680, 75, 1000), land: 0.42, h: 80 },
  { r: rc(75, 62, 1600, 150), land: 0.4, h: 70 }, { r: rc(75, 150, 1600, 320), land: 0.5, h: 90 }, { r: rc(75, 320, 1600, 500), land: 0.6, h: 80 }, { r: rc(75, 500, 1600, 610), land: 0.7, h: 70 }, { r: rc(75, 610, 1600, 1000), land: 0.82, h: 66 },
] };
const N2: NeonCfg = { n: 2, R: rc(250, 170, 1430, 620), k: 1.2, flip: -1, hues: AL, seed: 23, cells: [
  { r: rc(250, 170, 1430, 320), land: 0.3, h: 90 }, { r: rc(250, 320, 1430, 510), land: 0.5, h: 84 }, { r: rc(250, 510, 1430, 620), land: 0.72, h: 70 },
] };
const N3: NeonCfg = { n: 3, R: rc(260, 330, 1110, 620), k: 1.7, hues: TL, seed: 37, cells: [
  { r: rc(260, 330, 1110, 435), land: 0.3, h: 80 }, { r: rc(260, 435, 1110, 495), land: 0.5, h: 84 }, { r: rc(260, 495, 1110, 620), land: 0.72, h: 70 },
] };
const N4: NeonCfg = { n: 4, R: rc(260, 300, 1100, 520), k: 1.6, flip: -1, hues: PK, seed: 41, cells: [
  { r: rc(260, 300, 1100, 372), land: 0.28, h: 84 }, { r: rc(260, 372, 1100, 438), land: 0.4, h: 80 }, { r: rc(260, 438, 1100, 520), land: 0.62, h: 76 },
] };
const N5: NeonCfg = { n: 5, R: rc(250, 380, 1200, 620), k: 1.55, hues: AL, seed: 53, cells: [
  { r: rc(250, 380, 1200, 432), land: 0.3, h: 70 }, { r: rc(250, 432, 1200, 500), land: 0.46, h: 84 }, { r: rc(250, 500, 1200, 545), land: 0.64, h: 66 }, { r: rc(250, 545, 1200, 620), land: 0.8, h: 66 },
] };
const N7: NeonCfg = { n: 7, R: rc(75, 62, 1430, 500), k: 1.3, flip: -1, hues: LA, seed: 67, cells: [
  { r: rc(75, 62, 1430, 150), land: 0.3, h: 84 }, { r: rc(75, 150, 1430, 320), land: 0.48, h: 80 }, { r: rc(75, 320, 1430, 500), land: 0.7, h: 70 },
] };
const N9: NeonCfg = { n: 9, R: rc(668, 62, 1600, 350), k: 1.45, hues: TL, seed: 79, cells: [
  { r: rc(668, 62, 1600, 168), land: 0.28, h: 84 }, { r: rc(668, 168, 1265, 350), land: 0.55, h: 76 }, { r: rc(1265, 168, 1600, 350), land: 0.76, h: 70 },
] };

const P6: ParkCfg = { n: 6, PX: 700, doc: { R: rc(75, 232, 475, 548), k: 1.7, L0: 380, scroll: 36 }, pills: [
  { R: rc(232, 780, 1150, 903), k: 1.2, y: 230, radius: 30 }, { R: rc(232, 910, 1150, 968), k: 1.2, y: 440, radius: 30 }, { R: rc(1268, 175, 1600, 430), k: 1.2, y: 580, radius: 26 },
] };
const P8: ParkCfg = { n: 8, PX: 1010, doc: { R: rc(735, 170, 1600, 700), k: 1.2, L0: 580, scroll: 24 }, pills: [
  { R: rc(476, 72, 850, 115), k: 1.7, y: 230, radius: 30 }, { R: rc(940, 72, 1600, 115), k: 1.15, y: 400, radius: 26 }, { R: rc(1268, 175, 1600, 430), k: 1.2, y: 540, radius: 26 },
] };

const sfxNeon = [{ at: 2, src: 'sweep-fast', vol: 0.4 }, { at: 56, src: 'transition-soft', vol: 0.4 }, { at: 98, src: 'hit-weak', vol: 0.4 }];
const sfxPark = [{ at: 45, src: 'swoosh-quick', vol: 0.35 }, { at: 84, src: 'swoosh-quick', vol: 0.35 }, { at: 122, src: 'swoosh-quick', vol: 0.35 }];

export const MOTIONDIRECTOR_ITEMS: StudioItem[] = [
  { id: 'open', beats: 7, render: () => <Open />, sfx: [{ at: 4, src: 'sweep-short', vol: 0.3 }, { at: 55, src: 'impact-cine-big', vol: 0.5 }] },
  { id: 's1', beats: 9, render: () => <Neon cfg={N1} />, sfx: sfxNeon },
  { id: 's2', beats: 9, render: () => <Neon cfg={N2} />, sfx: sfxNeon },
  { id: 's3', beats: 8, render: () => <Neon cfg={N3} />, sfx: sfxNeon },
  { id: 's4', beats: 8, render: () => <Neon cfg={N4} />, sfx: sfxNeon },
  { id: 's5', beats: 8, render: () => <Neon cfg={N5} />, sfx: sfxNeon },
  { id: 's6', beats: 12, render: () => <Park cfg={P6} />, sfx: sfxPark },
  { id: 's7', beats: 8, render: () => <Neon cfg={N7} />, sfx: sfxNeon },
  { id: 's8', beats: 12, render: () => <Park cfg={P8} />, sfx: sfxPark },
  { id: 's9', beats: 9, render: () => <Neon cfg={N9} />, sfx: sfxNeon },
  { id: 'result', beats: 14, render: () => <Thumb />, sfx: [{ at: 4, src: 'swoosh-quick', vol: 0.4 }, { at: 52, src: 'click-camera', vol: 0.5 }, { at: 60, src: 'sparkle-touch', vol: 0.35 }] },
  { id: 'close', beats: 12, render: () => <Close />, sfx: [{ at: 0, src: 'transition-soft', vol: 0.4 }, { at: 16, src: 'impact-cine-big', vol: 0.45 }] },
];
export const MOTIONDIRECTOR_BEATS = MOTIONDIRECTOR_ITEMS.reduce((a, i) => a + i.beats, 0);
