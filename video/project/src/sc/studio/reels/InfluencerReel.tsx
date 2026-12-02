import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './influencer/Open';

export const INFLUENCER_ITEMS: StudioItem[] = [
  { id: 'open', beats: 10, render: () => <Open />, sfx: [{ at: 8, src: 'transition-soft', vol: 0.5 }, { at: 98, src: 'sweep-fast', vol: 0.45 }] },
];
export const INFLUENCER_BEATS = INFLUENCER_ITEMS.reduce((a, i) => a + i.beats, 0);
