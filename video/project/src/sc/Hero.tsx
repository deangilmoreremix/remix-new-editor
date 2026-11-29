import React from 'react';
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, staticFile } from 'remotion';
import { BEAT_INT, BRAND, FPS, beatF, bgmStartFrame } from './beat';
import { LetterspaceMaterialize } from './shots/LetterspaceMaterialize';
import { NeonFrameOrbitDrop } from './shots/NeonFrameOrbitDrop';
import { PageWaterfallWall } from './shots/PageWaterfallWall';
import { OutroGroupPhotoLaunch, SLAM_FRAME } from './shots/OutroGroupPhotoLaunch';

export type Sfx = { at: number; src: string; vol: number; note: string; dur?: number };

export type Item = { id: string; beats: number; render: (D: number) => React.ReactNode };

export const HERO_ITEMS: Item[] = [
  { id: 'letterspace-materialize', beats: 7, render: (D) => <LetterspaceMaterialize D={D} /> },
  { id: 'neon-frame-orbit-drop', beats: 10, render: (D) => <NeonFrameOrbitDrop D={D} /> },
  { id: 'page-waterfall-wall', beats: 10, render: (D) => <PageWaterfallWall D={D} /> },
  { id: 'outro-group-photo-launch', beats: 11, render: (D) => <OutroGroupPhotoLaunch D={D} /> },
];

const starts = (items: Item[]) => { let b = 0; return items.map((it) => { const s = beatF(b); b += it.beats; return { s, e: beatF(b), D: beatF(b) - s, it }; }); };
export const totalBeats = (items: Item[]) => items.reduce((a, i) => a + i.beats, 0);
export const totalFrames = (items: Item[]) => beatF(totalBeats(items));

// SFX are pinned per shot in shot-local frames; "riser -> impact -> sparkle" closes the film (sound-design S1/S2).
// Declarative SFX pin table, shot-local frames, film vocabulary only (whoosh / impact / riser / sparkle / transition). BGM carries the beat, so SFX are sparse.
const sfxFor = (id: string, D: number): Sfx[] => {
  switch (id) {
    case 'letterspace-materialize': return [
      { at: 16, src: 'transition-soft', vol: 0.4, note: 'all strokes start' },
      { at: 68, src: 'sparkle-touch', vol: 0.35, note: 'word completes (crystallises)' },
      { at: D - 14, src: 'sweep-fast', vol: 0.35, note: 'hand-off into the product' },
    ];
    case 'neon-frame-orbit-drop': return [
      { at: 0, src: 'air-woosh-quick', vol: 0.5, note: 'frame traces' },
      { at: 34, src: 'swoosh-quick', vol: 0.45, note: 'components in the air, orbit mid-swing' },
      { at: 66, src: 'hit-weak', vol: 0.6, note: 'everything lands on the same frame' },
      { at: 70, src: 'keyboard', vol: 0.4, note: 'prompt typing starts', dur: 76 },
    ];
    case 'page-waterfall-wall': return [
      { at: 0, src: 'sweep-short', vol: 0.35, note: 'wall wakes' },
    ];
    case 'outro-group-photo-launch': return [
      { at: 4, src: 'riser-cine', vol: 0.5, note: 'riser under the assembly' },
      { at: SLAM_FRAME, src: 'impact-cine-big', vol: 0.8, note: 'wordmark slam, the one big hit', dur: 80 },
      { at: 61, src: 'sparkle', vol: 0.4, note: 'rule grows' },
    ];
    default: return [];
  }
};

export const Film: React.FC<{ items: Item[]; bgm?: boolean; bgmFromBeat?: number }> = ({ items, bgm = true, bgmFromBeat = 48 }) => {
  const segs = starts(items);
  const total = segs[segs.length - 1].e;
  const vol = (f: number) => 0.34 * interpolate(f, [0, 30, total - 50, total], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      {segs.map(({ s, D, it }, i) => (
        <Sequence key={it.id + i} from={s} durationInFrames={D}>
          {it.render(D)}
          {sfxFor(it.id, D).map((x, j) => (
            <Sequence key={j} from={x.at} durationInFrames={x.dur}><Audio src={staticFile(`sfx/${x.src}.mp3`)} volume={x.dur ? (ff: number) => x.vol * interpolate(ff, [(x.dur ?? 0) - 14, x.dur ?? 0], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : x.vol} /></Sequence>
          ))}
        </Sequence>
      ))}
      {bgm ? <Audio src={staticFile('audio/bgm.mp3')} startFrom={bgmStartFrame(bgmFromBeat)} volume={vol} /> : null}
    </AbsoluteFill>
  );
};
void OffthreadVideo; void BEAT_INT; void FPS;
