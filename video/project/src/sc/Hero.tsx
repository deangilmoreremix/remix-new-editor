import React from 'react';
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, staticFile } from 'remotion';
import { BEAT_INT, BRAND, FPS, beatF, bgmStartFrame } from './beat';
import { BrandInkOpen, BentoLightUp, CursorFlyover, LogoShrinkLockup, Rect, SpotlightHeroCard } from './shots';

export type Sfx = { at: number; src: string; vol: number; note: string };

// masks for the Video Studio capture (counts + gallery band that shows "open source" text)
const VS_MASKS: Rect[] = [{ x: 121, y: 219, w: 364, h: 20 }, { x: 1818, y: 813, w: 74, h: 12 }, { x: 60, y: 925, w: 1860, h: 160 }];

export type Item = { id: string; beats: number; render: (D: number) => React.ReactNode };

export const HERO_ITEMS: Item[] = [
  { id: 'brand-ink-open', beats: 7, render: (D) => <BrandInkOpen D={D} /> },
  { id: 'spotlight-hero-card', beats: 10, render: (D) => <SpotlightHeroCard D={D} /> },
  { id: 'bento-light-up', beats: 9, render: (D) => <BentoLightUp D={D} /> },
  { id: 'cursor-flyover', beats: 7, render: (D) => <CursorFlyover D={D} src="cap/s01.png" masks={VS_MASKS} /> },
  { id: 'logo-shrink-lockup', beats: 8, render: (D) => <LogoShrinkLockup D={D} /> },
];

const starts = (items: Item[]) => { let b = 0; return items.map((it) => { const s = beatF(b); b += it.beats; return { s, e: beatF(b), D: beatF(b) - s, it }; }); };
export const totalBeats = (items: Item[]) => items.reduce((a, i) => a + i.beats, 0);
export const totalFrames = (items: Item[]) => beatF(totalBeats(items));

// SFX are pinned per shot in shot-local frames; "riser -> impact -> sparkle" closes the film (sound-design S1/S2).
const sfxFor = (id: string, D: number): Sfx[] => {
  switch (id) {
    case 'brand-ink-open': return [
      { at: 12, src: 'transition-soft', vol: 0.4, note: 'wordmark letterpress lands' },
      { at: D - 14, src: 'sweep-fast', vol: 0.4, note: 'hand-off whoosh into the product' },
    ];
    case 'spotlight-hero-card': return [
      { at: 48, src: 'air-woosh-quick', vol: 0.45, note: 'hero card rises on the pop' },
      { at: 60, src: 'sparkle-touch', vol: 0.35, note: 'beam lap 1' },
      { at: 130, src: 'hit-weak', vol: 0.4, note: 'card reseats' },
    ];
    case 'bento-light-up': return [
      { at: beatF(1), src: 'swoosh-quick', vol: 0.4, note: 'wall wakes up' },
      { at: beatF(6) + 8, src: 'hit-weak', vol: 0.35, note: 'all cells lit, gentle push' },
    ];
    case 'cursor-flyover': return [0.2, 0.4, 0.6, 0.79].flatMap((w, i) => [
      { at: Math.round(w * D), src: 'sweep-short', vol: 0.3, note: `camera step ${i + 1}` },
      { at: Math.round((w + 0.12) * D), src: 'click-camera', vol: 0.5, note: `cursor click ${i + 1}` },
    ]);
    case 'logo-shrink-lockup': return [
      { at: 0, src: 'riser-cine', vol: 0.4, note: 'riser under the shrink' },
      { at: Math.round(0.28 * D), src: 'impact-cine-big', vol: 0.65, note: 'mark lands (the one big hit)' },
      { at: Math.round(0.46 * D) + 12, src: 'sparkle', vol: 0.4, note: 'wordmark lock' },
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
            <Sequence key={j} from={x.at}><Audio src={staticFile(`sfx/${x.src}.mp3`)} volume={x.vol} /></Sequence>
          ))}
        </Sequence>
      ))}
      {bgm ? <Audio src={staticFile('audio/bgm.mp3')} startFrom={bgmStartFrame(bgmFromBeat)} volume={vol} /> : null}
    </AbsoluteFill>
  );
};
void OffthreadVideo; void BEAT_INT; void FPS;
