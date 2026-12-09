// Animate Studio "full process" reel. Recipes: blur-slide (open, step 1) / bezier-source-converge-merge (fresh; steps 2, 4, 6) /
// steep-tilt-glide mirrored variant (steps 3, 5) / hatch-depth (result: step 7 bars, then the two 5 s clips) / logo-shrink-wordmark-lockup (close).
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './animate/Open';
import { Bezier, BzCfg } from './animate/Bezier';
import { TiltMirror, TiltItem } from './animate/Tilt';
import { Hatch, ClipHatch } from './animate/Hatch';
import { Close } from './animate/Close';
import { STEPS } from './animate/common';

const F = (i: number) => STEPS[i].file;

const BZ_A: BzCfg = { n: 2, back: F(1), badge: { file: F(0), cx: 33, cy: 867, rad: 33 }, lanes: [
  { y: 36, node: { file: F(1), x: 312, y: 272, w: 134, h: 54, r: 40 } },
  { y: 92, node: { file: F(2), x: 434, y: 272, w: 162, h: 54, r: 40 } },
  { y: 148, node: { file: F(0), x: 590, y: 277, w: 167, h: 45, r: 36 } },
  { y: 204, node: { file: F(1), x: 316, y: 326, w: 52, h: 52 } },
] };
const CHIPS: [number, number][] = [[319, 485], [484, 646], [646, 796], [796, 954], [954, 1104]];
const BZ_B: BzCfg = { n: 4, back: F(3), badge: { file: F(0), cx: 1115, cy: 155, rad: 38 }, lanes: CHIPS.map(([a, b], i) => (
  { y: 24 + i * 48, node: { file: F(3), x: a, y: 488, w: b - a, h: 28, r: 40 } }
)) };
const BZ_C: BzCfg = { n: 6, back: F(5), badge: { file: F(5), cx: 34, cy: 429, rad: 34 }, lanes: [
  { y: 36, node: { file: F(5), x: 322, y: 396, w: 250, h: 62, r: 40 } },
  { y: 92, node: { file: F(5), x: 1008, y: 406, w: 168, h: 40, r: 36 } },
  { y: 148, node: { file: F(5), x: 640, y: 736, w: 230, h: 31, r: 30 } },
  { y: 204, node: { file: F(5), x: 316, y: 326, w: 52, h: 52 } },
] };

const TILT_A: TiltItem[] = [
  { file: F(2), x: 0, y: 0, w: 1440, h: 900, k: 1.18, u: 100, py: 370, land: 0.34, H: 260 },
  { file: F(2), x: 310, y: 268, w: 500, h: 66, k: 1.5, u: 2000, py: 520, land: 0.62 },
  { file: F(2), x: 322, y: 56, w: 864, h: 202, k: 1.0, u: 2100, py: 1000, land: 0.8, H: 280 },
];
const TILT_B: TiltItem[] = [
  { file: F(4), x: 318, y: 448, w: 520, h: 118, k: 1.4, u: 120, py: 600, land: 0.3 },
  { file: F(4), x: 0, y: 0, w: 1440, h: 900, k: 0.75, u: 1000, py: 380, land: 0.5, H: 280 },
  { file: F(4), x: 312, y: 574, w: 450, h: 80, k: 1.7, u: 2000, py: 520, land: 0.62 },
  { file: F(4), x: 990, y: 574, w: 212, h: 80, k: 1.7, u: 2060, py: 780, land: 0.8, H: 280 },
];

export const ANIMATE_ITEMS: StudioItem[] = [
  { id: 'an-open', beats: 9, render: () => <Open />, sfx: [{ at: 8, src: 'air-woosh-quick', vol: 0.3 }, { at: 40, src: 'sparkle-touch', vol: 0.25 }] },
  { id: 'an-s2', beats: 14, render: () => <Bezier cfg={BZ_A} />, sfx: [{ at: 55, src: 'sweep-short', vol: 0.3 }, { at: 100, src: 'hit-weak', vol: 0.3 }, { at: 160, src: 'sparkle', vol: 0.25 }] },
  { id: 'an-s3', beats: 10, render: () => <TiltMirror spec={{ n: 3, items: TILT_A }} />, sfx: [{ at: 4, src: 'sweep-short', vol: 0.35 }] },
  { id: 'an-s4', beats: 14, render: () => <Bezier cfg={BZ_B} />, sfx: [{ at: 55, src: 'sweep-short', vol: 0.3 }, { at: 100, src: 'hit-weak', vol: 0.3 }, { at: 160, src: 'sparkle', vol: 0.25 }] },
  { id: 'an-s5', beats: 10, render: () => <TiltMirror spec={{ n: 5, items: TILT_B }} />, sfx: [{ at: 4, src: 'sweep-short', vol: 0.35 }] },
  { id: 'an-s6', beats: 14, render: () => <Bezier cfg={BZ_C} />, sfx: [{ at: 55, src: 'sweep-short', vol: 0.3 }, { at: 100, src: 'hit-weak', vol: 0.3 }, { at: 160, src: 'sparkle', vol: 0.25 }] },
  { id: 'an-res1', beats: 9, render: () => <Hatch />, sfx: [{ at: 4, src: 'swoosh-quick', vol: 0.3 }, { at: 66, src: 'impact-cine-big', vol: 0.3 }] },
  { id: 'an-res2', beats: 10, render: () => <ClipHatch />, sfx: [{ at: 14, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 'an-close', beats: 9, render: () => <Close />, sfx: [{ at: 36, src: 'impact-cine-big', vol: 0.4 }, { at: 96, src: 'sparkle', vol: 0.3 }] },
];
export const ANIMATE_BEATS = ANIMATE_ITEMS.reduce((a, i) => a + i.beats, 0);
