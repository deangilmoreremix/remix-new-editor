// Shared bits for the Image to Video reel: crop helper over the real masked screenshots, step pill, frame styling.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, seg } from '../../../Motion';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const ID = 'imagetovideo';
export const ST = studioById(ID);
export const LIME = BRAND.lime;
export const BG = 'radial-gradient(1300px 760px at 50% 45%, #0b1019 0%, #06080d 60%, #05070b 100%)';
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const FILE = (n: number) => ST.steps[n - 1].file;

/** Rects (css px of the 1440x900 screenshot) that get a near-black patch over anything the masking pass missed. */
export const PATCHES: Record<string, [number, number, number, number, string?][]> = {
  // masking pass left the "188" count, model chips and the models grid in these files: near-black patches sampled from the same frames
  overview: [[533, 472, 200, 62, '#151515'], [243, 610, 1022, 290, '#0b0b0b']],
  'highlight-cards': [[533, 468, 200, 62, '#151515'], [243, 603, 1022, 297, '#0b0b0b']],
  'example-animations': [[290, 407, 80, 28, '#171717'], [615, 407, 96, 28, '#171717'], [940, 407, 80, 28, '#171717'], [290, 538, 101, 29, '#171717'], [615, 538, 107, 29, '#171717']],
};

export type Rect = [number, number, number, number]; // x, y, w, h in screenshot css px

/** A crop of a real screenshot, drawn at zoom z (CSS zoom = crisp; z <= ~1.9). */
export const Crop: React.FC<{ file: string; r: Rect; z: number; round?: number; rim?: boolean; style?: React.CSSProperties }> = ({ file, r, z, round = 14, rim = true, style }) => {
  const [x, y, w, h] = r;
  return (
    <div style={{ position: 'relative', width: w * z, height: h * z, borderRadius: round, overflow: 'hidden', background: '#07090e', boxShadow: rim ? `0 0 0 2px ${LIME}aa, 0 0 34px ${LIME}30` : undefined, ...style }}>
      <div style={{ zoom: z, position: 'absolute', left: 0, top: 0, width: w, height: h, overflow: 'hidden' }}>
        <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -x, top: -y }} />
        {(PATCHES[file] ?? []).map((p, i) => <div key={i} style={{ position: 'absolute', left: p[0] - x, top: p[1] - y, width: p[2], height: p[3], background: p[4] ?? '#0b0b0c' }} />)}
      </div>
    </div>
  );
};

export const Pill: React.FC<{ n: number }> = ({ n }) => {
  const f = useCurrentFrame();
  const p = seg(f, 4, 20, E.outCubic);
  return (
    <div style={{ position: 'absolute', left: 56, bottom: 52, opacity: p, transform: `translateY(${(1 - p) * 26}px)`, zIndex: 50 }}>
      <StepPill n={n} label={ST.steps[n - 1].label} />
    </div>
  );
};

// crop rectangles (css px of the screenshot; screenshot display px * 0.72)
export const R = {
  heroRight: [533, 80, 590, 176] as Rect,
  featCards: [268, 405, 972, 146] as Rect, // highlight-cards: the lime-framed row
  card1: [275, 418, 228, 128] as Rect,
  card3: [762, 418, 227, 128] as Rect,
  card4: [1006, 418, 227, 128] as Rect,
};
