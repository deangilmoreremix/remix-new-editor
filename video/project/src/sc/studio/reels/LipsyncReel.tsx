import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { OpenTitle, openSfx } from './lipsync/Open';
import { GlassPill, pillSfx } from './lipsync/Pill';
import { StreamResponse, streamSfx } from './lipsync/Stream';
import { RadialRipple, rippleSfx } from './lipsync/Ripple';
import { ResultSpectrum, ResultPlayer, resultASfx, resultBSfx } from './lipsync/Result';
import { LineCarry, outroSfx } from './lipsync/Outro';

// pill windows (source px of the 1440x900 screenshot): the typed line of each step
const OVERVIEW_PILL = { x: 96, y: 140, w: 604, h: 85 };   // studio title + subtitle in the banner
const INPUT_PILL = { x: 96, y: 312, w: 424, h: 128 };      // input toggle + media buttons row

const B = [10, 8, 8, 8, 9, 9, 10, 10, 10, 10, 11];
export const LIPSYNC_ITEMS: StudioItem[] = [
  { id: 'open', beats: B[0], render: () => <OpenTitle />, sfx: openSfx() },
  { id: 's1', beats: B[1], render: () => <GlassPill i={0} region={OVERVIEW_PILL} />, sfx: pillSfx() },
  { id: 's2', beats: B[2], render: () => <GlassPill i={1} region={INPUT_PILL} />, sfx: pillSfx() },
  { id: 's3', beats: B[3], render: () => <GlassPill i={2} region={INPUT_PILL} />, sfx: pillSfx() },
  { id: 's4', beats: B[4], render: () => <StreamResponse i={3} />, sfx: streamSfx() },
  { id: 's5', beats: B[5], render: () => <StreamResponse i={4} />, sfx: streamSfx() },
  { id: 's6', beats: B[6], render: () => <RadialRipple i={5} v={0} />, sfx: rippleSfx() },
  { id: 's7', beats: B[7], render: () => <RadialRipple i={6} v={1} />, sfx: rippleSfx() },
  { id: 'result-a', beats: B[8], render: () => <ResultSpectrum startBeat={B.slice(0, 8).reduce((a, b) => a + b, 0)} />, sfx: resultASfx() },
  { id: 'result-b', beats: B[9], render: () => <ResultPlayer />, sfx: resultBSfx() },
  { id: 'close', beats: B[10], render: () => <LineCarry />, sfx: outroSfx() },
];
export const LIPSYNC_BEATS = LIPSYNC_ITEMS.reduce((a, i) => a + i.beats, 0);
