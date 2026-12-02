// Video Studio "full process" reel. Recipes: crane-rise-reveal (open) / steep-tilt-glide (steps 2-3) / cursor-flyover (steps 4-5) /
// depth-layer-moves (steps 6-7) / spotlight-sweep-moves (result) / logo-shrink-wordmark-lockup (close). Step 1 ("Open the studio") is the open shot.
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Crane } from './video/Crane';
import { Tilt } from './video/Tilt';
import { Flyover } from './video/Flyover';
import { Multiplane, Dolly } from './video/Depth';
import { SpotA, SpotC } from './video/Spot';
import { Close } from './video/Close';
import { RESULTS, STEPS } from './video/common';

const F = (i: number) => STEPS[i].file;

export const VIDEO_ITEMS: StudioItem[] = [
  { id: 'v-open', beats: 10, render: () => <Crane />, sfx: [{ at: 0, src: 'riser-cine', vol: 0.4, dur: 90 }, { at: 100, src: 'sparkle', vol: 0.3 }] },
  { id: 'v-s2', beats: 9, render: () => <Tilt spec={{ file: F(1), n: 2, crops: [
    { x: 96, y: 522, w: 784, h: 368, k: 1.0, px: 2000, py: 200, land: 0.62 },
    { x: 560, y: 440, w: 640, h: 90, k: 1.2, px: 2100, py: 1150, land: 0.8, H: 280 }] }} />, sfx: [{ at: 4, src: 'sweep-short', vol: 0.35 }] },
  { id: 'v-s3', beats: 9, render: () => <Tilt spec={{ file: F(2), n: 3, crops: [
    { x: 92, y: 729, w: 760, h: 171, k: 1.0, px: 2000, py: 300, land: 0.62 },
    { x: 560, y: 408, w: 600, h: 66, k: 1.3, px: 2100, py: 1150, land: 0.8, H: 280 }] }} />, sfx: [{ at: 4, src: 'sweep-short', vol: 0.35 }] },
  { id: 'v-s4', beats: 12, render: () => <Flyover file={F(3)} n={4} stops={[[585, 345], [938, 219], [1342, 439], [450, 439]]} />,
    sfx: [58, 94, 130, 164].map((at) => ({ at, src: 'click-camera', vol: 0.3 })) },
  { id: 'v-s5', beats: 12, render: () => <Flyover file={F(4)} n={5} stops={[[300, 345], [938, 220], [1342, 439], [724, 439]]} />,
    sfx: [58, 94, 130, 164].map((at) => ({ at, src: 'click-camera', vol: 0.3 })) },
  { id: 'v-s6', beats: 9, render: () => <Multiplane file={F(5)} n={6} />, sfx: [{ at: 10, src: 'air-woosh-quick', vol: 0.3 }] },
  { id: 'v-s7', beats: 9, render: () => <Dolly file={F(6)} n={7} />, sfx: [{ at: 15, src: 'riser-cine', vol: 0.3, dur: 95 }] },
  { id: 'v-res1', beats: 9, render: () => <SpotA clip={RESULTS[0]} />, sfx: [{ at: 4, src: 'sweep-fast', vol: 0.35 }] },
  { id: 'v-res2', beats: 7, render: () => <SpotC clip={RESULTS[1]} />, sfx: [{ at: 0, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 'v-close', beats: 9, render: () => <Close />, sfx: [{ at: 36, src: 'impact-cine-big', vol: 0.4 }, { at: 96, src: 'sparkle', vol: 0.3 }] },
];
export const VIDEO_BEATS = VIDEO_ITEMS.reduce((a, i) => a + i.beats, 0);
