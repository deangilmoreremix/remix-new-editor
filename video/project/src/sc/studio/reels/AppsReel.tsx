// Apps "full process" reel. Recipes: brand-ink-open (open) / wipe-transitions blinds-slice B (fresh; steps 1 and 3) / voice-waveform-live ribbon form (step 2) /
// plain beat-cut crop sequences with a slow push (all steps, extra chapters from different real crops) / speed-ramp-freeze freeze-annotate (result, final screenshot only) /
// ui-strip-away-outro (close).
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './apps/Open';
import { Blinds } from './apps/Blinds';
import { Voice } from './apps/Voice';
import { Seq } from './apps/Seq';
import { Freeze } from './apps/Freeze';
import { Close } from './apps/Close';
import { CropSpec } from './apps/common';

const OV = 'overview', SA = 'search-apps', SG = 'section-groups', RU = 'recently-used';
const C = (file: string, x: number, y: number, w: number, h: number, k: number): CropSpec => ({ file, x, y, w, h, k });

const HERO = C(OV, 330, 90, 780, 160, 1.8);
const STEPS = C(OV, 296, 258, 920, 170, 1.9);
const SG_A = C(SG, 96, 255, 1320, 245, 1.4);
const SG_B = C(SG, 96, 500, 660, 205, 1.9);


export const APPS_ITEMS: StudioItem[] = [
  { id: 'ap-open', beats: 7, render: () => <Open />, sfx: [{ at: 12, src: 'transition-soft', vol: 0.3 }, { at: 96, src: 'air-woosh-quick', vol: 0.25 }] },
  { id: 'ap-s1a', beats: 10, render: () => <Blinds n={1} a={HERO} b={STEPS} />, sfx: [{ at: 24, src: 'sweep-fast', vol: 0.3 }] },
  { id: 'ap-s1b', beats: 8, render: (D) => <Seq n={1} D={D} items={[{ ...C(OV, 493, 440, 520, 80, 1.9), beats: 3 }, { ...C(OV, 96, 535, 1320, 250, 1.4), beats: 5 }]} /> },
  { id: 'ap-s2a', beats: 10, render: () => <Voice n={2} />, sfx: [{ at: 18, src: 'keyboard', vol: 0.2 }, { at: 126, src: 'click-camera', vol: 0.3 }] },
  { id: 'ap-s2b', beats: 8, render: (D) => <Seq n={2} D={D} items={[{ ...C(SA, 296, 255, 920, 265, 1.9), beats: 4 }, { ...C(SA, 96, 440, 1320, 330, 1.4), beats: 4 }]} /> },
  { id: 'ap-s3a', beats: 10, render: () => <Blinds n={3} a={SG_A} b={SG_B} />, sfx: [{ at: 24, src: 'sweep-fast', vol: 0.3 }] },
  { id: 'ap-s3b', beats: 8, render: (D) => <Seq n={3} D={D} items={[{ ...C(SG, 88, 245, 1334, 468, 1.37), beats: 4 }, { ...C(SG, 96, 62, 890, 170, 1.9), beats: 4 }]} /> },
  { id: 'ap-s4', beats: 16, render: (D) => <Seq n={4} D={D} items={[
    { ...C(RU, 72, 54, 1330, 596, 1.38), beats: 4 },
    { ...C(RU, 88, 425, 1330, 110, 1.38), beats: 4 },
    { ...C(RU, 88, 428, 560, 96, 1.85), beats: 4 },
    { ...C(RU, 90, 430, 1330, 360, 1.38), beats: 4 },
  ]} />, sfx: [{ at: 60, src: 'sparkle-touch', vol: 0.2 }] },
  { id: 'ap-result', beats: 13, render: () => <Freeze />, sfx: [{ at: 46, src: 'hit-weak', vol: 0.3 }, { at: 54, src: 'sparkle', vol: 0.2 }] },
  { id: 'ap-close', beats: 9, render: () => <Close />, sfx: [{ at: 38, src: 'click-camera', vol: 0.3 }, { at: 96, src: 'transition-soft', vol: 0.3 }] },
];
export const APPS_BEATS = APPS_ITEMS.reduce((a, i) => a + i.beats, 0);
