// Avatar Studio reel: 96 beats (~47 s). Chapters in step order; every cut lands on a whole beat.
//  open     fracture                         step 1 Open the studio
//  ch 2,3   quad-split-parallel-scenes       steps 2 Upload the source, 3 Prompt (optional)
//  ch 4     voice-waveform-live              step 4 Audio for lip sync
//  ch 5,6   bubble-swarm-takeover            steps 5 Native audio -> 6 Advanced options (swarm hides the cut)
//  result   circle-match-iris                step 7 Result actions + both result clips
//  close    outro-group-photo-launch
import React from 'react';
import { useCurrentFrame } from 'remotion';
import type { StudioItem } from '../StudioFilm';
import { beatF } from '../../beat';
import { OpenReel } from './avatar/Open';
import { QuadReel, type QuadConf } from './avatar/Quad';
import { VoiceReel } from './avatar/Voice';
import { BubbleReel } from './avatar/Bubble';
import { IrisReel } from './avatar/Iris';
import { OutroReel } from './avatar/Outro';

const B = { open: 12, q1: 12, q2: 12, voice: 13, bubble: 15, result: 22, close: 10 };
export const AVATAR_BEATS = Object.values(B).reduce((a, b) => a + b, 0);

const Q1: QuadConf = {
  file: 'source-video-image-upload', step: 1,
  chips: [[141, 428, 40, 40], [140, 475, 40, 40], [141, 650, 93, 32], [245, 648, 137, 38], [392, 650, 107, 33], [1224, 646, 142, 40]],
  tlMain: [135, 387, 1238, 133], trMain: [135, 528, 560, 84], words: [[136, 388, 160, 30], [136, 530, 150, 30], [1220, 642, 150, 48]],
  brPill: [138, 644, 364, 46], brType: [136, 388, 300, 30], brCard: [1220, 642, 150, 48],
};
const Q2: QuadConf = {
  file: 'prompt-optional', step: 2,
  chips: [[141, 503, 42, 30], [141, 574, 93, 32], [245, 571, 137, 38], [392, 573, 107, 33], [1224, 570, 142, 40], [1305, 628, 60, 34]],
  tlMain: [135, 387, 1238, 152], trMain: [141, 421, 560, 73], words: [[136, 388, 150, 30], [145, 628, 120, 34], [1220, 566, 150, 48]],
  brPill: [138, 569, 364, 42], brType: [141, 421, 560, 73], brCard: [1220, 566, 150, 48],
};

const Open: React.FC<{ D: number }> = ({ D }) => { const f = useCurrentFrame(); return <OpenReel f={f} D={D} />; };

export const AVATAR_ITEMS: StudioItem[] = [
  { id: 'av-open', beats: B.open, render: (D) => <Open D={D} />, sfx: [{ at: 4, src: 'riser-cine', vol: 0.3 }, { at: 94, src: 'impact-cine-big', vol: 0.3 }, { at: 130, src: 'air-woosh-quick', vol: 0.3 }] },
  { id: 'av-q1', beats: B.q1, render: (D) => <QuadReel conf={Q1} D={D} />, sfx: [{ at: 4, src: 'transition-snap', vol: 0.35 }, { at: 28, src: 'hit-weak', vol: 0.35 }, { at: 70, src: 'sweep-short', vol: 0.3 }] },
  { id: 'av-q2', beats: B.q2, render: (D) => <QuadReel conf={Q2} D={D} />, sfx: [{ at: 4, src: 'transition-snap', vol: 0.35 }, { at: 28, src: 'hit-weak', vol: 0.35 }, { at: 70, src: 'sweep-short', vol: 0.3 }] },
  { id: 'av-voice', beats: B.voice, render: (D) => <VoiceReel D={D} />, sfx: [{ at: 8, src: 'sweep-fast', vol: 0.3 }, { at: 146, src: 'sparkle-touch', vol: 0.4 }] },
  { id: 'av-bubble', beats: B.bubble, render: (D) => <BubbleReel D={D} />, sfx: [{ at: 40, src: 'riser-cine', vol: 0.3 }, { at: 99, src: 'swoosh-quick', vol: 0.4 }, { at: 124, src: 'sparkle', vol: 0.3 }] },
  { id: 'av-result', beats: B.result, render: (D) => <IrisReel D={D} />, sfx: [{ at: 12, src: 'sparkle-touch', vol: 0.35 }, { at: 30, src: 'air-woosh-quick', vol: 0.4 }, { at: 150, src: 'sparkle-touch', vol: 0.35 }, { at: 180, src: 'air-woosh-quick', vol: 0.4 }] },
  { id: 'av-close', beats: B.close, render: (D) => <OutroReel D={D} />, sfx: [{ at: 0, src: 'riser-cine', vol: 0.3 }, { at: 42, src: 'impact-cine-big', vol: 0.4 }, { at: 62, src: 'sparkle', vol: 0.35 }] },
];
export const AVATAR_FRAMES = beatF(AVATAR_BEATS);
