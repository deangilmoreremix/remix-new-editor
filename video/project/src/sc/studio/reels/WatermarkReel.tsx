// Video Watermark Remover reel. Recipes: typing-code-block (open), dashboard-glow-highlight-pill (fresh protagonist: steps 1-5, real screenshot as the "dashboard", a real crop as the popup),
// list-reveal (steps 2-5, variant: hand-picked card crops as a right-hand column over a dimmed drifting screenshot), card-flip-reveal (result, final step screenshot only: no result clips),
// grain-dissolve (close). Steps in order: 1 Open the studio, 2 How it works steps, 3 Ai video watermark remover card, 4 Ai video object remover and logo remover cards,
// 5 Removing a watermark in video studio, then Result, then close.
import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { TypeOpen } from './watermark/Type';
import { Glow } from './watermark/Glow';
import { ListStack } from './watermark/List';
import { Flip } from './watermark/Flip';
import { Close } from './watermark/Close';
import { stepFile } from './watermark/common';

const sfxGlow = [{ at: 30, src: 'sweep-short', vol: 0.35 }, { at: 56, src: 'sparkle-touch', vol: 0.35 }];
const sfxList = [{ at: 8, src: 'swoosh-quick', vol: 0.3 }, { at: 40, src: 'hit-weak', vol: 0.3 }];

export const WATERMARK_ITEMS: StudioItem[] = [
  { id: 'open', beats: 7, render: () => <TypeOpen />, sfx: [{ at: 14, src: 'keyboard', vol: 0.45, dur: 70 }] },
  { id: 's1', beats: 8, render: () => <Glow n={1} popup={{ x: 337, y: 555, w: 1421, h: 355 }} mw={62} />, sfx: sfxGlow },
  { id: 's2a', beats: 7, render: () => <Glow n={2} popup={{ x: 345, y: 478, w: 1405, h: 370 }} mw={60} mcy={52} mirror />, sfx: sfxGlow },
  { id: 's2b', beats: 8, render: () => <ListStack n={2} file={stepFile(2)} k={1.1} gap={16} items={[{ x: 371, y: 225, w: 321, h: 178 }, { x: 715, y: 225, w: 321, h: 178 }, { x: 1059, y: 225, w: 321, h: 178 }, { x: 1403, y: 225, w: 321, h: 178 }]} />, sfx: sfxList },
  { id: 's3a', beats: 7, render: () => <Glow n={3} popup={{ x: 337, y: 655, w: 1421, h: 280 }} mw={64} mcy={54} />, sfx: sfxGlow },
  { id: 's3b', beats: 8, render: () => <ListStack n={3} file={stepFile(3)} k={1.3} gap={34} hi={0} items={[{ x: 365, y: 785, w: 455, h: 125 }, { x: 830, y: 792, w: 440, h: 110 }, { x: 1288, y: 792, w: 440, h: 110 }]} />, sfx: sfxList },
  { id: 's4a', beats: 7, render: () => <Glow n={4} popup={{ x: 337, y: 655, w: 1421, h: 280 }} mw={64} mcy={46} mirror />, sfx: sfxGlow },
  { id: 's4b', beats: 8, render: () => <ListStack n={4} file={stepFile(4)} k={1.2} gap={24} items={[{ x: 371, y: 375, w: 435, h: 208 }, { x: 830, y: 375, w: 435, h: 208 }, { x: 1288, y: 375, w: 435, h: 208 }]} cx={1180} />, sfx: sfxList },
  { id: 's5a', beats: 7, render: () => <Glow n={5} popup={{ x: 128, y: 415, w: 1840, h: 255 }} mw={88} mcy={56} />, sfx: sfxGlow },
  { id: 's5b', beats: 8, render: () => <ListStack n={5} file={stepFile(5)} k={0.78} gap={22} items={[{ x: 128, y: 715, w: 910, h: 122 }, { x: 1055, y: 715, w: 910, h: 122 }, { x: 128, y: 852, w: 910, h: 98 }, { x: 1055, y: 852, w: 910, h: 98 }]} cx={1250} />, sfx: sfxList },
  { id: 'result', beats: 12, render: () => <Flip />, sfx: [{ at: 46, src: 'click-camera', vol: 0.5 }, { at: 56, src: 'click-camera', vol: 0.5 }, { at: 66, src: 'click-camera', vol: 0.5 }] },
  { id: 'close', beats: 8, render: () => <Close />, sfx: [{ at: 20, src: 'riser-cine', vol: 0.4 }, { at: 56, src: 'impact-cine-big', vol: 0.55 }] },
];
export const WATERMARK_BEATS = WATERMARK_ITEMS.reduce((a, i) => a + i.beats, 0);
