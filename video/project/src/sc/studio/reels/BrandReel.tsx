// Brand Studio reel: 102 beats (~50 s). Every cut on a whole beat.
//  open     word-relay-geometry          step 1 Open the studio (relay, then the screenshot rises)
//  ch 2-5   basic-3d-scene (fresh)       steps 2-5, one continuous camera journey through the four screenshots
//  ch 6-8   quad-split-parallel-scenes   steps 6-8 (screenshot, hard cut, held 2x2 burst)
//  result   montage-rhythm-moves (B)     final step screenshot only (no result clips for this studio)
//  close    outro-group-photo-launch
import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { beatF } from '../../beat';
import { OpenReel } from './brand/Open';
import { Scene3D } from './brand/Scene3D';
import { Q6, Q7, Q8, QuadReel } from './brand/Quad';
import { ResultReel } from './brand/Result';
import { OutroReel } from './brand/Outro';

const B = { open: 17, s2: 9, s3: 9, s4: 9, s5: 11, q6: 9, q7: 9, q8: 9, result: 10, close: 10 };
export const BRAND_BEATS = Object.values(B).reduce((a, b) => a + b, 0);
const b0 = B.open;
const OFF = [0, B.s2, B.s2 + B.s3, B.s2 + B.s3 + B.s4].map((n) => beatF(b0 + n) - beatF(b0));

export const BRAND_ITEMS: StudioItem[] = [
  { id: 'br-open', beats: B.open, render: (D) => <OpenReel D={D} />, sfx: [{ at: 4, src: 'riser-cine', vol: 0.3 }, { at: 62, src: 'sweep-short', vol: 0.25 }, { at: 120, src: 'sparkle', vol: 0.3 }, { at: 176, src: 'swoosh-quick', vol: 0.35 }] },
  { id: 'br-s2', beats: B.s2, render: () => <Scene3D k={0} off={OFF[0]} />, sfx: [{ at: 2, src: 'sweep-fast', vol: 0.3 }] },
  { id: 'br-s3', beats: B.s3, render: () => <Scene3D k={1} off={OFF[1]} />, sfx: [{ at: 2, src: 'air-woosh-quick', vol: 0.3 }] },
  { id: 'br-s4', beats: B.s4, render: () => <Scene3D k={2} off={OFF[2]} />, sfx: [{ at: 2, src: 'sweep-fast', vol: 0.3 }] },
  { id: 'br-s5', beats: B.s5, render: () => <Scene3D k={3} off={OFF[3]} />, sfx: [{ at: 2, src: 'air-woosh-quick', vol: 0.3 }, { at: 102, src: 'riser-cine', vol: 0.25 }] },
  { id: 'br-q6', beats: B.q6, render: (D) => <QuadReel conf={Q6} D={D} />, sfx: [{ at: 30, src: 'transition-snap', vol: 0.35 }, { at: 58, src: 'hit-weak', vol: 0.3 }, { at: 100, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 'br-q7', beats: B.q7, render: (D) => <QuadReel conf={Q7} D={D} />, sfx: [{ at: 30, src: 'transition-snap', vol: 0.35 }, { at: 58, src: 'hit-weak', vol: 0.3 }, { at: 100, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 'br-q8', beats: B.q8, render: (D) => <QuadReel conf={Q8} D={D} />, sfx: [{ at: 30, src: 'transition-snap', vol: 0.35 }, { at: 58, src: 'hit-weak', vol: 0.3 }, { at: 100, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 'br-result', beats: B.result, render: (D) => <ResultReel D={D} />, sfx: [{ at: 25, src: 'click-camera', vol: 0.4 }, { at: 35, src: 'click-camera', vol: 0.4 }, { at: 45, src: 'click-camera', vol: 0.4 }, { at: 55, src: 'swoosh-quick', vol: 0.4 }, { at: 62, src: 'sparkle', vol: 0.3 }] },
  { id: 'br-close', beats: B.close, render: (D) => <OutroReel D={D} />, sfx: [{ at: 0, src: 'riser-cine', vol: 0.3 }, { at: 42, src: 'impact-cine-big', vol: 0.4 }, { at: 62, src: 'sparkle', vol: 0.35 }] },
];
