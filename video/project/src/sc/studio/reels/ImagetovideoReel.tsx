// Image to Video reel. Recipes: countdown-arc-scatter (open), element-body-moves (fresh protagonist: axial-stretch + contact-shadow-lift on real crops),
// overhead-camera-moves (tabletop-drop with mirrored pan over crops of one page; tilt-reveal on a re-composed crop), cycle-glass-node-morph (result), ui-strip-away-outro (close).
import { StudioItem, studioFrames } from '../StudioFilm';
import { CountdownOpen, CycleResult, StripClose } from './imagetovideo/ends';
import { ControlLift, FeatureFly, PanelTilt, PromptCards, RowLift, StripFly, Tabletop, WholeFly } from './imagetovideo/process';

export const IMAGETOVIDEO_ITEMS: StudioItem[] = [
  { id: 'open', beats: 7, render: () => <CountdownOpen />, sfx: [{ at: 20, src: 'sweep-fast', vol: 0.5 }, { at: 40, src: 'hit-weak', vol: 0.5 }] },
  { id: 's1-fly', beats: 9, render: () => <FeatureFly />, sfx: [{ at: 46, src: 'hit-weak', vol: 0.4 }, { at: 58, src: 'hit-weak', vol: 0.4 }, { at: 70, src: 'hit-weak', vol: 0.45 }] },
  { id: 's1-table', beats: 9, render: () => <Tabletop />, sfx: [{ at: 64, src: 'swoosh-quick', vol: 0.5 }, { at: 96, src: 'hit-weak', vol: 0.5 }] },
  { id: 's2-lift', beats: 9, render: () => <ControlLift />, sfx: [{ at: 4, src: 'sparkle-touch', vol: 0.4 }, { at: 48, src: 'sparkle-touch', vol: 0.5 }] },
  { id: 's2-strips', beats: 8, render: () => <StripFly />, sfx: [{ at: 20, src: 'air-woosh-quick', vol: 0.4 }, { at: 46, src: 'hit-weak', vol: 0.4 }] },
  { id: 's3-tilt', beats: 8, render: () => <PanelTilt />, sfx: [{ at: 28, src: 'swoosh-quick', vol: 0.5 }] },
  { id: 's3-cards', beats: 10, render: () => <PromptCards />, sfx: [{ at: 78, src: 'hit-weak', vol: 0.4 }, { at: 92, src: 'sparkle-touch', vol: 0.5 }] },
  { id: 's4-lift', beats: 9, render: () => <RowLift />, sfx: [{ at: 4, src: 'sparkle-touch', vol: 0.4 }, { at: 48, src: 'sparkle', vol: 0.45 }] },
  { id: 's4-whole', beats: 8, render: () => <WholeFly />, sfx: [{ at: 20, src: 'sweep-short', vol: 0.45 }, { at: 44, src: 'hit-weak', vol: 0.5 }] },
  { id: 'result', beats: 17, render: () => <CycleResult />, sfx: [{ at: 66, src: 'transition-soft', vol: 0.5 }, { at: 184, src: 'sparkle-touch', vol: 0.4 }, { at: 200, src: 'sparkle-touch', vol: 0.4 }] },
  { id: 'close', beats: 9, render: () => <StripClose />, sfx: [{ at: 28, src: 'click-camera', vol: 0.5 }, { at: 90, src: 'impact-cine-big', vol: 0.35 }] },
];
export const IMAGETOVIDEO_BEATS = IMAGETOVIDEO_ITEMS.reduce((a, i) => a + i.beats, 0);
export const IMAGETOVIDEO_FRAMES = studioFrames(IMAGETOVIDEO_ITEMS);
