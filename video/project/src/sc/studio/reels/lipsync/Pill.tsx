// STEPS 1-3: glass-pill-dictation-typing (interaction). A fixed-width glass pill (a REAL crop of the step screenshot) pops in at 1.25x and
// settles; a lime light inside it (dark left -> bright right) burns off while a caret types the crop in character by character; it ends as a
// neutral dark glass bar. Then the pill opens up (window grows + page scale pulls back) into the full annotated screenshot.
// Kept (GlassPillDictationTyping.tsx, 50f timeline t = f/50): pop scale 1.25 -> 1 over t 0..0.22 outCubic, opacity jumps in t 0..0.025,
// caret leads at t 0.025, 18 characters revealed uniformly over t 0.06..0.73 (floor(seg*18 + 1e-6)), caret gone t 0.75..0.8, light
// g = 1 - seg(.08,.76,inOutQuad) driving: inner gradient (0 -> .35 @42% -> .95 @100%), inner ring .16+.1g, inner top light .03+.04g,
// outer glow 26g px / .28g. Pill is the quietest beat: no extra motion on it.
// Changed: ACCENT = brand lime (217,255,0); the "text" being typed is the screenshot's own pixels revealed left -> right in 18 steps
// (clip-path), never retyped; light is a screen-blend layer over the crop (the crop is opaque); the pill is 1.9x-scaled crop instead of a
// 46px bar (so the real controls stay readable); the wave icon is dropped (the real UI is the content). Extra: pull-back after the settle.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { BASE, GuideImgAt, Pill, cl, outCubic, stepOf, hex } from './common';

const ACC = '217,255,0';
const N = 18; // characters
const PB0 = 56, PB1 = 90; // pull-back window (shot-local frames)
const ease3 = Easing.inOut(Easing.cubic);
const seg = (t: number, a: number, b: number, e: (x: number) => number = (x) => x) => e(Math.min(1, Math.max(0, (t - a) / (b - a))));
export const pillSfx = (): StudioSfx[] => [{ at: 0, src: 'transition-soft', vol: 0.3 }, { at: 3, src: 'keyboard', vol: 0.22, dur: 34 }, { at: PB0 + 2, src: 'swoosh-quick', vol: 0.28 }];

export type PillRegion = { x: number; y: number; w: number; h: number };

export const GlassPill: React.FC<{ i: number; region: PillRegion; k?: number }> = ({ i, region, k = 1.9 }) => {
  const f = useCurrentFrame();
  const { file } = stepOf(i);
  const t = f / 50;
  const s = 1.25 - 0.25 * seg(t, 0, 0.22, (x) => 1 - Math.pow(1 - x, 3));
  const op = seg(t, 0, 0.025);
  const n = Math.floor(seg(t, 0.06, 0.73) * N + 1e-6);
  const caretO = seg(t, 0.025, 0.045) * (1 - seg(t, 0.75, 0.8));
  const g = 1 - seg(t, 0.08, 0.76, (x) => (x < 0.5 ? 2 * x * x : -1 + (4 - 2 * x) * x));
  const u = interpolate(f, [PB0, PB1], [0, 1], { ...cl, easing: ease3 });
  const { x, y, w, h } = region;
  const cx = x + w / 2, cy = y + h / 2;
  const kk = k + (1.2 - k) * u; // css px per source px
  const Px = 960 + (96 + cx * 1.2 - 960) * u, Py = 540 + (cy * 1.2 - 540) * u; // where the region centre sits on screen
  const pw = w * kk, ph = h * kk;
  const wl = (Px - pw / 2) * (1 - u), wt = (Py - ph / 2) * (1 - u); // window rect -> full screen
  const ww = pw + (1920 - pw) * u, wh = ph + (1080 - ph) * u;
  const rad = (Math.min(ph, 120) / 2) * (1 - u);
  return (
    <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${s})`, transformOrigin: '960px 540px', opacity: op }}>
        <div style={{ position: 'absolute', left: wl, top: wt, width: ww, height: wh, borderRadius: rad, overflow: 'hidden', background: '#0a0c10', boxShadow: `0 0 ${26 * g * 2}px rgba(${ACC},${0.28 * g * (1 - u)})` }}>
          <div style={{ position: 'absolute', inset: 0, clipPath: u > 0 ? 'none' : `inset(0 ${100 * (1 - n / N)}% 0 0)` }}>
            <GuideImgAt file={file} left={Px - cx * kk - wl} top={Py - cy * kk - wt} scale={kk} />
          </div>
          {/* inner lime light, dark left -> bright right, burns off with the typing */}
          <div style={{ position: 'absolute', inset: 0, opacity: g, mixBlendMode: 'screen', pointerEvents: 'none', background: `linear-gradient(90deg, rgba(${ACC},0) 0%, rgba(${ACC},.35) 42%, rgba(${ACC},.95) 100%)` }} />
          <div style={{ position: 'absolute', inset: 0, borderRadius: rad, pointerEvents: 'none', boxShadow: `inset 0 0 0 1px rgba(255,255,255,${(0.16 + 0.1 * g) * (1 - u)}), inset 0 14px 22px rgba(255,255,255,${(0.03 + 0.04 * g) * (1 - u)})` }} />
          {u === 0 && <div style={{ position: 'absolute', left: `${(100 * n) / N}%`, top: '24%', width: 3, height: '52%', marginLeft: -2, borderRadius: 2, background: '#eaeaec', opacity: caretO, boxShadow: `0 0 10px ${'#d9ff00'}${hex(0.6)}` }} />}
        </div>
      </div>
      <Pill i={i} from={4} />
    </AbsoluteFill>
  );
};
