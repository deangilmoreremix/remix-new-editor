import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ID = 'contentlib';
export const ST = studioById(ID);
export const BASE = '#030303';
export const LIME = BRAND.lime;
export const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const oc = Easing.out(Easing.cubic);
export const ioc = Easing.inOut(Easing.cubic);
export const stepOf = (i: number) => ({ n: i + 1, file: ST.steps[i].file, label: ST.steps[i].label });
export const FILES = ST.steps.map((s) => s.file);

type Patch = { x: number; y: number; w: number; h: number; bg: string };
// near-black patches (css px of the 1440x900 screenshot) over the "N items" counter, sampled from the same frame
const cnt = (bg: string): Patch => ({ x: 94, y: 337, w: 56, h: 22, bg });
const PATCHES: Record<string, Patch[]> = {
  overview: [cnt('#050505')],
  'browse-stock-media': [cnt('#030303')],
  preview: [cnt('#000000')],
  upload: [cnt('#030303')],
  'save-to-content': [cnt('#030303')],
  // counter + the "Saved - <model>" caption on the first card
  'remove-delete': [cnt('#030303'), { x: 112, y: 545, w: 82, h: 15, bg: 'linear-gradient(to right,#28282a,#1b2024 50%,#10151a)' }],
};

/** A masked screenshot at `s` layout px per css px (texture is 2x css, so s <= ~1.9 stays sharp). */
export const Shot: React.FC<{ file: string; s: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ file, s, style, children }) => (
  <div style={{ position: 'relative', width: 1440 * s, height: 900 * s, ...style }}>
    <GuideImg studio={ID} file={file} style={{ width: 1440 * s, height: 900 * s }} />
    {(PATCHES[file] ?? []).map((p, i) => (
      <div key={i} style={{ position: 'absolute', left: p.x * s, top: p.y * s, width: p.w * s, height: p.h * s, background: p.bg }} />
    ))}
    {children}
  </div>
);

/** Place css point (cx,cy) of the screenshot at stage point (tx,ty). */
export const ShotAt: React.FC<{ file: string; s: number; cx: number; cy: number; tx: number; ty: number; style?: React.CSSProperties }> = ({ file, s, cx, cy, tx, ty, style }) => (
  <Shot file={file} s={s} style={{ position: 'absolute', left: tx - cx * s, top: ty - cy * s, ...style }} />
);

/** Whole screenshot at 1.2x, centred on the 1920x1080 stage. */
export const Page: React.FC<{ file: string }> = ({ file }) => <Shot file={file} s={1.2} style={{ position: 'absolute', left: 96, top: 0 }} />;

/** A window onto the screenshot: css point (cx,cy) at the stage centre. */
export const View: React.FC<{ file: string; s: number; cx: number; cy: number }> = ({ file, s, cx, cy }) => <ShotAt file={file} s={s} cx={cx} cy={cy} tx={960} ty={540} />;

export const Stage: React.FC<{ bg?: string; children?: React.ReactNode }> = ({ bg = BASE, children }) => (
  <AbsoluteFill style={{ background: bg, overflow: 'hidden' }}>{children}</AbsoluteFill>
);

export const Pill: React.FC<{ i: number; from?: number; hideFrom?: number }> = ({ i, from = 4, hideFrom }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [from, from + 8], [0, 1], { ...cl, easing: oc });
  const h = hideFrom == null ? 1 : interpolate(f, [hideFrom, hideFrom + 6], [1, 0], cl);
  const s = stepOf(i);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 972, display: 'flex', justifyContent: 'center', opacity: p * h, transform: `translateY(${(1 - p) * 18}px)`, zIndex: 50 }}>
      <StepPill n={s.n} label={s.label} />
    </div>
  );
};

export const hh = (n: number) => { const s = Math.sin(n * 127.3 + 3.1) * 43758.5453; return s - Math.floor(s); };
