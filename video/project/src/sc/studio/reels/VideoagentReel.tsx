import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { OpenTitle, OPEN_START, OPEN_DUR } from './videoagent/Open';
import { PaletteAgent, PaletteSettings, PaletteSaved, paletteAgentSfx, paletteSettingsSfx, paletteSavedSfx } from './videoagent/Palette';
import { DescribeTF, TuneTF, describeSfx, tuneSfx } from './videoagent/TypeFilter';
import { CursorAttach, KeycapRender, cursorSfx, keycapSfx } from './videoagent/Trigger';
import { ResultA, ResultB, resultSfxA } from './videoagent/Result';
import { CloseTitle, CLOSE_UNDERLINE } from './videoagent/Close';
import { studioById } from '../data';

const RES = studioById('videoagent').results;

export const VIDEOAGENT_ITEMS: StudioItem[] = [
  { id: 'open', beats: 8, render: () => <OpenTitle />, sfx: [{ at: OPEN_START - 2, src: 'riser-cine', vol: 0.2, dur: 56 }, { at: OPEN_START + OPEN_DUR, src: 'sparkle', vol: 0.3 }] },
  { id: 's1', beats: 9, render: () => <PaletteAgent i={0} />, sfx: paletteAgentSfx() },
  { id: 's2', beats: 9, render: () => <DescribeTF i={1} />, sfx: describeSfx() },
  { id: 's3', beats: 9, render: () => <CursorAttach i={2} />, sfx: cursorSfx() },
  { id: 's4', beats: 9, render: () => <PaletteSettings i={3} />, sfx: paletteSettingsSfx() },
  { id: 's5', beats: 9, render: () => <TuneTF i={4} />, sfx: tuneSfx() },
  { id: 's6', beats: 9, render: () => <KeycapRender i={5} />, sfx: keycapSfx() },
  { id: 's7', beats: 9, render: () => <PaletteSaved i={6} />, sfx: paletteSavedSfx() },
  { id: 'result-a', beats: 16, render: () => <ResultA clip={RES[0]} />, sfx: resultSfxA() },
  { id: 'result-b', beats: 10, render: () => <ResultB clip={RES[1]} />, sfx: [{ at: 0, src: 'transition-soft', vol: 0.3 }] },
  { id: 'close', beats: 8, render: () => <CloseTitle />, sfx: [{ at: CLOSE_UNDERLINE, src: 'swoosh-quick', vol: 0.3 }, { at: 56, src: 'sparkle-touch', vol: 0.25 }] },
];
export const VIDEOAGENT_BEATS = VIDEOAGENT_ITEMS.reduce((a, i) => a + i.beats, 0);
