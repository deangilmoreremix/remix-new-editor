// Smart Video Viral "full process" reel. Recipes: magician-card-flourish (open, step-1 card) / bottom-push-stack-wipe (fresh; the stack of chapters 1-8) +
// depth-layer-moves (vertical multiplane inside every chapter) / tear-streak-transitions (result) / ui-to-brand-morph B (close).
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open, OpenScene, OPEN_FROZEN } from './viral/Open';
import { Stack } from './viral/Stack';
import { Result } from './viral/Result';
import { Close } from './viral/Close';

const OPEN = 9;
const pushes = [0, 9, 18, 27, 36, 45, 54, 63].map((b) => ({ at: Math.round(b * 14.757) + 2, src: 'swoosh-quick', vol: 0.3 }));
export const VIRAL_ITEMS: StudioItem[] = [
  { id: 'vi-open', beats: OPEN, render: () => <Open />, sfx: [{ at: 0, src: 'sparkle', vol: 0.3 }, { at: 9, src: 'air-woosh-quick', vol: 0.3 }, { at: 59, src: 'impact-cine-big', vol: 0.35 }] },
  { id: 'vi-stack', beats: 72, render: () => <Stack fromBeat={OPEN} prev={<OpenScene f={OPEN_FROZEN} />} />, sfx: pushes },
  { id: 'vi-result', beats: 18, render: () => <Result />, sfx: [{ at: 4, src: 'sparkle-touch', vol: 0.3 }, { at: 107, src: 'transition-snap', vol: 0.35 }] },
  { id: 'vi-close', beats: 12, render: () => <Close />, sfx: [{ at: 22, src: 'click-camera', vol: 0.3 }, { at: 40, src: 'swoosh-quick', vol: 0.3 }, { at: 56, src: 'hit-weak', vol: 0.25 }, { at: 70, src: 'hit-weak', vol: 0.25 }, { at: 84, src: 'hit-weak', vol: 0.25 }, { at: 110, src: 'sparkle', vol: 0.3 }] },
];
export const VIRAL_BEATS = VIRAL_ITEMS.reduce((a, i) => a + i.beats, 0);
