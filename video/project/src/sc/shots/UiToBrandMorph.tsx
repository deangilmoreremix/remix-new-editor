// ui-to-brand-morph, variant B (input-morph-assemble), skinned for smartvid.app. Demo: InputMorphsIntoLogo.tsx.
// Why B: the composer input is the protagonist UI of the whole reel and a rectangular row; the brand stack mark decomposes
// cleanly into 3 geometric primitives (diamond + 2 chevrons), which is exactly what B's "three primitives drop and assemble" needs.
// Variant A needs a single icon that flips; the app has no such protagonist icon.
// Kept from the demo: click press 0.82 + flash 6f, spring(damping 13, stiffness 90, mass 0.9) drives all 5 box quantities
// (x/y/w/h/r) + fill together, 3 staggered drops (10f apart, spring damping 12 stiffness 110 mass 0.85, from -260px),
// outline -> solid fill, soft glow when solid, letter-by-letter wordmark by scale+blur (big+blurry -> small+sharp).
// Changed: the real composer slice (Video Studio) is the input; the fake text/send icon are replaced by the real Generate
// button being clicked (no typed text invented); the "text flies away" becomes the composer chrome fading while it collapses;
// white/amber/plum -> #05070b + lime + white; abstract petal -> real stack mark split into its 3 SVG primitives (lime while falling, black once seated).
// The long breath is replaced by a slow 2% push so the hold stays still (brief: still hold >= 30f).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { Slice } from '../Slice';
import { BRAND } from '../beat';

export const MORPH_BEATS = 10;
const CLICK = 18;
const MORPH = 28;
const DROPS = [46, 56, 66];
const LETTER0 = 76;
export const MORPH_LAND_FRAME = DROPS[2] + 8; // last primitive seats: the stamp
export const MORPH_SFX_HINTS: { at: number; kind: 'whoosh' | 'impact' | 'riser' | 'sparkle' | 'pop' | 'click'; note: string }[] = [
  { at: CLICK, kind: 'click', note: 'cursor presses the real Generate button' },
  { at: MORPH, kind: 'whoosh', note: 'composer collapses into the mark tile' },
  { at: DROPS[0] + 6, kind: 'pop', note: 'primitive 1 seats' },
  { at: DROPS[1] + 6, kind: 'pop', note: 'primitive 2 seats' },
  { at: MORPH_LAND_FRAME, kind: 'impact', note: 'primitive 3 seats and the wordmark starts: landing hit' },
  { at: LETTER0 + 8, kind: 'sparkle', note: 'wordmark letters settle' },
];

const { lime: LIME, bg: BG, font: FONT } = BRAND;
const clampOpt = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const WORD = 'smartvid.app';
const DOT = WORD.indexOf('.');
const FS = 150;
const ICON = 150;
const GAP = 32;
const WORD_W = 995; // measured width of the wordmark at FS 150 (adjusted after render)
const TOTAL = ICON + GAP + WORD_W;
const MARK_L = 960 - TOTAL / 2;
const MARK_CX = MARK_L + ICON / 2;
const CY = 540;
const BOX0 = { x: 66, y: CY - 90, w: 1788, h: 180, r: 26 };
const BOX1 = { x: MARK_L, y: CY - ICON / 2, w: ICON, h: ICON, r: ICON * 0.25 };
const BTN = { x: BOX0.x + 1723, y: BOX0.y + 137 }; // real Generate button inside the slice

const PIECES = [
  { d: 'M2 17L12 22L22 17', stroke: true },
  { d: 'M2 12L12 17L22 12', stroke: true },
  { d: 'M12 2L2 7L12 12L22 7L12 2Z', stroke: false },
];

export const UiToBrandMorph: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const fadeIn = interpolate(f, [0, 6], [0, 1], clampOpt);
  const fadeOut = interpolate(f, [D - 8, D], [1, 0], clampOpt);

  // cursor to the real Generate button, press, flash
  const cx = interpolate(f, [0, CLICK], [1500, BTN.x + 6], { ...clampOpt, easing: Easing.out(Easing.cubic) });
  const cy = interpolate(f, [0, CLICK], [900, BTN.y + 6], { ...clampOpt, easing: Easing.out(Easing.cubic) });
  const press = f >= CLICK && f <= CLICK + 4 ? 0.82 : 1;
  const cursorGone = interpolate(f, [MORPH - 2, MORPH + 6], [1, 0], clampOpt);
  const flash = interpolate(f, [CLICK, CLICK + 6], [0.9, 0], clampOpt);
  const ring = interpolate(f, [CLICK, CLICK + 10], [0, 1], { ...clampOpt, easing: Easing.out(Easing.cubic) });

  // one spring drives x/y/w/h/r and the fill together
  const m = spring({ frame: f - MORPH, fps, config: { damping: 13, stiffness: 90, mass: 0.9 } });
  const bx = interpolate(m, [0, 1], [BOX0.x, BOX1.x]);
  const by = interpolate(m, [0, 1], [BOX0.y, BOX1.y]);
  const bw = interpolate(m, [0, 1], [BOX0.w, BOX1.w]);
  const bh = interpolate(m, [0, 1], [BOX0.h, BOX1.h]);
  const br = interpolate(m, [0, 1], [BOX0.r, BOX1.r]);
  const fill = Math.min(1, Math.max(0, (m - 0.45) / 0.55));
  const chrome = interpolate(f, [MORPH - 2, MORPH + 12], [1, 0], { ...clampOpt, easing: Easing.in(Easing.cubic) });

  const push = 1 + 0.02 * interpolate(f, [MORPH_LAND_FRAME, D], [0, 1], clampOpt);
  const SZ = ICON * 0.75;

  return (
    <AbsoluteFill style={{ background: BG, opacity: fadeOut, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${push})`, transformOrigin: '50% 50%' }}>
        <div style={{ position: 'absolute', left: bx, top: by, width: bw, height: bh, borderRadius: br, overflow: 'hidden', background: `rgba(255,255,255,${fill})`, opacity: fadeIn,
          boxShadow: `0 0 0 ${1.5 * (1 - fill)}px rgba(217,255,0,${0.55 * (1 - fill)}), 0 0 ${60 * fill}px rgba(255,255,255,${0.22 * fill}), 0 ${10 * fill}px ${30 * fill}px rgba(0,0,0,.5)` }}>
          <div style={{ position: 'absolute', left: (bw - BOX0.w) / 2, top: (bh - BOX0.h) / 2, opacity: chrome }}>
            <Slice page="video" rect={{ x: 100, y: 365, w: 1788, h: 180 }} />
          </div>
          {f >= CLICK && f < CLICK + 7 ? (
            <div style={{ position: 'absolute', left: BTN.x - BOX0.x - 56, top: BTN.y - BOX0.y - 18, width: 112, height: 36, borderRadius: 8, background: '#fff', opacity: flash * 0.5, mixBlendMode: 'screen' }} />
          ) : null}
        </div>
        {f >= CLICK && f < CLICK + 10 ? (
          <div style={{ position: 'absolute', left: BTN.x - 56 - 24 * ring, top: BTN.y - 18 - 24 * ring, width: 112 + 48 * ring, height: 36 + 48 * ring, borderRadius: 10 + 24 * ring, border: `2px solid ${LIME}`, opacity: 1 - ring, boxSizing: 'border-box' }} />
        ) : null}

        {/* the three primitives of the stack mark drop onto the tile */}
        <div style={{ position: 'absolute', left: MARK_L, top: CY - ICON / 2, width: ICON, height: ICON }}>
          <svg width={ICON} height={ICON} viewBox="0 0 150 150" style={{ overflow: 'visible' }}>
            {PIECES.map((p, i) => {
              if (f < DROPS[i]) return null;
              const s = spring({ frame: f - DROPS[i], fps, config: { damping: 12, stiffness: 110, mass: 0.85 } });
              const y = interpolate(s, [0, 1], [-260, 0]);
              const col = s > 0.97 ? '#000' : interpolate(s, [0.6, 0.97], [0, 1], clampOpt) > 0.5 ? '#000' : LIME;
              const sc = SZ / 24;
              return (
                <g key={i} transform={`translate(${(ICON - SZ) / 2} ${(ICON - SZ) / 2 + y}) scale(${sc})`} opacity={interpolate(f - DROPS[i], [0, 3], [0, 1], clampOpt)}>
                  <path d={p.d} fill={p.stroke ? 'none' : col} stroke={p.stroke ? col : 'none'} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                </g>
              );
            })}
          </svg>
        </div>

        <div style={{ position: 'absolute', left: MARK_L + ICON + GAP, top: CY, transform: 'translateY(-50%)', fontFamily: FONT, fontWeight: 900, fontSize: FS, lineHeight: 1, letterSpacing: '-0.02em', display: 'flex' }}>
          {WORD.split('').map((ch, i) => {
            const delay = Math.round(LETTER0 + i * 1.8);
            const t = interpolate(f, [delay, delay + 8], [0, 1], { ...clampOpt, easing: Easing.bezier(0.2, 0.75, 0.3, 1) });
            return (
              <span key={i} style={{ color: i >= DOT ? LIME : '#fff', opacity: t, transform: `scale(${1.35 - 0.35 * t})`, filter: `blur(${(1 - t) * 8}px)`, display: 'inline-block', whiteSpace: 'pre' }}>{ch}</span>
            );
          })}
        </div>
      </AbsoluteFill>

      <div style={{ position: 'absolute', left: cx, top: cy, opacity: cursorGone * fadeIn, transform: `scale(${press})`, zIndex: 50 }}>
        <svg width={40} height={44} viewBox="0 0 40 44">
          <path d="M4 2 L4 34 L13 26 L19 40 L26 37 L20 23 L32 22 Z" fill="#fff" stroke={BG} strokeWidth={2} />
        </svg>
      </div>
    </AbsoluteFill>
  );
};
