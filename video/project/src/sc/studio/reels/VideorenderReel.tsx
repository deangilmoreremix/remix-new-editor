import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { studioById } from '../data';
import { OpenPump, openSfx } from './videorender/Open';
import { PRESET_ITEMS, Vsg, cols, rows } from './videorender/Vsg';
import { CHOOSING, Fan, PUBLISH, QUEUE } from './videorender/Fan';
import { ResultThumb, thumbSfx } from './videorender/Thumb';
import { OrbitClose, orbitSfx } from './videorender/Orbit';
import { stepOf } from './videorender/common';

const RES = studioById('videorender').results;
const FULL: [number, number, number, number] = [0, 0, 1440, 900];
const vsgSfx = [{ at: 8, src: 'swoosh-quick', vol: 0.22 }, { at: 84, src: 'sparkle-touch', vol: 0.2 }];
const fanSfx = [{ at: 4, src: 'transition-soft', vol: 0.22 }, { at: 70, src: 'sweep-short', vol: 0.2 }, { at: 106, src: 'sparkle-touch', vol: 0.2 }];
const PORTRAIT = [170, 225, 280, 335, 390, 445, 500, 540].map((y): [number, number] => [62, y]);

export const VIDEORENDER_ITEMS: StudioItem[] = [
  { id: 'open', beats: 8, render: () => <OpenPump />, sfx: openSfx() },
  { id: 's1', beats: 10, render: () => <Vsg i={0} file={stepOf(0).file} mode="cols" items={cols(16)} />, sfx: vsgSfx },
  { id: 's2', beats: 10, render: () => <Fan i={1} file={stepOf(1).file} dir="right" crops={CHOOSING} end={FULL} endK={1.2} />, sfx: fanSfx },
  { id: 's3', beats: 10, render: () => <Vsg i={2} file={stepOf(2).file} mode="rows" items={rows(12)} />, sfx: vsgSfx },
  { id: 's4', beats: 10, render: () => <Fan i={3} file={stepOf(3).file} dir="top" crops={PORTRAIT} cw={360} ch={480} cropW={270} cropH={360} end={[62, 170, 818, 730]} endK={1.4} />, sfx: fanSfx },
  { id: 's5', beats: 10, render: () => <Vsg i={4} file={stepOf(4).file} mode="items" items={PRESET_ITEMS} base />, sfx: vsgSfx },
  { id: 's6', beats: 10, render: () => <Fan i={5} file={stepOf(5).file} dir="left" crops={QUEUE} end={FULL} endK={1.2} />, sfx: fanSfx },
  { id: 's7', beats: 10, render: () => <Vsg i={6} file={stepOf(6).file} mode="cols" items={cols(16, true)} />, sfx: vsgSfx },
  { id: 's8', beats: 10, render: () => <Fan i={7} file={stepOf(7).file} dir="top" crops={PUBLISH} end={FULL} endK={1.2} />, sfx: fanSfx },
  { id: 'result', beats: 16, render: () => <ResultThumb a={RES[0]} b={RES[1]} />, sfx: thumbSfx() },
  { id: 'close', beats: 10, render: () => <OrbitClose />, sfx: orbitSfx() },
];
export const VIDEORENDER_BEATS = VIDEORENDER_ITEMS.reduce((a, i) => a + i.beats, 0);
