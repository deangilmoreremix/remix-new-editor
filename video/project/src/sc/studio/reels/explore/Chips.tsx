// PROCESS (reused): chip-grid-single-select-blackout (interaction). Variant here (not the earlier text-pill form): the five "chips" are REAL screenshot
// tiles (cards / captions / prompt cards of the step), lime-lit press instead of a white->black flip.
// Kept from ChipGridSingleSelectBlackout.tsx: 3+2 centred grid, fade-in stagger .05+i*.028 (each .04, outQuad), selection at ~.40 of the shot, ONE
// frame of grey press flash rgba(120,120,120,.5), then 5 f linear state change, 1->1.04->1 sine bounce (pr over .067), the other four drop to 18% and
// their transform stays 'none' (positions never move), 'gone' at +.30, selected lifts at +.30..+.42 inOutCubic, translating back to the centre line
// (cx measured analytically once, from the known layout) and scale -> .82, then the result row appears and reveals.
// Changed: "blackout" = border/glow to lime (a screenshot tile cannot be inverted without destroying the real frame); the result row is a real crop
// (the highlighted heading) revealed by a left-to-right sweep instead of word-by-word darkening; timeline = demo's 150 f scaled by 148/150.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import type { StudioSfx } from '../../StudioFilm';
import { LIME, Pill, Stage, View } from './common';

export const chipSfx = (): StudioSfx[] => [{ at: 6, src: 'transition-soft', vol: 0.18 }, { at: 60, src: 'click-camera', vol: 0.4 }, { at: 104, src: 'swoosh-quick', vol: 0.25 }];

export type Tile = [number, number, number, number]; // css x,y,w,h of the screenshot
const FS = 0.4, GAP = 30;

export const Chips: React.FC<{ i: number; file: string; tiles: Tile[]; sel: number; s: number; formula: Tile; fs: number }> = ({ i, file, tiles, sel, s, formula, fs }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 150);
  const tw = tiles[0][2] * s, th = tiles[0][3] * s;
  const rowsTop = 540 - (th * 2 + GAP) / 2 + 20;
  const rowW = (n: number) => n * tw + (n - 1) * GAP;
  const pos = tiles.map((_, k) => { const row = k < 3 ? 0 : 1, n = row === 0 ? 3 : tiles.length - 3, col = k - (row ? 3 : 0); return { x: 960 - rowW(n) / 2 + col * (tw + GAP), y: rowsTop + row * (th + GAP) }; });
  const selC = { x: pos[sel].x + tw / 2, y: pos[sel].y + th / 2 };
  const cx = 960 - selC.x, cyT = 330 - selC.y;
  const capShow = seg(t, FS + 0.36, FS + 0.42), sweep = seg(t, FS + 0.37, 0.9, E.inOutQuad);
  const fw = formula[2] * fs, fh = formula[3] * fs;
  return (
    <Stage>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 45%, #0f141c 0%, #05070b 70%)' }} />
      {tiles.map((tl, k) => {
        const d = 0.05 + k * 0.028;
        const inP = seg(t, d, d + 0.04, E.outQuad);
        let opacity: number | string = inP, transform = 'none', flash = 0, lit = 0;
        if (k === sel) {
          flash = seg(t, FS, FS + 0.006) * (1 - seg(t, FS + 0.006, FS + 0.014));
          lit = seg(t, FS + 0.008, FS + 0.04);
          const pr = seg(t, FS + 0.008, FS + 0.075);
          const sc = 1 + Math.sin(pr * Math.PI) * 0.04 * (pr > 0 ? 1 : 0);
          const lift = seg(t, FS + 0.3, FS + 0.42, E.inOutCubic);
          transform = `translate(${(cx * lift).toFixed(2)}px,${(cyT * lift).toFixed(2)}px) scale(${(sc * lerp(lift, 1, 0.82)).toFixed(4)})`;
        } else {
          const fade = seg(t, FS + 0.008, FS + 0.075, E.outQuad), gone = seg(t, FS + 0.3, FS + 0.35, E.outQuad);
          opacity = (inP * lerp(fade, 1, 0.18) * (1 - gone)).toFixed(3);
        }
        return (
          <div key={k} style={{ position: 'absolute', left: pos[k].x, top: pos[k].y, width: tw, height: th, borderRadius: 22, overflow: 'hidden', opacity, transform, border: `2px solid rgba(255,255,255,${0.14 + 0.0 * lit})`, boxShadow: lit > 0 ? `0 0 0 ${3 * lit}px ${LIME}, 0 0 ${46 * lit}px ${LIME}${Math.round(150 * lit).toString(16).padStart(2, '0')}` : '0 10px 30px rgba(0,0,0,.5)', boxSizing: 'border-box' }}>
            <View file={file} x={tl[0]} y={tl[1]} w={tl[2]} h={tl[3]} s={s} />
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(120,120,120,.5)', opacity: flash }} />
          </div>
        );
      })}
      <div style={{ position: 'absolute', left: 960 - fw / 2, top: 640, width: fw, height: fh, borderRadius: 16, boxShadow: '0 0 0 2px rgba(255,255,255,.14)', opacity: capShow, WebkitMaskImage: `linear-gradient(90deg,#000 ${sweep * 110 - 10}%,transparent ${sweep * 110 + 10}%)`, maskImage: `linear-gradient(90deg,#000 ${sweep * 110 - 10}%,transparent ${sweep * 110 + 10}%)` }}>
        <View file={file} x={formula[0]} y={formula[1]} w={formula[2]} h={formula[3]} s={fs} />
      </div>
      <Pill i={i} />
    </Stage>
  );
};
