// Zack D Studio reel. Open orbit-ring-title-open | process: color-block-step-wipe (fresh protagonist, six variants: centre bar, tall bar,
// left curtain, three diagonal corners) + crash-zoom-punch (reused as a rolled punch on a floating framed card, bounce + impact) |
// result autolayout-gap-dial (real clip windows + real crops as the blocks) | close line-carry-transition. Two chapters per step.
import React from 'react';
import type { StudioItem, StudioSfx } from '../StudioFilm';
import { studioById } from '../data';
import { LIME, PAPER } from './zackd/kit';
import { Open } from './zackd/Open';
import { Wipe } from './zackd/Wipe';
import { Crash } from './zackd/Crash';
import { Result } from './zackd/Result';
import { Close } from './zackd/Close';

const L = studioById('zackd').steps.map((s) => s.label);
const sfx = (at: number, src: string, vol: number, dur?: number): StudioSfx => ({ at, src, vol, dur });
const hopsA = (a: number) => [0, 8, 16, 24, 32].map((d) => sfx(a + d, 'hit-weak', 0.3)).concat([sfx(a + 52, 'impact-cine-big', 0.3)]);
const hopsB = (b: number) => [0, 6, 18, 30].map((d) => sfx(b + d, 'hit-weak', 0.32));

export const ZACKD_ITEMS: StudioItem[] = [
  { id: 'open', beats: 8, render: () => <Open />, sfx: [sfx(0, 'riser-cine', 0.28, 36), sfx(42, 'sparkle', 0.3)] },
  // 1 Open the studio
  { id: 's1a', beats: 8, render: () => <Wipe file="overview" n={1} label={L[0]} mode="A" axis="x" color={LIME} base={[720, 270, 1.333]} card={{ x: 118, y: 310, w: 730, h: 140, s: 1.45 }} at={22} />, sfx: hopsA(22) },
  { id: 's1b', beats: 8, render: () => <Crash file="overview" n={1} label={L[0]} mode="bounce" hit={64} target={{ x: 500, y: 415 }} roll={-2.5} />, sfx: [sfx(56, 'swoosh-quick', 0.35), sfx(62, 'impact-cine-big', 0.45)] },
  // 2 Templates
  { id: 's2a', beats: 8, render: () => <Wipe file="templates" n={2} label={L[1]} mode="B" color={PAPER} base={[720, 300, 1.333]} card={{ x: 530, y: 165, w: 330, h: 310, s: 1.9 }} at={30} />, sfx: hopsB(30) },
  { id: 's2b', beats: 8, render: () => <Wipe file="templates" n={2} label={L[1]} mode="A" axis="y" color={LIME} base={[1000, 700, 1.333]} card={{ x: 92, y: 328, w: 640, h: 290, s: 1.5 }} at={22} />, sfx: hopsA(22) },
  // 3 Approve script
  { id: 's3a', beats: 8, render: () => <Crash file="approve-script" n={3} label={L[2]} mode="impact" hit={64} target={{ x: 488, y: 600 }} roll={2.5} />, sfx: [sfx(56, 'swoosh-quick', 0.35), sfx(64, 'hit-weak', 0.6)] },
  { id: 's3b', beats: 8, render: () => <Wipe file="approve-script" n={3} label={L[2]} mode="B" fx fy color={LIME} base={[720, 200, 1.333]} card={{ x: 96, y: 335, w: 790, h: 340, s: 1.3 }} at={30} rot={4} />, sfx: hopsB(30) },
  // 4 Burn captions
  { id: 's4a', beats: 8, render: () => <Wipe file="burn-captions" n={4} label={L[3]} mode="A" axis="left" color={PAPER} base={[720, 450, 1.333]} card={{ x: 240, y: 135, w: 260, h: 440, s: 1.5 }} at={22} />, sfx: hopsA(22) },
  { id: 's4b', beats: 8, render: () => <Wipe file="burn-captions" n={4} label={L[3]} mode="B" fx color={LIME} base={[1000, 500, 1.333]} card={{ x: 715, y: 395, w: 660, h: 270, s: 1.4 }} at={30} />, sfx: hopsB(30) },
  // 5 Pipeline button
  { id: 's5a', beats: 8, render: () => <Wipe file="pipeline-button" n={5} label={L[4]} mode="A" axis="x" color={PAPER} base={[1000, 220, 1.333]} card={{ x: 100, y: 95, w: 1300, h: 150, s: 1.3 }} at={22} />, sfx: hopsA(22) },
  { id: 's5b', beats: 8, render: () => <Wipe file="pipeline-button" n={5} label={L[4]} mode="B" fy color={LIME} base={[500, 600, 1.333]} card={{ x: 530, y: 325, w: 880, h: 290, s: 1.3 }} at={30} />, sfx: hopsB(30) },
  // result
  { id: 'result', beats: 13, render: () => <Result />, sfx: [sfx(22, 'sparkle-touch', 0.35), sfx(76, 'hit-weak', 0.4)] },
  { id: 'close', beats: 11, render: () => <Close />, sfx: [sfx(34, 'sweep-short', 0.35, 60), sfx(112, 'click-camera', 0.45), sfx(124, 'sparkle', 0.3)] },
];
export const ZACKD_BEATS = ZACKD_ITEMS.reduce((a, b) => a + b.beats, 0);
