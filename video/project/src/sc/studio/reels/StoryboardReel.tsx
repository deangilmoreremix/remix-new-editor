import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { OpenTitle, OPEN_LAND } from './storyboard/Open';
import { TimelineTravel, timelineSfx } from './storyboard/Timeline';
import { ListReveal, listSfx } from './storyboard/List';
import { PanelA, PanelB, PanelC, panelASfx, panelBSfx, panelCSfx } from './storyboard/Panels';
import { ResultA, ResultB, resultSfxA, resultSfxB } from './storyboard/Result';
import { UiStripAway, outroSfx } from './storyboard/Outro';

// crops [x, y, windowWidth] on the 1440x900 screenshot, in the order the camera passes them (the 4th tick is the whole page)
const OVERVIEW_CROPS: [number, number, number][] = [[0, 580, 450], [96, 70, 780], [96, 380, 720]];
const CARDS_CUTS = [110, 170, 343, 502, 730, 830, 900]; // frame-cards (starts at 110: the top toolbar of this screenshot still shows a model name)
const PAGE_CUTS = [0, 52, 272, 352, 449, 545, 900]; // generate-all (and the other scrolled pages)
const DESCRIBE_CROPS: [number, number, number][] = [[96, 70, 780], [120, 380, 600], [96, 480, 600]];

export const STORYBOARD_ITEMS: StudioItem[] = [
  { id: 'open', beats: 9, render: () => <OpenTitle />, sfx: [{ at: 14, src: 'riser-cine', vol: 0.22, dur: 80 }, { at: OPEN_LAND, src: 'impact-cine-big', vol: 0.42, dur: 45 }] },
  { id: 's1', beats: 10, render: () => <TimelineTravel i={0} crops={OVERVIEW_CROPS} />, sfx: timelineSfx() },
  { id: 's2', beats: 10, render: () => <TimelineTravel i={1} crops={DESCRIBE_CROPS} />, sfx: timelineSfx() },
  { id: 's3', beats: 9, render: () => <ListReveal i={2} cuts={CARDS_CUTS} />, sfx: listSfx() },
  { id: 's4', beats: 9, render: () => <ListReveal i={3} cuts={PAGE_CUTS} />, sfx: listSfx() },
  { id: 's5', beats: 9, render: () => <PanelC i={4} />, sfx: panelCSfx() },
  { id: 's6', beats: 9, render: () => <PanelB i={5} />, sfx: panelBSfx() },
  { id: 's7', beats: 9, render: () => <PanelA i={6} />, sfx: panelASfx() },
  { id: 'result-a', beats: 9, render: () => <ResultB />, sfx: resultSfxB() },
  { id: 'result-b', beats: 7, render: () => <ResultA />, sfx: resultSfxA() },
  { id: 'close', beats: 10, render: () => <UiStripAway />, sfx: outroSfx() },
];
export const STORYBOARD_BEATS = STORYBOARD_ITEMS.reduce((a, i) => a + i.beats, 0);
