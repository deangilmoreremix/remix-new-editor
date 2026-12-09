// Find My Brand "full process" reel (batch 2). Recipes: crane-rise-reveal (open, step 1) / space-camera-moves A exploded-view (step 2) + particle-celebrate-hits B ticks (step 2)
// / space-camera-moves C drone-dive-landing (step 3) + particle-celebrate-hits A confetti (step 3) / gradient-transition backdrop crops (step 4) / beat-cut-moves B (result) /
// gradient-transition hero (close). The studio has 4 screenshots and no result clips, so chapters use different real crops of them.
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Crane } from './findbrand/Crane';
import { Exploded } from './findbrand/Exploded';
import { Confetti, Ticks } from './findbrand/Particles';
import { Dive } from './findbrand/Dive';
import { Review } from './findbrand/Review';
import { Result } from './findbrand/Result';
import { Close } from './findbrand/Close';

export const FINDBRAND_ITEMS: StudioItem[] = [
  { id: 'fb-open', beats: 10, render: () => <Crane />, sfx: [{ at: 18, src: 'riser-cine', vol: 0.3, dur: 100 }, { at: 120, src: 'impact-cine-big', vol: 0.3 }] },
  { id: 'fb-s2a', beats: 10, render: () => <Exploded />, sfx: [{ at: 24, src: 'sweep-short', vol: 0.3 }, { at: 120, src: 'hit-weak', vol: 0.45 }] },
  { id: 'fb-s2b', beats: 11, render: () => <Ticks />, sfx: [{ at: 24, src: 'sparkle-touch', vol: 0.25 }, { at: 50, src: 'sparkle-touch', vol: 0.25 }, { at: 76, src: 'sparkle', vol: 0.35 }] },
  { id: 'fb-s3a', beats: 12, render: () => <Dive />, sfx: [{ at: 20, src: 'air-woosh-quick', vol: 0.35 }, { at: 46, src: 'hit-weak', vol: 0.4 }] },
  { id: 'fb-s3b', beats: 12, render: () => <Confetti />, sfx: [{ at: 16, src: 'hit-weak', vol: 0.45 }, { at: 18, src: 'hit-weak', vol: 0.4 }] },
  { id: 'fb-s4', beats: 13, render: () => <Review />, sfx: [{ at: 4, src: 'swoosh-quick', vol: 0.25 }, { at: 88, src: 'transition-soft', vol: 0.25 }] },
  { id: 'fb-result', beats: 14, render: () => <Result />, sfx: [60, 82, 100].map((at) => ({ at, src: 'click-camera', vol: 0.5 })) },
  { id: 'fb-close', beats: 12, render: () => <Close />, sfx: [{ at: 20, src: 'sparkle', vol: 0.3 }, { at: 40, src: 'transition-soft', vol: 0.25 }] },
];
export const FINDBRAND_BEATS = FINDBRAND_ITEMS.reduce((a, i) => a + i.beats, 0);
