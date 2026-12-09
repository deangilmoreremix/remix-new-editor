import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const STUDIO_ID = 'videorender';
const ST = studioById(STUDIO_ID);
export const STUDIO_NAME = ST.name;
export const stepOf = (i: number) => ({ n: i + 1, label: ST.steps[i].label, file: ST.steps[i].file });
export const LIME = BRAND.lime;
export const BG = BRAND.bg;
export const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const outCubic = Easing.out(Easing.cubic);

/** page (1440x900 css) drawn at S css px per page px, left offset PX in the 1920x1080 frame */
export const S = 1.2;
export const PX = 96;

/** Own near-black patches (page css px, colours sampled from the same frame) over leftover brand/provider names and the "OpenAI" line. */
type M = { x: number; y: number; w: number; h: number; c: string };
const REND = (y: number, c: string, h = 22): M => ({ x: 140, y, w: 54, h, c });
const HIGGS = (y: number): M => ({ x: 1120, y, w: 116, h: 22, c: '#0d0d0d' });
export const MASKS: Record<string, M[]> = {
  overview: [REND(537, '#181f20', 24)],
  'choosing-a-video': [REND(196, '#101413'), HIGGS(788)],
  'output-settings': [REND(227, '#0f1314'), HIGGS(820)],
  'queue-render': [REND(537, '#101315', 24)],
  'export-video': [REND(499, '#12181a', 18)],
  'personalization-overlays': [{ x: 88, y: 836, w: 196, h: 36, c: '#0a0a0a' }],
};

/** A window (x,y,w,h in page css px) of a masked screenshot at k css px per page px, with our patches applied. Sized w*k x h*k. */
export const Win: React.FC<{ file: string; x: number; y: number; w: number; h: number; k: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ file, x, y, w, h, k, style, children }) => (
  <div style={{ position: 'relative', width: w * k, height: h * k, overflow: 'hidden', flex: 'none', ...style }}>
    <div style={{ position: 'absolute', left: -x * k, top: -y * k, width: 1440 * k, height: 900 * k }}>
      <GuideImg studio={STUDIO_ID} file={file} style={{ width: 1440 * k, height: 900 * k }} />
      {(MASKS[file] ?? []).map((m, i) => <div key={i} style={{ position: 'absolute', left: m.x * k, top: m.y * k, width: m.w * k, height: m.h * k, background: m.c }} />)}
    </div>
    {children}
  </div>
);

/** Step pill in the empty top bar. */
export const Pill: React.FC<{ i: number; from?: number }> = ({ i, from = 6 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [from, from + 10], [0, 1], { ...CL, easing: outCubic });
  const s = stepOf(i);
  if (p <= 0.001) return null;
  return <div style={{ position: 'absolute', left: 250, top: -2, zIndex: 80, opacity: p, transformOrigin: '0 0', transform: `translateY(${(1 - p) * -14}px) scale(0.88)` }}><StepPill n={s.n} label={s.label} /></div>;
};
