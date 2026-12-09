// CHAPTERS 1,3,5: integration-hub-map (ui-entrance, the FRESH protagonist). Old page flips 180 deg into the new hub page, five tiles pop in the
// same frame, then five light pipes connect in the same frame (two-beat), pulses keep flowing hub-ward.
// Kept from demo v8: flip f14-49 (35f) Easing.out(cubic) one move, side-edge bloom 2f pulse [19,21,23,27]->[0,1,.25,0], zoom [2.05,1.95,1.1,1.0] over [0,14,58,96],
// tIcon 52 for all tiles, tPipe 62 for all pipes (+10f), GROW 9f, flow dash 18/56 at 4.6px/f with per-pipe phase, breathe after all on,
// double-face card (backface hidden), userSpaceOnUse gradients/filter (zero-bbox pit), neon outline rects background.
// Changed: faces/tiles are REAL screenshot crops (front = a crop of the step image, back = the whole step image; tiles = 5 more crops, no brand icons drawn),
// panel 960x600 (aspect of the screenshot) with pipe ends re-laid for it and final pan 0, lime/white rainbow instead of purple, bg #05070b.
import React, { useId } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { rand } from '../../../Motion';
import type { StudioSfx } from '../../StudioFilm';
import { Crop, LIME, Pill, Stage, stepOf } from './common';

export type C3 = [number, number, number];
const PW = 960, PH = 600, TW = 220, TH = 138;
const poly = (pts: [number, number][]) => ({ d: 'M ' + pts.map((p) => p.join(' ')).join(' L '), len: pts.slice(1).reduce((a, p, k) => a + Math.hypot(p[0] - pts[k][0], p[1] - pts[k][1]), 0), pts });
const TILES: [number, number][] = [[200, 170], [170, 780], [960, 120], [1720, 170], [1750, 780]];
const PIPES = [
  poly([[200, 239], [200, 420], [480, 420]]),
  poly([[280, 780], [480, 780]]),
  poly([[960, 189], [960, 240]]),
  poly([[1720, 239], [1720, 420], [1440, 420]]),
  poly([[1640, 780], [1440, 780]]),
];
const T_ICON = 52, T_PIPE = 62, GROW = 9;
const RECTS = Array.from({ length: 9 }, (_, i) => ({
  x: [560, 1250, 60, 1700, 1150, 560, 1300, 1000, 300][i], y: [60, 70, 520, 480, 930, 960, 960, 930, 500][i],
  w: 90 + rand(i * 3) * 60, h: 60 + rand(i * 3 + 1) * 50, ph: rand(i * 3 + 2) * Math.PI * 2,
}));

export const hubSfx = (): StudioSfx[] => [
  { at: 12, src: 'swoosh-quick', vol: 0.32 }, { at: 21, src: 'transition-snap', vol: 0.3 }, { at: T_ICON, src: 'sparkle', vol: 0.22 }, { at: T_PIPE, src: 'sparkle-touch', vol: 0.25 },
];

export const Hub: React.FC<{ i: number; front: C3; tiles: C3[] }> = ({ i, front, tiles }) => {
  const f = useCurrentFrame();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { file } = stepOf(i);
  const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  const zoom = interpolate(f, [0, 14, 58, 96], [2.05, 1.95, 1.1, 1.0], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const rotY = interpolate(f, [14, 49], [0, 180], { ...cl, easing: Easing.out(Easing.cubic) });
  const panX = interpolate(f, [0, 18, 55, 96], [130, 120, 30, 0], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const panY = interpolate(f, [0, 18, 55, 96], [120, 110, 30, 0], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const bloom = interpolate(f, [19, 21, 23, 27], [0, 1, 0.25, 0], cl);
  const allOn = T_PIPE + GROW;
  const breathe = f > allOn ? 0.5 + 0.5 * Math.sin((f - allOn) * 0.16) : 0;
  const glow = bloom * 1.1 + breathe * 0.2;
  const mapIn = interpolate(f, [34, 60], [0, 1], cl);
  const edge = `0 0 ${40 + glow * 110}px rgba(255,255,255,${0.2 + glow * 0.5}), 0 0 ${60 + glow * 120}px ${LIME}${Math.round((0.25 + glow * 0.4) * 255).toString(16).padStart(2, '0')}`;
  return (
    <Stage bg="#05070b">
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 50%, rgba(217,255,0,0.07), transparent 62%)' }} />
      {RECTS.map((r, k) => {
        const on = interpolate(f, [36 + k * 4, 52 + k * 4], [0, 1], cl);
        const a = on * (0.65 + 0.35 * Math.sin(f * 0.11 + r.ph)) * (f > 100 ? 0.55 : 1);
        return <div key={k} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: 12, border: `2.5px solid rgba(217,255,0,${0.7 * a})`, boxShadow: `0 0 18px rgba(217,255,0,${0.5 * a}), inset 0 0 14px rgba(217,255,0,${0.25 * a})` }} />;
      })}
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, opacity: mapIn }}>
        <defs>
          {PIPES.map((p, k) => {
            const a = p.pts[0], b = p.pts[p.pts.length - 1];
            return (
              <linearGradient key={k} id={`g-${uid}-${k}`} gradientUnits="userSpaceOnUse" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1] + (a[1] === b[1] ? 0.01 : 0)}>
                <stop offset="0%" stopColor="#f4ff8a" /><stop offset="35%" stopColor={LIME} /><stop offset="65%" stopColor="#a6ff00" /><stop offset="100%" stopColor="#ffffff" />
              </linearGradient>
            );
          })}
          <filter id={`pg-${uid}`} filterUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080"><feGaussianBlur stdDeviation="8" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {PIPES.map((p, k) => {
          const grow = interpolate(f, [T_PIPE, T_PIPE + GROW], [0, 1], { ...cl, easing: Easing.out(Easing.quad) });
          if (grow <= 0) return null;
          const dashOn = p.len * grow;
          const pulse = f > allOn ? 0.78 + 0.22 * Math.sin((f - allOn) * 0.16 + k) : 1;
          const flowOffset = -((f - T_PIPE) * 4.6 + k * 37);
          const flowIn = interpolate(f, [T_PIPE + GROW, T_PIPE + GROW + 8], [0, 1], cl);
          return (
            <g key={k} filter={`url(#pg-${uid})`}>
              <path d={p.d} fill="none" stroke={`url(#g-${uid}-${k})`} strokeWidth={17} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${dashOn} ${p.len + 60}`} opacity={0.92 * pulse} />
              <path d={p.d} fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${dashOn} ${p.len + 60}`} opacity={0.85 * pulse} />
              {grow >= 1 && flowIn > 0 && (<>
                <path d={p.d} fill="none" stroke="#fff" strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="18 56" strokeDashoffset={flowOffset} opacity={0.95 * flowIn} />
                <path d={p.d} fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth={24} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="18 56" strokeDashoffset={flowOffset} opacity={0.55 * flowIn} />
              </>)}
            </g>
          );
        })}
      </svg>
      {TILES.map((c, k) => {
        const appear = interpolate(f, [T_ICON, T_ICON + 12], [0, 1], { ...cl, easing: Easing.out(Easing.cubic) });
        const on = interpolate(f, [T_PIPE, T_PIPE + 10], [0.15, 1], cl) * (f > allOn ? 0.8 + 0.2 * breathe : 1);
        if (appear <= 0) return null;
        const t = tiles[k];
        return (
          <div key={k} style={{ position: 'absolute', left: c[0] - TW / 2, top: c[1] - TH / 2, opacity: appear, transform: `translateY(${(1 - appear) * 24}px) scale(${0.9 + on * 0.1})` }}>
            <Crop file={file} x={t[0]} y={t[1]} w={t[2]} scale={TW / t[2]} style={{ borderRadius: 22, boxShadow: `0 0 0 3px ${LIME}, 0 0 ${16 + on * 40}px rgba(217,255,0,${0.2 + on * 0.5})` }} />
          </div>
        );
      })}
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', perspective: 1500 }}>
        <div style={{ transform: `translate(${panX}px, ${panY}px) rotateY(${rotY}deg) scale(${zoom})`, position: 'relative', transformStyle: 'preserve-3d', width: PW, height: PH }}>
          <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', borderRadius: 16, overflow: 'hidden', boxShadow: edge }}>
            <Crop file={file} x={front[0]} y={front[1]} w={front[2]} scale={PW / front[2]} />
          </div>
          <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', transform: 'rotateY(180deg)', borderRadius: 16, overflow: 'hidden', boxShadow: `${edge}, 0 0 0 3px ${LIME}` }}>
            <Crop file={file} x={0} y={0} w={1440} scale={PW / 1440} />
          </div>
          <div style={{ position: 'absolute', inset: -6, borderRadius: 20, background: '#fff', opacity: Math.min(0.96, bloom * 1.05), filter: 'blur(5px)', pointerEvents: 'none', transform: rotY > 90 ? 'rotateY(180deg) translateZ(1px)' : 'translateZ(1px)', backfaceVisibility: 'hidden' }} />
        </div>
      </AbsoluteFill>
      {bloom > 0.02 && (
        <AbsoluteFill style={{ pointerEvents: 'none' }}>
          <div style={{ position: 'absolute', left: 300, top: 60, width: 1100, height: 900, background: 'radial-gradient(closest-side, rgba(255,255,255,0.98), rgba(247,255,200,0.75) 42%, rgba(217,255,0,0.4) 68%, transparent 88%)', filter: 'blur(26px)', opacity: Math.min(1, bloom) }} />
          <div style={{ position: 'absolute', left: 1150, top: 150, width: 700, height: 620, background: 'radial-gradient(closest-side, rgba(217,255,0,0.7), rgba(166,255,0,0.3) 60%, transparent 85%)', filter: 'blur(34px)', opacity: bloom * 0.9 }} />
        </AbsoluteFill>
      )}
      <Pill i={i} />
    </Stage>
  );
};
