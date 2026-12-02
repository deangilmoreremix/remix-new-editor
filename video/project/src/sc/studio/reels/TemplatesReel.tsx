import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './templates/Open';
import { Ring, RING1, RING2 } from './templates/Ring';
import { Cube, CUBE3, CUBE4 } from './templates/Cube';
import { Bento, BENTO5, Flip } from './templates/Wall';
import { Flock } from './templates/Flock';
import { Close } from './templates/Close';
import { stepFile } from './templates/common';

export const TEMPLATES_ITEMS: StudioItem[] = [
  { id: 'open', beats: 10, render: () => <Open />, sfx: [{ at: 36, src: 'click-camera', vol: 0.4 }, { at: 69, src: 'click-camera', vol: 0.4 }, { at: 102, src: 'click-camera', vol: 0.4 }] },
  { id: 's1', beats: 10, render: () => <Ring n={1} file={stepFile(1)} crops={RING1} />, sfx: [{ at: 4, src: 'sweep-short', vol: 0.4 }] },
  { id: 's2', beats: 10, render: () => <Ring n={2} file={stepFile(2)} crops={RING2} dir={-1} />, sfx: [{ at: 4, src: 'swoosh-quick', vol: 0.4 }, { at: 128, src: 'hit-weak', vol: 0.4 }] },
  { id: 's3', beats: 12, render: () => <Cube n={3} file={stepFile(3)} crops={CUBE3} />, sfx: [{ at: 24, src: 'transition-soft', vol: 0.4 }, { at: 62, src: 'swoosh-quick', vol: 0.35 }, { at: 118, src: 'swoosh-quick', vol: 0.35 }] },
  { id: 's4', beats: 12, render: () => <Cube n={4} file={stepFile(4)} crops={CUBE4} />, sfx: [{ at: 24, src: 'transition-soft', vol: 0.4 }, { at: 62, src: 'swoosh-quick', vol: 0.35 }, { at: 118, src: 'swoosh-quick', vol: 0.35 }] },
  { id: 's5', beats: 10, render: () => <Bento n={5} file={stepFile(5)} crops={BENTO5} />, sfx: [{ at: 24, src: 'sparkle-touch', vol: 0.35 }, { at: 80, src: 'sparkle-touch', vol: 0.35 }] },
  { id: 's6', beats: 10, render: () => <Flip n={6} file={stepFile(6)} origin={[1080, 490]} />, sfx: [{ at: 20, src: 'sweep-fast', vol: 0.4 }, { at: 80, src: 'sparkle', vol: 0.3 }] },
  { id: 'result', beats: 16, render: () => <Flock />, sfx: [{ at: 10, src: 'air-woosh-quick', vol: 0.45 }, { at: 156, src: 'riser-cine', vol: 0.4 }, { at: 178, src: 'impact-cine-big', vol: 0.5 }] },
  { id: 'close', beats: 10, render: () => <Close />, sfx: [{ at: 4, src: 'sweep-fast', vol: 0.4 }, { at: 66, src: 'hit-weak', vol: 0.45 }] },
];
export const TEMPLATES_BEATS = TEMPLATES_ITEMS.reduce((a, i) => a + i.beats, 0);
