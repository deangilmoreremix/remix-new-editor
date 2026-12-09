// Video Outreach reel: 102 beats (~50 s). Chapters in step order; every cut lands on a whole beat.
//  open     fracture                         step 1 Open the studio (12 beats: the tuned 156 f timeline + a >= 30 f hold)
//  ch 2     row-embed (2 waves)              step 2 Contacts
//  ch 3     rhythm-interrupt B jump-cut      step 3 Script and teleprompter
//  ch 4     rhythm-interrupt C strobe        step 4 Record
//  ch 5     row-embed (2 waves)              step 5 Edit the video
//  ch 6     rhythm-interrupt B jump-cut      step 6 Lip sync the greeting
//  ch 7     rhythm-interrupt B jump-cut      step 7 Customize the landing page
//  ch 8     row-embed (2 waves)              step 8 Generate campaign
//  result   circle-match-iris                Generate campaign screenshot + both presenter clips
//  close    white-flash-logo-simplify-cut
import React from 'react';
import { useCurrentFrame } from 'remotion';
import type { StudioItem } from '../StudioFilm';
import { beatF } from '../../beat';
import { Open } from './outreach/Open';
import { RowsReel, type RowsConf } from './outreach/Rows';
import { JumpReel, type JumpConf } from './outreach/Jump';
import { StrobeReel } from './outreach/Strobe';
import { IrisReel } from './outreach/Iris';
import { Close } from './outreach/Close';

const B = { open: 12, contacts: 9, script: 9, record: 9, edit: 9, lip: 9, page: 9, gen: 9, result: 18, close: 9 };
export const OUTREACH_BEATS = Object.values(B).reduce((a, b) => a + b, 0);

const C = '#0a0a0a', P = '#060606';
const CONTACTS: RowsConf = {
  file: 'contacts', step: 1, baseA: 8, baseB: 54,
  rows: [
    { x: 231, y: 379, w: 645, h: 41, c: C, wave: 0 }, { x: 231, y: 436, w: 490, h: 41, c: C, wave: 0 }, { x: 231, y: 516, w: 645, h: 41, c: C, wave: 0 }, { x: 231, y: 566, w: 645, h: 41, c: C, wave: 0 },
    { x: 939, y: 382, w: 340, h: 42, c: '#0c0c0c', wave: 1 }, { x: 939, y: 435, w: 340, h: 42, c: '#0c0c0c', wave: 1 }, { x: 939, y: 487, w: 340, h: 42, c: '#0c0c0c', wave: 1 }, { x: 939, y: 541, w: 340, h: 42, c: '#0c0c0c', wave: 1 },
  ],
  cam: [{ f: 0, cx: 520, cy: 470, z: 1.25 }, { f: 45, cx: 560, cy: 480, z: 1.3 }, { f: 80, cx: 1040, cy: 470, z: 1.4 }, { f: 133, cx: 1060, cy: 480, z: 1.42 }],
};
const EDIT: RowsConf = {
  file: 'edit-the-video', step: 4, baseA: 8, baseB: 54,
  rows: [
    { x: 640, y: 359, w: 540, h: 58, c: P, wave: 0 }, { x: 636, y: 434, w: 616, h: 200, c: P, wave: 0 }, { x: 640, y: 659, w: 610, h: 101, c: P, wave: 0 }, { x: 640, y: 785, w: 533, h: 55, c: P, wave: 0 },
    { x: 231, y: 348, w: 339, h: 185, c: P, wave: 1 }, { x: 231, y: 556, w: 339, h: 60, c: P, wave: 1 }, { x: 231, y: 640, w: 339, h: 42, c: P, wave: 1 },
  ],
  cam: [{ f: 0, cx: 940, cy: 520, z: 1.2 }, { f: 50, cx: 940, cy: 600, z: 1.25 }, { f: 80, cx: 420, cy: 430, z: 1.4 }, { f: 133, cx: 420, cy: 440, z: 1.42 }],
};
const A = '#0a0a0a';
const GEN: RowsConf = {
  file: 'generate-campaign', step: 7, baseA: 8, baseB: 54,
  rows: [
    { x: 231, y: 356, w: 252, h: 68, c: A, wave: 0 }, { x: 496, y: 356, w: 252, h: 68, c: A, wave: 0 }, { x: 760, y: 356, w: 252, h: 68, c: A, wave: 0 }, { x: 1025, y: 356, w: 252, h: 68, c: A, wave: 0 },
    { x: 231, y: 643, w: 1047, h: 56, c: P, wave: 1 }, { x: 231, y: 700, w: 1047, h: 56, c: P, wave: 1 }, { x: 231, y: 757, w: 1047, h: 56, c: P, wave: 1 }, { x: 231, y: 814, w: 1047, h: 56, c: P, wave: 1 },
  ],
  cam: [{ f: 0, cx: 760, cy: 420, z: 1.2 }, { f: 50, cx: 760, cy: 430, z: 1.22 }, { f: 80, cx: 760, cy: 700, z: 1.3 }, { f: 133, cx: 760, cy: 720, z: 1.32 }],
};
const J_SCRIPT: JumpConf = { file: 'script-and-teleprompter', step: 2, o: [943, 536], t: [960, 540] };
const J_LIP: JumpConf = { file: 'lip-sync-the-greeting', step: 5, o: [330, 455], t: [760, 540] };
const J_PAGE: JumpConf = { file: 'customize-the-landing-page', step: 6, o: [1078, 497], t: [1000, 540] };

const Rows = (conf: RowsConf): React.FC<{ D: number }> => () => { const f = useCurrentFrame(); return <RowsReel conf={conf} f={f} />; };
const Jump = (conf: JumpConf): React.FC<{ D: number }> => () => { const f = useCurrentFrame(); return <JumpReel conf={conf} f={f} />; };
const RC = Rows(CONTACTS), RE = Rows(EDIT), RG = Rows(GEN), JS = Jump(J_SCRIPT), JL = Jump(J_LIP), JP = Jump(J_PAGE);
const OpenC: React.FC<{ D: number }> = ({ D }) => { const f = useCurrentFrame(); return <Open f={f} D={D} />; };
const StrobeC: React.FC<{ D: number }> = () => { const f = useCurrentFrame(); return <StrobeReel f={f} step={3} />; };

const rowSfx = [{ at: 6, src: 'transition-soft', vol: 0.3 }, { at: 52, src: 'sparkle-touch', vol: 0.3 }];
const jumpSfx = [{ at: 0, src: 'transition-snap', vol: 0.3 }, { at: 35, src: 'hit-weak', vol: 0.35 }, { at: 70, src: 'hit-weak', vol: 0.4 }];

export const OUTREACH_ITEMS: StudioItem[] = [
  { id: 'or-open', beats: B.open, render: (D) => <OpenC D={D} />, sfx: [{ at: 4, src: 'riser-cine', vol: 0.3 }, { at: 94, src: 'impact-cine-big', vol: 0.3 }, { at: 140, src: 'air-woosh-quick', vol: 0.3 }] },
  { id: 'or-contacts', beats: B.contacts, render: (D) => <RC D={D} />, sfx: rowSfx },
  { id: 'or-script', beats: B.script, render: (D) => <JS D={D} />, sfx: jumpSfx },
  { id: 'or-record', beats: B.record, render: (D) => <StrobeC D={D} />, sfx: [{ at: 24, src: 'riser-cine', vol: 0.3, dur: 60 }, { at: 81, src: 'impact-cine-big', vol: 0.4 }] },
  { id: 'or-edit', beats: B.edit, render: (D) => <RE D={D} />, sfx: rowSfx },
  { id: 'or-lip', beats: B.lip, render: (D) => <JL D={D} />, sfx: jumpSfx },
  { id: 'or-page', beats: B.page, render: (D) => <JP D={D} />, sfx: jumpSfx },
  { id: 'or-gen', beats: B.gen, render: (D) => <RG D={D} />, sfx: rowSfx },
  { id: 'or-result', beats: B.result, render: (D) => <IrisReel D={D} />, sfx: [{ at: 12, src: 'sparkle-touch', vol: 0.35 }, { at: 34, src: 'air-woosh-quick', vol: 0.4 }, { at: 134, src: 'sparkle-touch', vol: 0.35 }, { at: 164, src: 'air-woosh-quick', vol: 0.4 }] },
  { id: 'or-close', beats: B.close, render: () => <Close />, sfx: [{ at: 34, src: 'impact-cine-big', vol: 0.4 }, { at: 58, src: 'sparkle', vol: 0.35 }] },
];
export const OUTREACH_FRAMES = beatF(OUTREACH_BEATS);
