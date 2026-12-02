// AI VFX "full process" reel. Recipes: aurora-bloom-bg-flip (open = step 1) / light-play-moves (steps 2-3) / particle-celebrate-hits (steps 4-5) /
// glow-flyline-moves (steps 6-7) / impact-feedback (result) / slam-entrance-moves (close).
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './aivfx/Open';
import { SheenB, SpotA } from './aivfx/Light';
import { Confetti, Ticks } from './aivfx/Particles';
import { Relay } from './aivfx/Relay';
import { Impact } from './aivfx/Impact';
import { Close } from './aivfx/Close';
import { STEPS } from './aivfx/common';

const F = (i: number) => STEPS[i].file;

export const AIVFX_ITEMS: StudioItem[] = [
  { id: 'a-open', beats: 11, render: () => <Open />, sfx: [{ at: 0, src: 'riser-cine', vol: 0.35, dur: 95 }, { at: 100, src: 'impact-cine-big', vol: 0.35 }] },
  { id: 'a-s2', beats: 11, render: () => <SpotA file={F(1)} n={2} />, sfx: [{ at: 4, src: 'sweep-short', vol: 0.3 }, { at: 110, src: 'sparkle', vol: 0.3 }] },
  { id: 'a-s3', beats: 10, render: () => <SheenB file={F(2)} n={3} />, sfx: [{ at: 40, src: 'sweep-fast', vol: 0.3 }] },
  { id: 'a-s4', beats: 10, render: () => <Confetti file={F(3)} n={4} />, sfx: [{ at: 16, src: 'hit-weak', vol: 0.45 }, { at: 18, src: 'hit-weak', vol: 0.4 }] },
  { id: 'a-s5', beats: 10, render: () => <Ticks file={F(4)} n={5} />, sfx: [{ at: 22, src: 'sparkle-touch', vol: 0.25 }, { at: 50, src: 'sparkle-touch', vol: 0.25 }, { at: 80, src: 'sparkle', vol: 0.35 }] },
  { id: 'a-s6', beats: 10, render: () => <Relay file={F(5)} n={6} cards={[
    { x: 150, y: 160, crop: { x: 155, y: 288, w: 125, h: 125 }, k: 1.9 },
    { x: 690, y: 430, crop: { x: 272, y: 306, w: 1090, h: 76 }, k: 1.1 },
    { x: 200, y: 760, crop: { x: 155, y: 428, w: 1200, h: 70 }, k: 1.0 }]} />,
    sfx: [{ at: 42, src: 'click-camera', vol: 0.25 }, { at: 76, src: 'click-camera', vol: 0.25 }] },
  { id: 'a-s7', beats: 10, render: () => <Relay file={F(6)} n={7} cards={[
    { x: 110, y: 130, crop: { x: 146, y: 348, w: 396, h: 221 }, k: 1.4 },
    { x: 1000, y: 260, crop: { x: 555, y: 348, w: 397, h: 221 }, k: 1.4 },
    { x: 500, y: 650, crop: { x: 965, y: 348, w: 396, h: 221 }, k: 1.4 }]} />,
    sfx: [{ at: 42, src: 'click-camera', vol: 0.25 }, { at: 76, src: 'click-camera', vol: 0.25 }] },
  { id: 'a-result', beats: 16, render: () => <Impact />, sfx: [30, 62, 94].map((at) => ({ at, src: 'hit-weak', vol: 0.5 })) },
  { id: 'a-close', beats: 8, render: () => <Close />, sfx: [{ at: 18, src: 'impact-cine-big', vol: 0.4 }, { at: 46, src: 'sparkle', vol: 0.3 }] },
];
export const AIVFX_BEATS = AIVFX_ITEMS.reduce((a, i) => a + i.beats, 0);
