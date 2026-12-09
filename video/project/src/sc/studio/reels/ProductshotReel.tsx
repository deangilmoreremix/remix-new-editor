// Product Shot Studio "full process" reel. Recipes: scramble (open, step 1) / platform-hinge-rise (FRESH: steps 2, 4, 6) / riso-print-hits (steps 3 stamp, 5 loupe beat-pump, 7 double stamp)
// / spectrum-morph-ui (result: clip 1 with real-FFT bars, clip 2 in a player) / neon-triple-marquee (close).
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './productshot/Open';
import { Hinge } from './productshot/Hinge';
import { RisoStamp, RisoLoupe } from './productshot/Riso';
import { ResultSpectrum, ResultPlayer } from './productshot/Result';
import { Close } from './productshot/Close';

const OPEN = 9, CH = 10;
const RES_START = OPEN + CH * 6;
export const PRODUCTSHOT_ITEMS: StudioItem[] = [
  { id: 'ps-open', beats: OPEN, render: () => <Open />, sfx: [{ at: 6, src: 'keyboard', vol: 0.22, dur: 70 }, { at: 104, src: 'swoosh-quick', vol: 0.3 }] },
  { id: 'ps-s2', beats: CH, render: () => <Hinge step={2} L={{ x: 100, y: 290, w: 427, h: 320, k: 1.5 }} R={{ x: 1027, y: 96, w: 373, h: 267, k: 1.5 }} />, sfx: [{ at: 20, src: 'sweep-short', vol: 0.3 }, { at: 46, src: 'hit-weak', vol: 0.3 }, { at: 82, src: 'sparkle-touch', vol: 0.25 }] },
  { id: 'ps-s3', beats: CH, render: () => <RisoStamp step={3} stamps={[{ c: { x: 120, y: 460, w: 505, h: 260, k: 1.85 }, cx: 960, cy: 520, from: 'r', hit: 30 }]} />, sfx: [{ at: 22, src: 'air-woosh-quick', vol: 0.3 }, { at: 30, src: 'impact-cine-big', vol: 0.3 }] },
  { id: 'ps-s4', beats: CH, render: () => <Hinge step={4} L={{ x: 120, y: 430, w: 350, h: 262, k: 1.83 }} R={{ x: 958, y: 455, w: 297, h: 213, k: 1.88 }} />, sfx: [{ at: 20, src: 'sweep-short', vol: 0.3 }, { at: 46, src: 'hit-weak', vol: 0.3 }, { at: 82, src: 'sparkle-touch', vol: 0.25 }] },
  { id: 'ps-s5', beats: CH, render: () => <RisoLoupe step={5} beats={[1, 3, 5, 7]} crops={[
    { x: 130, y: 560, w: 560, h: 240, k: 1.8 }, { x: 130, y: 340, w: 495, h: 240, k: 1.9 },
    { x: 850, y: 540, w: 560, h: 240, k: 1.8 }, { x: 130, y: 445, w: 560, h: 240, k: 1.8 },
  ]} />, sfx: [{ at: 15, src: 'hit-weak', vol: 0.3 }, { at: 44, src: 'hit-weak', vol: 0.3 }, { at: 74, src: 'hit-weak', vol: 0.3 }, { at: 103, src: 'hit-weak', vol: 0.35 }] },
  { id: 'ps-s6', beats: CH, render: () => <Hinge step={6} L={{ x: 120, y: 325, w: 338, h: 262, k: 1.89 }} R={{ x: 455, y: 440, w: 330, h: 235, k: 1.7 }} />, sfx: [{ at: 20, src: 'sweep-short', vol: 0.3 }, { at: 46, src: 'hit-weak', vol: 0.3 }, { at: 82, src: 'sparkle-touch', vol: 0.25 }] },
  { id: 'ps-s7', beats: CH, render: () => <RisoStamp step={7} stamps={[
    { c: { x: 135, y: 430, w: 650, h: 110, k: 1.7 }, cx: 960, cy: 330, from: 'l', hit: 30 },
    { c: { x: 135, y: 280, w: 650, h: 140, k: 1.7 }, cx: 960, cy: 690, from: 'r', hit: 44 },
  ]} />, sfx: [{ at: 22, src: 'air-woosh-quick', vol: 0.3 }, { at: 30, src: 'impact-cine-big', vol: 0.3 }, { at: 44, src: 'hit-weak', vol: 0.3 }] },
  { id: 'ps-res1', beats: 10, render: () => <ResultSpectrum startBeat={RES_START} />, sfx: [{ at: 2, src: 'transition-soft', vol: 0.3 }] },
  { id: 'ps-res2', beats: 8, render: () => <ResultPlayer />, sfx: [{ at: 6, src: 'sparkle', vol: 0.28, dur: 60 }] },
  { id: 'ps-close', beats: 8, render: () => <Close />, sfx: [{ at: 4, src: 'riser-cine', vol: 0.25, dur: 70 }, { at: 90, src: 'sparkle', vol: 0.3 }] },
];
export const PRODUCTSHOT_BEATS = PRODUCTSHOT_ITEMS.reduce((a, i) => a + i.beats, 0);
