import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg } from '../../StudioFilm';
import { studioById } from '../../data';

export const STU = studioById('leadfinder');
export const DIR = 'leadfinder'; // public/studio/<dir> (data2 dir is 'lead-finder'; the files live under leadfinder)
export const stepFile = (n: number) => STU.steps[n - 1].file;

/** Near-black patches (css px of the 1440x900 shot) over text the masking pass missed: phone numbers, e-mail, OpenStreetMap credits. */
type P = { l: number; t: number; w: number; h: number; c: string };
export const PATCHES: Record<string, P[]> = {
  'selected-business-and-website-research': [
    { l: 115, t: 389, w: 94, h: 15, c: 'rgb(30,33,18)' }, // phone in "Selected" header
    { l: 133, t: 653, w: 89, h: 15, c: 'rgb(17,17,17)' }, // Phones: value
    { l: 128, t: 670, w: 157, h: 15, c: 'rgb(17,17,17)' }, // Emails: value
  ],
  'search-data-source': [
    { l: 94, t: 496, w: 153, h: 14, c: 'rgb(17,17,17)' }, // NOT LISTED IN OPENSTREETMAP
    { l: 81, t: 735, w: 487, h: 14, c: 'rgb(10,10,10)' }, // OpenStreetMap credit footer
  ],
};

/** 1440x900 guide screenshot with the safety patches applied. */
export const Shot: React.FC<{ file: string; style?: React.CSSProperties }> = ({ file, style }) => (
  <div style={{ position: 'relative', width: 1440, height: 900, ...style }}>
    <GuideImg studio={DIR} file={file} />
    {(PATCHES[file] ?? []).map((p, i) => <div key={i} style={{ position: 'absolute', left: p.l, top: p.t, width: p.w, height: p.h, background: p.c }} />)}
  </div>
);

export const Stage: React.FC<{ bg?: string; children: React.ReactNode }> = ({ bg = BRAND.bg, children }) => (
  <AbsoluteFill style={{ background: bg, overflow: 'hidden', fontFamily: BRAND.font }}>{children}</AbsoluteFill>
);

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const mixHex = (a: string, b: string, t: number) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',')})`;
};

/** A real crop of a guide screenshot: css rect (x,y,w,h) of the 1440x900 shot, drawn at zoom s (layout-level zoom keeps text sharp). */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; s?: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, s = 1, style }) => (
  <div style={{ width: w * s, height: h * s, overflow: 'hidden', ...style }}>
    <div style={{ zoom: s, width: w, height: h, overflow: 'hidden', position: 'relative' }}>
      <div style={{ position: 'absolute', left: -x, top: -y }}><Shot file={file} /></div>
    </div>
  </div>
);
