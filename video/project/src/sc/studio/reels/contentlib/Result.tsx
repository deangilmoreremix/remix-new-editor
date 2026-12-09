// RESULT: hashtag-to-pill-materialize. Kept: typed "#word" with a constant (never blinking) cursor at 4-6f/char with seeded jitter, ONE-FRAME hard cut to the
// wide capsule (icon replaces #, 3f 1.03->1 settle, no fade), 18f hold, 14f bezier(0.5,0,0.25,1) shrink-and-move with origin 0 0 + translate first,
// then ONE-FRAME hard cut to the finished page (the final step screenshot), then true still. Adapted: dark skin (lime capsule, white word), the capsule lands
// bottom-centre (where the step pills live) instead of a text label slot, the revealed page is this studio's last screenshot (no result clips exist).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { BASE, FILES, LIME, Page, cl } from './common';

const WORD = '#Result';
const TEXT = WORD;
const mulberry32 = (seed: number) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const TYPE_AT: number[] = (() => { const r = mulberry32(20260717); const at: number[] = []; let f = 8; for (let i = 0; i < TEXT.length; i++) { at.push(f); f += 4 + Math.floor(r() * 3); } return at; })();
const MORPH = 48, MOVE_START = 66, MOVE_END = 80, REVEAL = 83;
const FS = 132, PILL_W = 780, PILL_H = 200;
const HERO = { x: 960, y: 540 }, SLOT = { x: 960, y: 940 }, END_SCALE = 0.5;
export const resultSfx = (): StudioSfx[] => [{ at: 8, src: 'keyboard', vol: 0.3, dur: 40 }, { at: MORPH, src: 'hit-weak', vol: 0.4 }, { at: MOVE_START, src: 'swoosh-quick', vol: 0.3 }, { at: REVEAL, src: 'sparkle', vol: 0.3 }];

const Hash: React.FC<{ size: number; color: string }> = ({ size, color }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block' }}>
    <path d="M12 6 L34 6 Q42 6 42 14 L42 38 Q42 46 34 46 L12 46 Q6 46 6 40 L6 12 Q6 6 12 6 Z M16 28 L23 35 L36 19" fill="none" stroke={color} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Capsule: React.FC<{ revealed: boolean }> = ({ revealed }) => (
  <div style={{ width: PILL_W, height: PILL_H, borderRadius: PILL_H / 2, background: revealed ? 'rgba(5,7,11,0.9)' : LIME, border: revealed ? `7px solid ${LIME}` : 'none', boxShadow: revealed ? `0 0 56px ${LIME}66` : 'none', boxSizing: 'border-box', display: 'flex', alignItems: 'center', paddingLeft: 90, gap: 50, fontFamily: 'Inter, system-ui, sans-serif' }}>
    <Hash size={92} color={revealed ? LIME : '#05070b'} />
    <span style={{ fontSize: FS, fontWeight: 900, color: revealed ? '#fff' : '#05070b', letterSpacing: 1 }}>Result</span>
  </div>
);

export const Result: React.FC = () => {
  const f = useCurrentFrame();
  const typed = TEXT.slice(0, TYPE_AT.filter((t) => f >= t).length);
  const moveT = interpolate(f, [MOVE_START, MOVE_END], [0, 1], { ...cl, easing: Easing.bezier(0.5, 0, 0.25, 1) });
  const px = HERO.x + (SLOT.x - HERO.x) * moveT, py = HERO.y + (SLOT.y - HERO.y) * moveT, ps = 1 + (END_SCALE - 1) * moveT;
  const settle = interpolate(f, [MORPH, MORPH + 3], [1.03, 1], { ...cl, easing: Easing.out(Easing.quad) });
  const revealed = f >= REVEAL;
  return (
    <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
      {revealed && <Page file={FILES[5]} />}
      {f < MORPH && (
        <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', fontFamily: 'Inter, system-ui, sans-serif' }}>
            <span style={{ fontSize: FS, fontWeight: 900, color: '#fff', letterSpacing: 1, whiteSpace: 'pre' }}>{typed}</span>
            <span style={{ display: 'inline-block', width: 9, height: 150, background: LIME, marginLeft: 8, borderRadius: 2 }} />
          </div>
        </AbsoluteFill>
      )}
      {f >= MORPH && (
        <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${px}px, ${py}px) scale(${ps * settle})`, zIndex: 20 }}>
          <div style={{ transform: 'translate(-50%, -50%)' }}><Capsule revealed={revealed} /></div>
        </div>
      )}
    </AbsoluteFill>
  );
};
