// Upscale Suite "full process" reel. text-column-converge (open) / radial-wave (step 1, fresh) / collab-cursor-moves "cast-carry" (steps 2-6) /
// cycle-glass-node-morph (result, clip 1) + plain clip 2 / edit-hook-moves (close).
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './upscale/Open';
import { Wave } from './upscale/Wave';
import { Cast, CastCfg } from './upscale/Cast';
import { Cycle, Clip2 } from './upscale/Cycle';
import { Close } from './upscale/Close';

const K = 1.2, OX = 96, P = (cx: number, cy: number): [number, number] => [OX + cx * K, cy * K];
const RING = (p: [number, number], v: number): [number, number][] => {
  const o: [number, number][][] = [
    [[-260, -170], [250, -150], [-280, 150], [260, 170]],
    [[-240, 190], [270, 170], [-300, -150], [240, -170]],
  ];
  return [...o[v].map(([a, b]) => [Math.min(1800, Math.max(80, p[0] + a)), Math.min(980, Math.max(60, p[1] + b))] as [number, number]), p];
};
const cfg = (n: number, split: 'bands' | 'cols', pt: [number, number], v: number, flip = false): CastCfg => ({ n, split, point: pt, flip, ring: RING(pt, v) });
const C2 = cfg(2, 'bands', P(217, 416), 0), C3 = cfg(3, 'cols', P(754, 317), 1, true), C4 = cfg(4, 'bands', P(225, 539), 1, true), C5 = cfg(5, 'cols', P(1316, 552), 0), C6 = cfg(6, 'bands', [1001, 975], 1);

export const UPSCALE_ITEMS: StudioItem[] = [
  { id: 'up-open', beats: 12, render: () => <Open />, sfx: [{ at: 78, src: 'swoosh-quick', vol: 0.25 }, { at: 134, src: 'sparkle-touch', vol: 0.25 }] },
  { id: 'up-s1', beats: 9, render: () => <Wave />, sfx: [{ at: 4, src: 'riser-cine', vol: 0.25 }, { at: 70, src: 'sparkle', vol: 0.22 }] },
  { id: 'up-s2', beats: 10, render: () => <Cast cfg={C2} />, sfx: [{ at: 2, src: 'air-woosh-quick', vol: 0.3 }, { at: 100, src: 'click-camera', vol: 0.3 }] },
  { id: 'up-s3', beats: 10, render: () => <Cast cfg={C3} />, sfx: [{ at: 2, src: 'sweep-short', vol: 0.3 }, { at: 100, src: 'click-camera', vol: 0.3 }] },
  { id: 'up-s4', beats: 10, render: () => <Cast cfg={C4} />, sfx: [{ at: 2, src: 'air-woosh-quick', vol: 0.3 }, { at: 100, src: 'click-camera', vol: 0.3 }] },
  { id: 'up-s5', beats: 10, render: () => <Cast cfg={C5} />, sfx: [{ at: 2, src: 'sweep-short', vol: 0.3 }, { at: 100, src: 'click-camera', vol: 0.3 }] },
  { id: 'up-s6', beats: 10, render: () => <Cast cfg={C6} />, sfx: [{ at: 2, src: 'air-woosh-quick', vol: 0.3 }, { at: 100, src: 'click-camera', vol: 0.3 }] },
  { id: 'up-res1', beats: 18, render: () => <Cycle />, sfx: [{ at: 66, src: 'swoosh-quick', vol: 0.3 }, { at: 124, src: 'sparkle-touch', vol: 0.2 }, { at: 192, src: 'hit-weak', vol: 0.3 }] },
  { id: 'up-res2', beats: 7, render: () => <Clip2 />, sfx: [{ at: 2, src: 'transition-soft', vol: 0.3 }] },
  { id: 'up-close', beats: 9, render: () => <Close />, sfx: [{ at: 36, src: 'impact-cine-big', vol: 0.35 }, { at: 74, src: 'hit-weak', vol: 0.3 }] },
];
export const UPSCALE_BEATS = UPSCALE_ITEMS.reduce((a, i) => a + i.beats, 0);
