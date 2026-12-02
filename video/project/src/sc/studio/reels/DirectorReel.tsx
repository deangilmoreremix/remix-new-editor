// Director reel: 94 beats (~46 s). Chapters in step order; every cut lands on a whole beat.
//  open     orbit-ring-title-open                       step 1 Open the studio
//  ch 2,3   fui-hud-moves (A line-unfold, B reticle)    steps 2 Type a command, 3 Pick an agent
//  ch 4,5   scanline-annotate-focus                     steps 4 Quick actions, 5 Browse b-roll
//  ch 6     terminal-3d                                 step 6 Processing
//  result   scan-bracket-sweep                          step 7 Result + both result clips
//  close    neon-triple-marquee
import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { beatF } from '../../beat';
import { STU } from './director/common';
import { OpenReel } from './director/Open';
import { LineUnfold, ReticleLock } from './director/Hud';
import { ScanAnnotate, QUICK_TARGETS, BROLL_TARGETS } from './director/Scan';
import { Terminal3D } from './director/Terminal3D';
import { ResultReel } from './director/Result';
import { CloseReel } from './director/Close';

const B = { open: 10, line: 10, ret: 9, quick: 10, broll: 10, term: 13, result: 20, close: 12 };
export const DIRECTOR_BEATS = Object.values(B).reduce((a, b) => a + b, 0);

export const DIRECTOR_ITEMS: StudioItem[] = [
  { id: 'dir-open', beats: B.open, render: (D) => <OpenReel D={D} />, sfx: [{ at: 2, src: 'sweep-short', vol: 0.3 }, { at: 40, src: 'hit-weak', vol: 0.4 }] },
  { id: 'dir-line', beats: B.line, render: (D) => <LineUnfold step={1} D={D} out0={112} />, sfx: [{ at: 8, src: 'sweep-fast', vol: 0.45 }, { at: 14, src: 'sparkle-touch', vol: 0.35 }, { at: 112, src: 'air-woosh-quick', vol: 0.3 }] },
  { id: 'dir-ret', beats: B.ret, render: () => <ReticleLock step={2} file="ai-agents-panel" target={{ x: 82, y: 250, w: 262, h: 520 }} />, sfx: [{ at: 10, src: 'sweep-short', vol: 0.35 }, { at: 42, src: 'click-camera', vol: 0.5 }] },
  { id: 'dir-quick', beats: B.quick, render: () => <ScanAnnotate step={3} file="quick-actions" targets={QUICK_TARGETS} />, sfx: [{ at: 8, src: 'sweep-short', vol: 0.35 }, { at: 102, src: 'sparkle-touch', vol: 0.35 }] },
  { id: 'dir-broll', beats: B.broll, render: () => <ScanAnnotate step={4} file="browse-b-roll-from-pexels" targets={BROLL_TARGETS} />, sfx: [{ at: 8, src: 'sweep-short', vol: 0.35 }, { at: 102, src: 'sparkle-touch', vol: 0.35 }] },
  { id: 'dir-term', beats: B.term, render: () => <Terminal3D step={5} />, sfx: [{ at: 9, src: 'keyboard', vol: 0.3, dur: 30 }, { at: 54, src: 'swoosh-quick', vol: 0.4 }, { at: 85, src: 'keyboard', vol: 0.3, dur: 30 }, { at: 115, src: 'swoosh-quick', vol: 0.4 }, { at: 146, src: 'keyboard', vol: 0.3, dur: 30 }] },
  { id: 'dir-result', beats: B.result, render: () => <ResultReel step={6} clips={[STU.results[0], STU.results[1]]} />, sfx: [{ at: 0, src: 'transition-soft', vol: 0.4 }, { at: 8, src: 'click-camera', vol: 0.35 }, { at: 162, src: 'sparkle', vol: 0.4 }, { at: 192, src: 'sparkle', vol: 0.4 }] },
  { id: 'dir-close', beats: B.close, render: (D) => <CloseReel D={D} />, sfx: [{ at: 0, src: 'swoosh-quick', vol: 0.3 }, { at: 138, src: 'impact-cine-big', vol: 0.35 }] },
];
export const DIRECTOR_FRAMES = beatF(DIRECTOR_BEATS);
