import React from 'react';
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { BRAND, beatF, bgmStartFrame } from './beat';
import { RunwayGroundSkim, RUNWAY_SFX_HINTS } from './shots/RunwayGroundSkim';
import { GrazeFaceTour, GRAZE_SFX_HINTS } from './shots/GrazeFaceTour';
import { SteepTiltGlide, STEEPTILT_SFX_HINTS } from './shots/SteepTiltGlide';
import { TitleBlurSlide, TITLE_SFX_HINTS } from './shots/TitleBlurSlide';
import { TitleMarkerUnderline } from './shots/TitleMarkerUnderline';
import { BeforeAfterSliderScrub, SLIDER_SFX_HINTS } from './shots/BeforeAfterSliderScrub';
import { AvatarBracketCarousel, AVATAR_SFX_HINTS } from './shots/AvatarBracketCarousel';
import { QuadSplitParallelScenes, QUAD_SFX_HINTS } from './shots/QuadSplitParallelScenes';
import { LightPlayMoves, LIGHTPLAY_SFX_HINTS } from './shots/LightPlayMoves';
import { CanvasMaterializeMoves, CANVAS_SFX_HINTS } from './shots/CanvasMaterializeMoves';
import { Carousel3D, CAROUSEL_SFX_HINTS } from './shots/Carousel3D';
import { CommandPaletteSummon, PALETTE_SFX_HINTS } from './shots/CommandPaletteSummon';
import { UiToBrandMorph, MORPH_LAND_FRAME, MORPH_SFX_HINTS } from './shots/UiToBrandMorph';

type Kind = 'whoosh' | 'impact' | 'riser' | 'sparkle' | 'pop' | 'click';
type Hint = { at: number; kind: Kind | string; note?: string };
const SFX_MAP: Record<string, { src: string; vol: number }> = {
  whoosh: { src: 'air-woosh-quick', vol: 0.5 }, impact: { src: 'hit-weak', vol: 0.55 }, riser: { src: 'riser-cine', vol: 0.4 },
  sparkle: { src: 'sparkle-touch', vol: 0.4 }, pop: { src: 'transition-snap', vol: 0.3 }, click: { src: 'click-camera', vol: 0.4 },
};
// the BGM already carries the beat: keep at most `cap` cues per shot, big ones first, soft ticks last
const pick = (hints: readonly Hint[], cap = 4): Hint[] => {
  const prio: Record<string, number> = { impact: 0, riser: 1, sparkle: 2, whoosh: 3, pop: 4, click: 5 };
  return [...hints].sort((a, b) => (prio[a.kind] ?? 9) - (prio[b.kind] ?? 9)).slice(0, cap).sort((a, b) => a.at - b.at);
};

const Label: React.FC<{ text: string; D: number }> = ({ text, D }) => {
  const f = useCurrentFrame();
  const inn = interpolate(f, [beatF(1), beatF(1) + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const out = interpolate(f, [D - 9, D - 2], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 96, bottom: 84, opacity: inn * out, transform: `translateY(${(1 - inn) * 22}px)` }}>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 18, padding: '14px 30px', borderRadius: 999, background: 'rgba(5,7,11,.86)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}44` }}>
        <span style={{ width: 13, height: 13, borderRadius: 99, background: BRAND.lime }} />
        <span style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 44, color: '#fff', letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>{text}</span>
      </div>
    </div>
  );
};

// layout-level zoom (CSS `zoom`), not transform scale, so text rasterises at the final size and stays sharp (skill rule)
const Zoom: React.FC<{ k: number; children: React.ReactNode }> = ({ k, children }) => (
  <AbsoluteFill style={{ overflow: 'hidden' }}>
    <div style={{ position: 'absolute', left: (-(k - 1) * 960) / k, top: (-(k - 1) * 540) / k, width: 1920, height: 1080, zoom: k }}>{children}</div>
  </AbsoluteFill>
);

export type RItem = { id: string; beats: number; render: (D: number) => React.ReactNode; hints: readonly Hint[]; labels?: string[]; sfxCap?: number };
const lab = (labels: string[] | undefined, D: number) => {
  if (!labels?.length) return null;
  const n = labels.length;
  return labels.map((t, i) => {
    const from = Math.round((i * D) / n), to = Math.round(((i + 1) * D) / n);
    return <Sequence key={i} from={from} durationInFrames={to - from}><Label text={t} D={to - from} /></Sequence>;
  });
};

export const REEL_ITEMS: RItem[] = [
  { id: 'runway-ground-skim', beats: 8, render: (D) => <RunwayGroundSkim D={D} />, hints: RUNWAY_SFX_HINTS, labels: ['Image'] },
  { id: 'graze-face-tour', beats: 10, render: (D) => <GrazeFaceTour D={D} />, hints: GRAZE_SFX_HINTS, labels: ['Cinema', 'Director'] },
  { id: 'title-blur-slide', beats: 6, render: (D) => <TitleBlurSlide D={D} />, hints: TITLE_SFX_HINTS, sfxCap: 2 },
  { id: 'before-after-slider-scrub', beats: 10, render: (D) => <BeforeAfterSliderScrub D={D} />, hints: SLIDER_SFX_HINTS, labels: ['Edit'] },
  { id: 'avatar-bracket-carousel', beats: 10, render: (D) => <Zoom k={1.6}><AvatarBracketCarousel D={D} /></Zoom>, hints: AVATAR_SFX_HINTS, labels: ['Character', 'Influencer'], sfxCap: 3 },
  { id: 'quad-split-parallel-scenes', beats: 6, render: (D) => <QuadSplitParallelScenes D={D} />, hints: QUAD_SFX_HINTS, labels: ['Avatar. Lip sync.'], sfxCap: 3 },
  { id: 'light-play-moves', beats: 11, render: (D) => <LightPlayMoves D={D} />, hints: LIGHTPLAY_SFX_HINTS, labels: ['AI-VFX. Effects.'] },
  { id: 'title-marker-underline', beats: 6, render: (D) => <TitleMarkerUnderline D={D} />, hints: TITLE_SFX_HINTS, sfxCap: 2 },
  { id: 'canvas-materialize-moves', beats: 10, render: (D) => <CanvasMaterializeMoves D={D} />, hints: CANVAS_SFX_HINTS, labels: ['Workbench'] },
  { id: 'carousel-3d', beats: 10, render: (D) => <Zoom k={1.35}><Carousel3D D={D} /></Zoom>, hints: CAROUSEL_SFX_HINTS, labels: ['Templates'], sfxCap: 3 },
  { id: 'command-palette-summon', beats: 9, render: (D) => <Zoom k={1.5}><CommandPaletteSummon D={D} /></Zoom>, hints: PALETTE_SFX_HINTS, labels: ['Video Agent'] },
  { id: 'ui-to-brand-morph', beats: 10, render: (D) => <UiToBrandMorph D={D} />, hints: [...MORPH_SFX_HINTS.filter((h: Hint) => h.kind !== 'impact'), { at: MORPH_LAND_FRAME, kind: 'bigimpact' }], sfxCap: 5 },
];

export const reelBeats = (items: RItem[]) => items.reduce((a, i) => a + i.beats, 0);
export const reelFrames = (items: RItem[]) => beatF(reelBeats(items));

export const Reel: React.FC<{ items: RItem[]; bgm?: boolean; bgmFromBeat?: number }> = ({ items, bgm = true, bgmFromBeat = 0 }) => {
  let beat = 0; const segs = items.map((it) => { const s = beatF(beat); beat += it.beats; return { s, D: beatF(beat) - s, it }; });
  const total = beatF(beat);
  const vol = (f: number) => 0.34 * interpolate(f, [0, 30, total - 50, total], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      {segs.map(({ s, D, it }, i) => (
        <Sequence key={it.id} from={s} durationInFrames={D}>
          {it.render(D)}
          {lab(it.labels, D)}
          {pick(it.hints, it.sfxCap ?? 4).map((h, j) => {
            const big = h.kind === 'bigimpact';
            const m0 = big ? { src: 'impact-cine-big', vol: 0.8 } : SFX_MAP[h.kind] ?? SFX_MAP.click;
            const m = h.kind === 'whoosh' && j % 2 === 1 ? { src: 'sweep-short', vol: 0.45 } : m0; // alternate samples so cues do not machine-gun
            const dur = big ? 80 : undefined;
            return <Sequence key={j} from={Math.max(0, h.at)} durationInFrames={dur}><Audio src={staticFile(`sfx/${m.src}.mp3`)} volume={dur ? (ff: number) => m.vol * interpolate(ff, [dur - 14, dur], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : m.vol} /></Sequence>;
          })}
          {i > 0 ? <Sequence from={-2} durationInFrames={20}><Audio src={staticFile('sfx/transition-snap.mp3')} volume={0.28} /></Sequence> : null}
        </Sequence>
      ))}
      {bgm ? <Audio src={staticFile('audio/bgm.mp3')} startFrom={bgmStartFrame(bgmFromBeat)} volume={vol} /> : null}
    </AbsoluteFill>
  );
};
