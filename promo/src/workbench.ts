// Workbench manifest for the V1 hero (references/workbench.md §2). Every table is imported from the composition's own source (timeline.ts / V1Hero.tsx), none is copied.
// Shots are untouched components (time/layer level editing); no per-prop schema is declared (the shot cards keep their tuned constants), so this is time/layer + SFX + BGM editing.
// V2/V3/V4/V5 follow the same pattern (timeline2.ts, timeline3.ts, V4Social.tsx, V5Tour.tsx) and are not registered here: one manifest = one project.
import { BrandOpen } from './shots/BrandOpen';
import { PromptShot } from './shots/PromptShot';
import { WallShot } from './shots/WallShot';
import { LockupShot } from './shots/LockupShot';
import { V1Hero, BGM_VOLUME } from './V1Hero';
import { SFX, SHOTS, V1_TOTAL, dur } from './timeline';

export const WORKBENCH = {
  name: 'SmartVideo V1 hero',
  fps: 30,
  width: 1920,
  height: 1080,
  total: V1_TOTAL,
  background: '#050505',
  shots: [
    { id: 'open', label: 'Brand open', from: SHOTS.open.from, duration: dur(SHOTS.open), component: BrandOpen },
    { id: 'prompt', label: 'Prompt', from: SHOTS.prompt.from, duration: dur(SHOTS.prompt), component: PromptShot },
    { id: 'wall', label: 'Studio wall', from: SHOTS.wall.from, duration: dur(SHOTS.wall), component: WallShot },
    { id: 'lockup', label: 'Lockup', from: SHOTS.lockup.from, duration: dur(SHOTS.lockup), component: LockupShot },
  ],
  transitions: [],
  captions: [],
  overlays: [],
  sfx: SFX.map((s) => ({ from: s.from, duration: s.durationInFrames ?? 120, src: `audio/sfx/${s.src}`, volume: s.volume })),
  bgm: [{ from: 0, duration: V1_TOTAL, src: 'audio/bgm.mp3', volume: BGM_VOLUME }],
  original: V1Hero,
};
