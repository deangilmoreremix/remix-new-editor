import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ID = 'library';
const ST = studioById(ID);
export const STUDIO_NAME = ST.name;
export const stepOf = (i: number) => ({ n: i + 1, label: ST.steps[i].label, file: ST.steps[i].file });
export const LIME = BRAND.lime;
export const BG = BRAND.bg;
export const MONO = "'SF Mono',Menlo,Consolas,monospace";
export const outCubic = Easing.out(Easing.cubic);
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Patches over leftovers the masking pass missed. Rects are [x0, y0, x1, y1] in the 2000x1250 preview space of the
 * 2880x1800 texture (x0.72 = css px of the 1440x900 draw); fill is sampled from the same frame.
 */
type Patch = { r: [number, number, number, number]; fill: string; cloneDy?: number }; // cloneDy: fill with the same texture shifted by dy (preview px)
const COUNTS_A: Patch[] = [ // " . N" beside the filter chips (All / Images / Videos / Audio), steps with the wider "0" chips
  { r: [177, 394, 199, 416], fill: '#050505' }, { r: [308, 394, 334, 416], fill: '#050505' },
  { r: [448, 394, 474, 416], fill: '#050505' }, { r: [579, 394, 605, 416], fill: '#050505' },
];
const COUNTS_B: Patch[] = [
  { r: [177, 394, 199, 416], fill: '#050505' }, { r: [308, 394, 334, 416], fill: '#050505' },
  { r: [448, 394, 469, 416], fill: '#050505' }, { r: [575, 394, 597, 416], fill: '#050505' },
];
const PATCHES: Record<string, Patch[]> = {
  overview: COUNTS_A,
  'filters-and-counts': COUNTS_B,
  'search-and-sort': [...COUNTS_B, { r: [1480, 528, 1668, 572], fill: '#0a0810' }, { r: [1668, 535, 1800, 570], fill: '#0a0810', cloneDy: -36 }],
  preview: [{ r: [913, 851, 1022, 890], fill: '#030303' }],
  'quick-actions': [...COUNTS_B, { r: [150, 703, 232, 724], fill: '#1e1f22' }],
  'uploads-and-use-in-studio': COUNTS_B,
};

/** A masked guide screenshot at 1440x900 css px with the leftover patches applied. */
export const Shot: React.FC<{ file: string; style?: React.CSSProperties; children?: React.ReactNode }> = ({ file, style, children }) => (
  <div style={{ position: 'relative', width: 1440, height: 900, ...style }}>
    <GuideImg studio={ID} file={file} />
    {(PATCHES[file] ?? []).map((p, i) => (
      <div key={i} style={{ position: 'absolute', left: p.r[0] * 0.72, top: p.r[1] * 0.72, width: (p.r[2] - p.r[0]) * 0.72, height: (p.r[3] - p.r[1]) * 0.72, background: p.fill, overflow: 'hidden' }}>
        {p.cloneDy ? <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -p.r[0] * 0.72, top: -(p.r[1] + p.cloneDy) * 0.72 }} /> : null}
      </div>
    ))}
    {children}
  </div>
);

/** Screenshot page at css zoom 1.2 (1728x1080), centred: the framing every settled chapter state uses. */
export const PAGE_Z = 1.2;
export const Page: React.FC<{ file: string; children?: React.ReactNode }> = ({ file, children }) => (
  <div style={{ position: 'absolute', left: 96, top: 0, width: 1728, height: 1080, overflow: 'hidden', borderRadius: 0 }}>
    <Shot file={file} style={{ zoom: PAGE_Z }}>{children}</Shot>
  </div>
);

export const Stage: React.FC<{ children: React.ReactNode }> = ({ children }) => <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>{children}</AbsoluteFill>;

/** Step label pill. `from` = null shows it at once, no slide (continuation of the previous shot). */
export const Pill: React.FC<{ i: number; from?: number | null; fadeOut?: [number, number]; style?: React.CSSProperties }> = ({ i, from = 4, fadeOut, style }) => {
  const f = useCurrentFrame();
  const p = from === null ? 1 : interpolate(f, [from, from + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: outCubic });
  const o = fadeOut ? 1 - clamp01((f - fadeOut[0]) / (fadeOut[1] - fadeOut[0])) : 1;
  if ((from !== null && f < from) || o <= 0) return null;
  const s = stepOf(i);
  return <div style={{ position: 'absolute', left: 40, top: 28, zIndex: 50, opacity: p * o, transform: `translateY(${(1 - p) * -14}px)`, ...style }}><StepPill n={s.n} label={s.label} /></div>;
};
