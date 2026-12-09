// Content Library reel. Fresh protagonist: shot-transitions (F mask-wipe, B dark tunnel, C focus handoff, E whip brake, F portal-wipe V2 as the chapter seams).
// Reused: panel-grid-moves (C mirrored comic split on the preview, B reflow of six real toolbar crops, A recap-wall mosaic of every step page).
// Open text-as-mask, result hashtag-to-pill-materialize, close neon-frame-orbit-drop.
import React from 'react';
import { beatF } from '../../beat';
import type { StudioItem } from '../StudioFilm';
import { Open, openSfx } from './contentlib/Open';
import { Ch1, ch1Sfx } from './contentlib/Ch1';
import { Ch2, ch2Sfx } from './contentlib/Ch2';
import { Ch3, ch3Sfx } from './contentlib/Ch3';
import { Ch4, ch4Sfx } from './contentlib/Ch4';
import { Ch5, ch5Sfx } from './contentlib/Ch5';
import { Ch6, ch6Sfx } from './contentlib/Ch6';
import { Result, resultSfx } from './contentlib/Result';
import { Close, closeSfx } from './contentlib/Close';

const D = (beats: number, from: number) => beatF(from + beats) - beatF(from);
const B = [11, 11, 12, 12, 11, 10, 12, 9, 9];
const at = (i: number) => B.slice(0, i).reduce((a, b) => a + b, 0);

export const CONTENTLIB_ITEMS: StudioItem[] = [
  { id: 'open', beats: B[0], render: () => <Open />, sfx: openSfx() },
  { id: 'c1', beats: B[1], render: (d) => <Ch1 D={d} />, sfx: ch1Sfx(D(B[1], at(1))) },
  { id: 'c2', beats: B[2], render: (d) => <Ch2 D={d} />, sfx: ch2Sfx(D(B[2], at(2))) },
  { id: 'c3', beats: B[3], render: (d) => <Ch3 D={d} />, sfx: ch3Sfx(D(B[3], at(3))) },
  { id: 'c4', beats: B[4], render: (d) => <Ch4 D={d} />, sfx: ch4Sfx(D(B[4], at(4))) },
  { id: 'c5', beats: B[5], render: (d) => <Ch5 D={d} />, sfx: ch5Sfx(D(B[5], at(5))) },
  { id: 'c6', beats: B[6], render: () => <Ch6 />, sfx: ch6Sfx() },
  { id: 'result', beats: B[7], render: () => <Result />, sfx: resultSfx() },
  { id: 'close', beats: B[8], render: (d) => <Close D={d} />, sfx: closeSfx() },
];
export const CONTENTLIB_BEATS = CONTENTLIB_ITEMS.reduce((a, i) => a + i.beats, 0);
