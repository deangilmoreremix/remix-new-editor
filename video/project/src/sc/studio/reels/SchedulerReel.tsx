// Smart Video Scheduler reel. Open letterspace-materialize | process: trailer-grammar-moves (fresh: A bumper, B cadence, C smash-cut) +
// type-and-filter (grid-of-real-crops variant), 2 chapters per step | result impact-feedback (hit-counter without numerals + anime-impact) | close edit-hook-moves.
import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { studioById } from '../data';
import { Open } from './scheduler/Open';
import { Bumper } from './scheduler/Bumper';
import { Cadence } from './scheduler/Cadence';
import { Smash } from './scheduler/Smash';
import { Filter, type Region } from './scheduler/Filter';
import { Hit, Anime } from './scheduler/Result';
import { Close } from './scheduler/Close';

const ST = studioById('scheduler');
const L = ST.steps.map((s) => s.label);
const GRID: Region[] = [[0, 60, 300], [0, 0, 420], [84, 128, 420], [544, 235, 420], [1100, 0, 340], [0, 330, 300]];

export const SCHEDULER_ITEMS: StudioItem[] = [
  { id: 'open', beats: 8, render: () => <Open />, sfx: [{ at: 16, src: 'riser-cine', vol: 0.3, dur: 52 }, { at: 68, src: 'sparkle', vol: 0.3 }] },
  // 1 Open the studio
  { id: 's1a', beats: 10, render: () => <Bumper file="overview" n={1} label={L[0]} crops={[[700, 380, 1.5], [330, 260, 1.75], [754, 330, 1.85]]} />, sfx: [{ at: 0, src: 'hit-weak', vol: 0.4 }, { at: 9, src: 'hit-weak', vol: 0.4 }, { at: 18, src: 'hit-weak', vol: 0.45 }, { at: 33, src: 'impact-cine-big', vol: 0.35 }] },
  { id: 's1b', beats: 10, render: () => <Filter file="overview" n={1} label={L[0]} regions={GRID} ti={1} detail={[720, 450, 1.333]} />, sfx: [{ at: 16, src: 'keyboard', vol: 0.5, dur: 45 }, { at: 90, src: 'swoosh-quick', vol: 0.35 }, { at: 106, src: 'click-camera', vol: 0.5 }] },
  // 2 Calendar tab
  { id: 's2a', beats: 10, render: () => <Cadence file="calendar-tab" n={2} label={L[1]} words={['Calendar', 'Schedule', 'Analytics']} crops={[[700, 330, 1.45], [560, 300, 1.8], [754, 330, 1.75]]} />, sfx: [{ at: 14, src: 'transition-snap', vol: 0.4 }, { at: 34, src: 'transition-snap', vol: 0.4 }, { at: 52, src: 'transition-snap', vol: 0.45 }] },
  { id: 's2b', beats: 9, render: () => <Smash file="calendar-tab" n={2} label={L[1]} regions={[[60, 60], [520, 220], [0, 300], [960, 0], [0, 600]]} />, sfx: [{ at: 0, src: 'riser-cine', vol: 0.4, dur: 44 }, { at: 44, src: 'impact-cine-big', vol: 0.5 }] },
  // 3 Schedule tab
  { id: 's3a', beats: 10, render: () => <Bumper file="schedule-tab" n={3} label={L[2]} crops={[[420, 300, 1.55], [780, 300, 1.75], [754, 340, 1.85]]} />, sfx: [{ at: 0, src: 'hit-weak', vol: 0.4 }, { at: 9, src: 'hit-weak', vol: 0.4 }, { at: 18, src: 'hit-weak', vol: 0.45 }, { at: 33, src: 'impact-cine-big', vol: 0.35 }] },
  { id: 's3b', beats: 10, render: () => <Filter file="schedule-tab" n={3} label={L[2]} regions={GRID} ti={3} detail={[700, 330, 1.6]} />, sfx: [{ at: 16, src: 'keyboard', vol: 0.5, dur: 36 }, { at: 82, src: 'swoosh-quick', vol: 0.35 }, { at: 98, src: 'click-camera', vol: 0.5 }] },
  // 4 Analytics tab
  { id: 's4a', beats: 10, render: () => <Cadence file="analytics-tab" n={4} label={L[3]} words={['Smart Video\nScheduler', 'Analytics', 'smartvid.app']} crops={[[800, 300, 1.5], [700, 300, 1.85], [500, 330, 1.7]]} />, sfx: [{ at: 14, src: 'transition-snap', vol: 0.4 }, { at: 34, src: 'transition-snap', vol: 0.4 }, { at: 52, src: 'transition-snap', vol: 0.45 }] },
  { id: 's4b', beats: 9, render: () => <Smash file="analytics-tab" n={4} label={L[3]} regions={[[520, 220], [960, 0], [60, 60], [0, 300], [300, 500]]} />, sfx: [{ at: 0, src: 'riser-cine', vol: 0.4, dur: 44 }, { at: 44, src: 'impact-cine-big', vol: 0.5 }] },
  // result: final step screenshot only
  { id: 'res1', beats: 8, render: () => <Hit />, sfx: [{ at: 22, src: 'hit-weak', vol: 0.5 }, { at: 54, src: 'hit-weak', vol: 0.55 }, { at: 86, src: 'impact-cine-big', vol: 0.5 }] },
  { id: 'res2', beats: 6, render: () => <Anime />, sfx: [{ at: 14, src: 'sweep-fast', vol: 0.4 }, { at: 20, src: 'impact-cine-big', vol: 0.6 }] },
  { id: 'close', beats: 10, render: () => <Close />, sfx: [{ at: 30, src: 'sparkle', vol: 0.3 }, { at: 70, src: 'click-camera', vol: 0.4 }] },
];
export const SCHEDULER_BEATS = SCHEDULER_ITEMS.reduce((a, b) => a + b.beats, 0);
