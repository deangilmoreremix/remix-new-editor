import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './influencer/Open';
import { Deck } from './influencer/Deck';
import { Chip, CHIP3, CHIP4 } from './influencer/Chip';
import { Doc, DOC5, DOC6, DOC7 } from './influencer/Doc';
import { Result } from './influencer/Result';
import { Close } from './influencer/Close';

export const INFLUENCER_ITEMS: StudioItem[] = [
  { id: 'open', beats: 10, render: () => <Open />, sfx: [{ at: 8, src: 'transition-soft', vol: 0.5 }, { at: 98, src: 'sweep-fast', vol: 0.45 }] },
  { id: 's1', beats: 9, render: () => <Deck n={1} />, sfx: [{ at: 14, src: 'air-woosh-quick', vol: 0.45 }, { at: 40, src: 'sweep-fast', vol: 0.4 }, { at: 104, src: 'hit-weak', vol: 0.45 }] },
  { id: 's2', beats: 9, render: () => <Deck n={2} colMajor pile={{ x: 40, y: 780 }} />, sfx: [{ at: 14, src: 'swoosh-quick', vol: 0.45 }, { at: 40, src: 'sweep-short', vol: 0.4 }, { at: 104, src: 'hit-weak', vol: 0.45 }] },
  { id: 's3', beats: 10, render: () => <Chip cfg={CHIP3} />, sfx: [{ at: 10, src: 'sparkle-touch', vol: 0.35 }, { at: 66, src: 'click-camera', vol: 0.5 }] },
  { id: 's4', beats: 10, render: () => <Chip cfg={CHIP4} />, sfx: [{ at: 10, src: 'sparkle-touch', vol: 0.35 }, { at: 66, src: 'click-camera', vol: 0.5 }] },
  { id: 's5', beats: 11, render: () => <Doc cfg={DOC5} />, sfx: [{ at: 14, src: 'sweep-short', vol: 0.35 }, { at: 47, src: 'sparkle-touch', vol: 0.3 }, { at: 124, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 's6', beats: 11, render: () => <Doc cfg={DOC6} />, sfx: [{ at: 14, src: 'sweep-short', vol: 0.35 }, { at: 47, src: 'sparkle-touch', vol: 0.3 }, { at: 124, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 's7', beats: 11, render: () => <Doc cfg={DOC7} />, sfx: [{ at: 14, src: 'sweep-short', vol: 0.35 }, { at: 47, src: 'sparkle-touch', vol: 0.3 }, { at: 124, src: 'sparkle', vol: 0.3 }] },
  { id: 'result', beats: 12, render: () => <Result />, sfx: [{ at: 4, src: 'riser-cine', vol: 0.3 }, { at: 65, src: 'sparkle', vol: 0.4 }, { at: 100, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 'close', beats: 10, render: () => <Close />, sfx: [{ at: 36, src: 'air-woosh-quick', vol: 0.45 }, { at: 48, src: 'hit-weak', vol: 0.5 }, { at: 70, src: 'sparkle', vol: 0.35 }] },
];
export const INFLUENCER_BEATS = INFLUENCER_ITEMS.reduce((a, i) => a + i.beats, 0);
