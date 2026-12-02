import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './influencer/Open';
import { Deck } from './influencer/Deck';

export const INFLUENCER_ITEMS: StudioItem[] = [
  { id: 'open', beats: 10, render: () => <Open />, sfx: [{ at: 8, src: 'transition-soft', vol: 0.5 }, { at: 98, src: 'sweep-fast', vol: 0.45 }] },
  { id: 's1', beats: 9, render: () => <Deck n={1} />, sfx: [{ at: 14, src: 'air-woosh-quick', vol: 0.45 }, { at: 40, src: 'sweep-fast', vol: 0.4 }, { at: 104, src: 'hit-weak', vol: 0.45 }] },
  { id: 's2', beats: 9, render: () => <Deck n={2} colMajor pile={{ x: 40, y: 780 }} />, sfx: [{ at: 14, src: 'swoosh-quick', vol: 0.45 }, { at: 40, src: 'sweep-short', vol: 0.4 }, { at: 104, src: 'hit-weak', vol: 0.45 }] },
];
export const INFLUENCER_BEATS = INFLUENCER_ITEMS.reduce((a, i) => a + i.beats, 0);
