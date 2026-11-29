import React from 'react';
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { BRAND, beatF, bgmStartFrame } from './beat';
import { REEL_ITEMS, RItem } from './Reel';
import { HERO_ITEMS } from './Hero';
import { LogoShrinkLockup, StackMark } from './shots';

const byId = (id: string): RItem | undefined => REEL_ITEMS.find((r) => r.id === id);
const heroItem = (id: string) => { const h = HERO_ITEMS.find((r) => r.id === id)!; return { id: h.id, beats: h.beats, render: h.render, hints: [] } as RItem; };

// Per-feature clips for the landing page cards: one ported shot each, native timeline + ~2s of rest so a looping autoplay ends calm.
// Clips are delivered silent (the landing page plays them muted), so there is no audio in these compositions.
export const CLIPS: { id: string; item: RItem; beats: number }[] = [
  { id: 'c01-video', item: heroItem('neon-frame-orbit-drop'), beats: 14 },
  { id: 'c02-apps', item: heroItem('page-waterfall-wall'), beats: 14 },
  { id: 'c04-image', item: byId('runway-ground-skim')!, beats: 12 },
  { id: 'c05-cinema-director', item: byId('graze-face-tour')!, beats: 14 },
  { id: 'c07-edit', item: byId('before-after-slider-scrub')!, beats: 14 },
  { id: 'c08-character-influencer', item: byId('avatar-bracket-carousel')!, beats: 14 },
  { id: 'c09-avatar-lipsync', item: byId('quad-split-parallel-scenes')!, beats: 12 },
  { id: 'c10-vfx-effects', item: byId('light-play-moves')!, beats: 15 },
  { id: 'c11-workbench', item: byId('canvas-materialize-moves')!, beats: 14 },
  { id: 'c12-templates', item: byId('carousel-3d')!, beats: 14 },
  { id: 'c13-video-agent', item: byId('command-palette-summon')!, beats: 13 },
];
export const ClipFilm: React.FC<{ id: string }> = ({ id }) => {
  const c = CLIPS.find((x) => x.id === id)!;
  const D = beatF(c.beats);
  return <AbsoluteFill style={{ background: BRAND.bg }}>{c.item.render(D)}</AbsoluteFill>;
};

// ---------------- 9:16 social cut: each shot full-width in a vertical frame, brand above, feature name below ----------------
const VBG: React.FC = () => (
  <AbsoluteFill style={{ background: BRAND.bg }}>
    <div style={{ position: 'absolute', left: -200, top: 280, width: 1480, height: 1480, borderRadius: 999, background: `radial-gradient(circle, ${BRAND.lime}1a, transparent 62%)` }} />
  </AbsoluteFill>
);
const Brand: React.FC = () => (
  <div style={{ position: 'absolute', top: 150, left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 22 }}>
    <StackMark size={72} />
    <span style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 64, letterSpacing: '-0.03em', color: '#fff' }}>smartvid<span style={{ color: BRAND.lime }}>.app</span></span>
  </div>
);
const Name: React.FC<{ text: string; D: number }> = ({ text, D }) => {
  const f = useCurrentFrame();
  const inn = interpolate(f, [beatF(1), beatF(1) + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const out = interpolate(f, [D - 9, D - 2], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', bottom: 250, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: inn * out, transform: `translateY(${(1 - inn) * 24}px)` }}>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 20, padding: '18px 40px', borderRadius: 999, background: 'rgba(5,7,11,.86)', border: `3px solid ${BRAND.lime}`, boxShadow: `0 0 34px ${BRAND.lime}44` }}>
        <span style={{ width: 16, height: 16, borderRadius: 99, background: BRAND.lime }} />
        <span style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 56, color: '#fff', whiteSpace: 'nowrap' }}>{text}</span>
      </div>
    </div>
  );
};
const VShot: React.FC<{ D: number; name: string; children: React.ReactNode }> = ({ D, name, children }) => (
  <AbsoluteFill>
    <VBG />
    <Brand />
    <div style={{ position: 'absolute', left: 0, top: (1920 - 607) / 2 - 40, width: 1080, height: 607, overflow: 'hidden', borderRadius: 18, boxShadow: `0 0 60px ${BRAND.lime}22` }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transform: 'scale(0.5625)', transformOrigin: '0 0' }}>{children}</div>
    </div>
    <Name text={name} D={D} />
  </AbsoluteFill>
);
const VCenter: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill>
    <div style={{ position: 'absolute', left: 0, top: (1920 - 1080 * 0.5625) / 2, width: 1920, height: 1080, transform: 'scale(0.5625)', transformOrigin: '0 0' }}>{children}</div>
  </AbsoluteFill>
);
type SItem = { id: string; beats: number; name?: string; render: (D: number) => React.ReactNode };
export const SOCIAL_ITEMS: SItem[] = [
  { id: 'orbit', beats: 10, name: 'Video', render: (D) => heroItem('neon-frame-orbit-drop').render(D) },
  { id: 'slider', beats: 10, name: 'Edit', render: (D) => byId('before-after-slider-scrub')!.render(D) },
  { id: 'quad', beats: 6, name: 'Avatar. Lip sync.', render: (D) => byId('quad-split-parallel-scenes')!.render(D) },
  { id: 'vfx', beats: 11, name: 'AI-VFX. Effects.', render: (D) => byId('light-play-moves')!.render(D) },
  { id: 'lockup', beats: 7, render: (D) => <VCenter><LogoShrinkLockup D={D} /></VCenter> },
];
export const socialFrames = () => beatF(SOCIAL_ITEMS.reduce((a, i) => a + i.beats, 0));
export const SocialFilm: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => {
  let b = 0;
  const total = socialFrames();
  const vol = (f: number) => 0.34 * interpolate(f, [0, 30, total - 50, total], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      {SOCIAL_ITEMS.map((it, i) => {
        const s0 = beatF(b); b += it.beats; const D = beatF(b) - s0;
        return (
          <Sequence key={it.id} from={s0} durationInFrames={D}>
            {it.name ? <VShot D={D} name={it.name}>{it.render(D)}</VShot> : <AbsoluteFill style={{ background: BRAND.bg }}>{it.render(D)}</AbsoluteFill>}
            {i > 0 && it.id !== 'lockup' ? <Sequence from={-2} durationInFrames={20}><Audio src={staticFile('sfx/transition-snap.mp3')} volume={0.28} /></Sequence> : null}
            {it.id === 'lockup' ? (
              <>
                <Audio src={staticFile('sfx/riser-cine.mp3')} volume={0.4} />
                <Sequence from={Math.round(0.28 * D)} durationInFrames={80}><Audio src={staticFile('sfx/impact-cine-big.mp3')} volume={(ff: number) => 0.8 * interpolate(ff, [66, 80], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} /></Sequence>
                <Sequence from={Math.round(0.46 * D) + 12}><Audio src={staticFile('sfx/sparkle.mp3')} volume={0.4} /></Sequence>
              </>
            ) : null}
          </Sequence>
        );
      })}
      {bgm ? <Audio src={staticFile('audio/bgm.mp3')} startFrom={bgmStartFrame(48)} volume={vol} /> : null}
    </AbsoluteFill>
  );
};
