// Video Tools "full process" reel. type-entrance-moves A (open, step 1) / svg-shape-morph fresh (steps 2, 4, 6) /
// cursor-flyover route variant (steps 3, 5, 7) / card-flock-tumble (result) / cel-flash-stomp (close).
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './videotools/Open';
import { Morph } from './videotools/Morph';
import { Route } from './videotools/Route';
import { Flock, ClipBeside } from './videotools/Result';
import { Close } from './videotools/Close';
import { STEPS } from './videotools/common';

const F = (i: number) => STEPS[i].file;
const click = (ats: number[]) => ats.map((at) => ({ at, src: 'click-camera', vol: 0.3 }));

export const VIDEOTOOLS_ITEMS: StudioItem[] = [
  { id: 'vt-open', beats: 9, render: () => <Open />, sfx: [{ at: 18, src: 'keyboard', vol: 0.25, dur: 70 }, { at: 100, src: 'sparkle-touch', vol: 0.25 }] },
  { id: 'vt-s2', beats: 11, render: () => <Morph file={F(1)} n={2} cx={893} cy={190} k={1.0} />, sfx: [{ at: 14, src: 'swoosh-quick', vol: 0.3 }, { at: 78, src: 'sparkle', vol: 0.25 }] },
  { id: 'vt-s3', beats: 12, render: () => <Route file={F(2)} n={3} stops={[[664, 81], [754, 368], [415, 480], [1063, 575]]} />, sfx: click([58, 94, 130, 164]) },
  { id: 'vt-s4', beats: 11, render: () => <Morph file={F(3)} n={4} cx={754} cy={300} k={1.15} />, sfx: [{ at: 14, src: 'swoosh-quick', vol: 0.3 }, { at: 78, src: 'sparkle', vol: 0.25 }] },
  { id: 'vt-s5', beats: 12, render: () => <Route file={F(4)} n={5} stops={[[729, 81], [190, 240], [700, 575], [1063, 575]]} />, sfx: click([58, 94, 130, 164]) },
  { id: 'vt-s6', beats: 11, render: () => <Morph file={F(5)} n={6} cx={800} cy={190} k={1.15} />, sfx: [{ at: 14, src: 'swoosh-quick', vol: 0.3 }, { at: 78, src: 'sparkle', vol: 0.25 }] },
  { id: 'vt-s7', beats: 12, render: () => <Route file={F(6)} n={7} stops={[[818, 81], [754, 368], [252, 768], [1063, 575]]} />, sfx: click([58, 94, 130, 164]) },
  { id: 'vt-res1', beats: 9, render: () => <Flock />, sfx: [{ at: 8, src: 'air-woosh-quick', vol: 0.3 }, { at: 62, src: 'sweep-fast', vol: 0.3 }, { at: 84, src: 'impact-cine-big', vol: 0.35 }] },
  { id: 'vt-res2', beats: 7, render: () => <ClipBeside />, sfx: [{ at: 2, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 'vt-close', beats: 8, render: () => <Close />, sfx: [{ at: 6, src: 'hit-weak', vol: 0.35 }, { at: 36, src: 'hit-weak', vol: 0.35 }, { at: 66, src: 'impact-cine-big', vol: 0.4 }] },
];
export const VIDEOTOOLS_BEATS = VIDEOTOOLS_ITEMS.reduce((a, i) => a + i.beats, 0);
