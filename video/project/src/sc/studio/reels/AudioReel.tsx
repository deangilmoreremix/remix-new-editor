import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { OpenTitle, openSfx } from './audio/Open';
import { CFG_HISTORY, CFG_OVERVIEW, CFG_PROMPT, CFG_VOICE, CFG_WAVE, SkeletonReveal } from './audio/Skel';
import { CUR_DURATION, CUR_STYLE, CUR_UPLOAD, CursorClick, cursorSfx } from './audio/Cursor';
import { ResultChip, resultSfx } from './audio/Result';
import { CloseLine, closeSfx } from './audio/Close';
import { studioById } from '../data';

const RES = studioById('audio').results;
const skelSfx = (d: boolean) => (d ? [{ at: 24, src: 'transition-snap', vol: 0.35 }, { at: 70, src: 'sparkle-touch', vol: 0.2 }] : [{ at: 2, src: 'transition-soft', vol: 0.25 }, { at: 60, src: 'sparkle-touch', vol: 0.18 }]);

export const AUDIO_ITEMS: StudioItem[] = [
  { id: 'open', beats: 6, render: () => <OpenTitle />, sfx: openSfx() },
  { id: 's1', beats: 9, render: () => <SkeletonReveal i={0} cfg={CFG_OVERVIEW} />, sfx: skelSfx(true) },
  { id: 's2', beats: 9, render: () => <SkeletonReveal i={1} cfg={CFG_PROMPT} />, sfx: skelSfx(false) },
  { id: 's3', beats: 9, render: () => <CursorClick i={2} cfg={CUR_STYLE} />, sfx: cursorSfx() },
  { id: 's4', beats: 9, render: () => <SkeletonReveal i={3} cfg={CFG_VOICE} />, sfx: skelSfx(false) },
  { id: 's5', beats: 9, render: () => <CursorClick i={4} cfg={CUR_DURATION} />, sfx: cursorSfx() },
  { id: 's6', beats: 9, render: () => <CursorClick i={5} cfg={CUR_UPLOAD} />, sfx: cursorSfx() },
  { id: 's7', beats: 9, render: () => <SkeletonReveal i={6} cfg={CFG_WAVE} />, sfx: skelSfx(false) },
  { id: 's8', beats: 9, render: () => <SkeletonReveal i={7} cfg={CFG_HISTORY} />, sfx: skelSfx(false) },
  { id: 'result', beats: 14, render: () => <ResultChip a={RES[0]} b={RES[1]} />, sfx: resultSfx() },
  { id: 'close', beats: 10, render: () => <CloseLine />, sfx: closeSfx() },
];
export const AUDIO_BEATS = AUDIO_ITEMS.reduce((a, i) => a + i.beats, 0);
