import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './asseteditor/Open';
import { Stack, UPLOAD, TABS, SIZE, SWAP } from './asseteditor/Stack';
import { Cube } from './asseteditor/Cube';
import { Tear } from './asseteditor/Tear';
import { Close } from './asseteditor/Close';
import { stepFile } from './asseteditor/common';

export const ASSETEDITOR_ITEMS: StudioItem[] = [
  { id: 'open', beats: 8, render: () => <Open />, sfx: [{ at: 44, src: 'sweep-short', vol: 0.4 }] },
  { id: 's2', beats: 10, render: () => <Stack n={2} file={stepFile(2)} crops={UPLOAD} />, sfx: [{ at: 96, src: 'hit-weak', vol: 0.4 }] },
  { id: 's3', beats: 10, render: () => <Stack n={3} file={stepFile(3)} crops={TABS} mirror />, sfx: [{ at: 96, src: 'hit-weak', vol: 0.4 }] },
  { id: 'cube', beats: 20, render: () => <Cube />, sfx: [{ at: 53, src: 'swoosh-quick', vol: 0.35 }, { at: 126, src: 'swoosh-quick', vol: 0.35 }, { at: 199, src: 'swoosh-quick', vol: 0.35 }] },
  { id: 's8', beats: 10, render: () => <Stack n={8} file={stepFile(8)} crops={SIZE} />, sfx: [{ at: 96, src: 'hit-weak', vol: 0.4 }] },
  { id: 's9', beats: 10, render: () => <Stack n={9} file={stepFile(9)} crops={SWAP} mirror />, sfx: [{ at: 96, src: 'hit-weak', vol: 0.4 }] },
  { id: 'result', beats: 16, render: () => <Tear />, sfx: [{ at: 100, src: 'transition-snap', vol: 0.5 }, { at: 117, src: 'impact-cine-big', vol: 0.4 }] },
  { id: 'close', beats: 11, render: () => <Close />, sfx: [{ at: 22, src: 'click-camera', vol: 0.4 }, { at: 90, src: 'sparkle', vol: 0.3 }] },
];
export const ASSETEDITOR_BEATS = ASSETEDITOR_ITEMS.reduce((a, i) => a + i.beats, 0);
