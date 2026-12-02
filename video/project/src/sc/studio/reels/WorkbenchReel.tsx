// Workbench reel. Recipes: document-typewriter-reveal (open) / canvas-materialize-moves (steps 1-3) / collab-cursor-moves (steps 4-6: ensemble, duet, ensemble) /
// row-embed (steps 7-8) / autolayout-gap-dial (result) / gradient-transition (close). 8 steps in order, then Result, then close.
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './workbench/Open';
import { Canvas } from './workbench/Canvas';
import { Collab } from './workbench/Collab';
import { Rows } from './workbench/Rows';
import { Result } from './workbench/Result';
import { Close } from './workbench/Close';

export const WORKBENCH_ITEMS: StudioItem[] = [
  { id: 'w-open', beats: 8, render: () => <Open />, sfx: [{ at: 6, src: 'keyboard', vol: 0.4, dur: 44 }, ...[0, 1, 2, 3, 4, 5].map((i) => ({ at: 58 + i * 5, src: 'sparkle-touch', vol: 0.4 - i * 0.03 }))] },
  { id: 'w-s1', beats: 10, render: () => <Canvas n={1} />, sfx: [{ at: 52, src: 'air-woosh-quick', vol: 0.5 }, { at: 92, src: 'hit-weak', vol: 0.35 }] },
  { id: 'w-s2', beats: 10, render: () => <Canvas n={2} />, sfx: [{ at: 52, src: 'swoosh-quick', vol: 0.5 }, { at: 92, src: 'hit-weak', vol: 0.35 }] },
  { id: 'w-s3', beats: 10, render: () => <Canvas n={3} />, sfx: [{ at: 52, src: 'air-woosh-quick', vol: 0.5 }, { at: 92, src: 'hit-weak', vol: 0.35 }] },
  { id: 'w-s4', beats: 10, render: () => <Collab n={4} mode="ensemble" />, sfx: [{ at: 4, src: 'sparkle-touch', vol: 0.3 }, { at: 100, src: 'click-camera', vol: 0.35 }] },
  { id: 'w-s5', beats: 10, render: () => <Collab n={5} mode="duet" />, sfx: [{ at: 62, src: 'swoosh-quick', vol: 0.4 }, { at: 78, src: 'sparkle', vol: 0.3 }, { at: 104, src: 'air-woosh-quick', vol: 0.55 }] },
  { id: 'w-s6', beats: 10, render: () => <Collab n={6} mode="ensemble" />, sfx: [{ at: 4, src: 'sparkle-touch', vol: 0.3 }, { at: 94, src: 'swoosh-quick', vol: 0.35 }] },
  { id: 'w-s7', beats: 9, render: () => <Rows n={7} />, sfx: [{ at: 2, src: 'transition-soft', vol: 0.4 }] },
  { id: 'w-s8', beats: 9, render: () => <Rows n={8} />, sfx: [{ at: 2, src: 'transition-soft', vol: 0.4 }, { at: 62, src: 'hit-weak', vol: 0.4 }] },
  { id: 'w-result', beats: 14, render: () => <Result />, sfx: [{ at: 16, src: 'sweep-short', vol: 0.4 }, { at: 54, src: 'sparkle', vol: 0.3 }, { at: 82, src: 'impact-cine-big', vol: 0.4 }] },
  { id: 'w-close', beats: 12, render: (D) => <Close D={D} />, sfx: [{ at: 0, src: 'transition-soft', vol: 0.45 }, { at: 14, src: 'impact-cine-big', vol: 0.4 }, { at: 30, src: 'sparkle', vol: 0.3 }] },
];
export const WORKBENCH_BEATS = WORKBENCH_ITEMS.reduce((a, i) => a + i.beats, 0);
