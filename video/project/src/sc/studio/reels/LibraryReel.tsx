import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { Open, OPEN_LAND } from './library/Open';
import { Scan, TG_OVERVIEW, TG_QUICK, TG_SEARCH, scanFireFrames, type Target } from './library/Scan';
import { Plane2D, PLANE_FRAMES, type PlaneCfg } from './library/Plane';
import { Result, RESULT_FRAMES } from './library/Result';
import { Close, CLOSE_LAND } from './library/Close';
import { stepOf } from './library/common';

// plane chapters: take-off points are the lime-highlighted controls (css px on the 1440x900 screenshot)
const PLANE_FILTERS: PlaneCfg = { a: 1, b: 2, from: [756, 292] };
const PLANE_PREVIEW: PlaneCfg = { a: 3, b: 4, from: [827, 603] }; // Download button
const PLANE_UPLOADS: PlaneCfg = { a: 5, b: 5, from: [493, 291], startCenter: [560, 380], startZoom: 1.5, pillBAt: null };

const scanSfx = (t: Target[]) => [{ at: 8, src: 'sweep-short', vol: 0.3, dur: 70 }, ...scanFireFrames(t).map((at) => ({ at, src: 'click-camera', vol: 0.18 }))];
const planeSfx = () => [{ at: PLANE_FRAMES.CLICK, src: 'sparkle-touch', vol: 0.25 }, { at: PLANE_FRAMES.FLY[0], src: 'swoosh-quick', vol: 0.35 }, { at: PLANE_FRAMES.TAKEOVER[0], src: 'air-woosh-quick', vol: 0.3 }];

void stepOf;
export const LIBRARY_ITEMS: StudioItem[] = [
  { id: 'open', beats: 9, render: () => <Open />, sfx: [{ at: 10, src: 'riser-cine', vol: 0.22, dur: 80 }, { at: OPEN_LAND, src: 'impact-cine-big', vol: 0.42, dur: 45 }] },
  { id: 's1', beats: 10, render: () => <Scan step={0} file={stepOf(0).file} targets={TG_OVERVIEW} />, sfx: scanSfx(TG_OVERVIEW) },
  { id: 's2', beats: 10, render: () => <Plane2D cfg={PLANE_FILTERS} />, sfx: planeSfx() },
  { id: 's3', beats: 10, render: () => <Scan step={2} file={stepOf(2).file} targets={TG_SEARCH} continuing />, sfx: scanSfx(TG_SEARCH) },
  { id: 's4', beats: 10, render: () => <Plane2D cfg={PLANE_PREVIEW} />, sfx: planeSfx() },
  { id: 's5', beats: 10, render: () => <Scan step={4} file={stepOf(4).file} targets={TG_QUICK} continuing />, sfx: scanSfx(TG_QUICK) },
  { id: 's6', beats: 10, render: () => <Plane2D cfg={PLANE_UPLOADS} />, sfx: planeSfx() },
  { id: 'result', beats: 13, render: () => <Result />, sfx: [{ at: 8, src: 'sweep-fast', vol: 0.3 }, { at: RESULT_FRAMES.FLIGHT[0], src: 'riser-cine', vol: 0.2, dur: 55 }, { at: RESULT_FRAMES.CARD_OUT[0], src: 'impact-cine-big', vol: 0.4, dur: 45 }, { at: RESULT_FRAMES.TEXT_T0, src: 'sparkle', vol: 0.25 }] },
  { id: 'close', beats: 10, render: () => <Close />, sfx: CLOSE_LAND.map((at, i) => ({ at, src: i === 2 ? 'impact-cine-big' : 'hit-weak', vol: i === 2 ? 0.4 : 0.35 })) },
];
export const LIBRARY_BEATS = LIBRARY_ITEMS.reduce((a, i) => a + i.beats, 0);
