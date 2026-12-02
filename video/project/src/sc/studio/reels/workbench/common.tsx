// Shared surface for the Workbench reel: the real masked step screenshots (1440x900 CSS px) inside a camera rig, step pill, patches.
import React from 'react';
import { AbsoluteFill, Easing, interpolate } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ID = 'workbench';
export const STEPS = studioById(ID).steps;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const PANEL = 'rgb(29,29,31)'; // sampled from the same frames (library / inspector panel)
export const TRACK = 'rgb(26,25,28)'; // timeline track area
export const LIB = 'rgb(19,18,21)'; // library column
export const CHAT = 'rgb(13,12,15)'; // chat panel body

export const stepFile = (n: number) => STEPS[n - 1].file;

/** Near-black patches over leftover counts / error line (css rects, sampled colour from the same frame). */
const PATCHES: { file?: string; x: number; y: number; w: number; h: number; c: string }[] = [
  { x: 74, y: 551, w: 216, h: 74, c: LIB }, // "154 motion cards (4 tunable) ..." footer text, every frame
  { file: 'library-media-motion-sound-themes', x: 262, y: 343, w: 26, h: 20, c: LIB }, // "4" count next to the Workbench group
  { file: 'edit-with-ai-chat', x: 1144, y: 380, w: 296, h: 24, c: CHAT }, // partial error line in the chat panel
];

export const Shot: React.FC<{ file: string; dim?: number; style?: React.CSSProperties }> = ({ file, dim = 1, style }) => (
  <div style={{ position: 'relative', width: 1440, height: 900, filter: dim < 1 ? `brightness(${dim})` : undefined, ...style }}>
    <GuideImg studio={ID} file={file} />
    {PATCHES.filter((p) => !p.file || p.file === file).map((p, i) => (
      <div key={i} style={{ position: 'absolute', left: p.x, top: p.y, width: p.w, height: p.h, background: p.c }} />
    ))}
  </div>
);

export type Cam = { cx: number; cy: number; z: number };
export type Key = Cam & { f: number };
export const camAt = (f: number, keys: Key[]): Cam => {
  if (f <= keys[0].f) return keys[0];
  for (let i = 1; i < keys.length; i++) {
    if (f <= keys[i].f) {
      const a = keys[i - 1], b = keys[i];
      const t = Easing.inOut(Easing.cubic)((f - a.f) / (b.f - a.f));
      return { cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t, z: a.z + (b.z - a.z) * t };
    }
  }
  return keys[keys.length - 1];
};

/** Camera rig: the 1440x900 screenshot at base scale B*z, point (cx,cy) of the shot at screen (sx,sy). Children live in shot css coords. */
export const Stage: React.FC<{ file: string; cam: Cam; base?: number; sx?: number; sy?: number; dim?: number; shot?: React.ReactNode; children?: React.ReactNode; outline?: boolean }> = ({ file, cam, base = 1.1, sx = 960, sy = 585, dim = 1, shot, children, outline = true }) => {
  const s = base * cam.z;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse 1200px 800px at 50% 55%, #0c1118, ${BRAND.bg} 75%)`, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1440, height: 900, transformOrigin: '0 0', transform: `translate(${sx - cam.cx * s}px, ${sy - cam.cy * s}px) scale(${s})` }}>
        <div style={{ position: 'absolute', inset: -3, borderRadius: 16, border: `3px solid ${BRAND.lime}`, boxShadow: `0 0 36px ${BRAND.lime}55`, opacity: outline ? 0.9 : 0, pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', inset: 0, borderRadius: 12, overflow: 'hidden' }}>{shot ?? <Shot file={file} dim={dim} />}</div>
        {children}
      </div>
    </AbsoluteFill>
  );
};

export const Pill: React.FC<{ n: number; f: number }> = ({ n, f }) => {
  const op = interpolate(f, [4, 14], [0, 1], clamp);
  return (
    <div style={{ position: 'absolute', top: 12, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: op, transform: `translateY(${(1 - op) * -14}px)`, pointerEvents: 'none' }}>
      <StepPill n={n} label={STEPS[n - 1].label} />
    </div>
  );
};
