import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, StepPill } from '../../StudioFilm';
import { studioById } from '../../data';

export const STUDIO_ID = 'videoagent';
const ST = studioById(STUDIO_ID);
export const STUDIO_NAME = ST.name;
export const stepOf = (i: number) => ({ n: i + 1, label: ST.steps[i].label, file: ST.steps[i].file });
export const F = { overview: 'overview', describe: 'describe-your-animation', attach: 'attach-reference-images', settings: 'settings-duration-and-fps', tune: 'follow-up-chat-tune-your-animation', render: 'render-and-download', saved: 'auto-save-to-library' };

export const LIME = BRAND.lime;
export const BG = BRAND.bg;
export const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const outCubic = Easing.out(Easing.cubic);
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Base page layout: the 1440x900 screenshot drawn at S css px per source px, centred in 1920x1080. */
export const S = 1.2;
export const PX = 96;

/** Camera for a 1440x900 page group: keep (cx,cy) of the page in the screen centre at zoom z (z=1 -> whole page, S=1.2). */
export const cam = (cx: number, cy: number, z: number) => { const k = S * z; return { k, tx: 960 - cx * k, ty: 540 - cy * k }; };

/** A group in 1440x900 page coordinates; children use screenshot CSS px. */
export const PageGroup: React.FC<{ k: number; tx: number; ty: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ k, tx, ty, children, style }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: 1440, height: 900, transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${k})`, ...style }}>{children}</div>
);

/** A window (x,y,w,h) of a screenshot in 1440 page coordinates, placed at (x,y). */
export const At: React.FC<{ file: string; x: number; y: number; w: number; h: number; style?: React.CSSProperties; inner?: React.CSSProperties; children?: React.ReactNode }> = ({ file, x, y, w, h, style, inner, children }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, overflow: 'hidden', ...style }}>
    <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left: -x, top: -y, ...inner }} />
    {children}
  </div>
);

/** A window drawn at `scale` css px per source px, not positioned. */
export const Crop: React.FC<{ file: string; x: number; y: number; w: number; h: number; scale: number; style?: React.CSSProperties }> = ({ file, x, y, w, h, scale, style }) => (
  <div style={{ position: 'relative', width: w * scale, height: h * scale, overflow: 'hidden', flex: 'none', ...style }}>
    <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left: -x * scale, top: -y * scale, width: 1440 * scale, height: 900 * scale }} />
  </div>
);

/** Whole screenshot as a 1920x1080 page (scale 1.2). */
export const Page: React.FC<{ file: string; style?: React.CSSProperties }> = ({ file, style }) => (
  <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left: PX, top: 0, width: 1728, height: 1080, ...style }} />
);

/** The render-and-download page with its lime ring patched out (a window of the same page, unlit, from the tune screenshot). Page coords. */
export const CleanRender: React.FC = () => (
  <>
    <GuideImg studio={STUDIO_ID} file={F.render} style={{ position: 'absolute', left: 0, top: 0 }} />
    <At file={F.tune} x={560} y={782} w={260} h={84} />
  </>
);

/** Page background patch (sampled from the frame). */
export const Patch: React.FC<{ x: number; y: number; w: number; h: number; c: string; r?: number }> = ({ x, y, w, h, c, r = 0 }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, background: c, borderRadius: r }} />
);

/** Step pill in the empty top bar of the page (clear of logo and title). `vis` 0..1 lets a shot hide it during camera moves. */
export const Pill: React.FC<{ i: number; from?: number; vis?: number }> = ({ i, from = 4, vis = 1 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [from, from + 8], [0, 1], { ...CL, easing: outCubic }) * vis;
  const s = stepOf(i);
  if (f < from || p <= 0.001) return null;
  return <div style={{ position: 'absolute', left: 250, top: 4, zIndex: 50, opacity: p, transform: `translateY(${(1 - p) * -14}px)` }}><StepPill n={s.n} label={s.label} /></div>;
};

/** Typed skeleton text (no real words): n seeded bars. */
const h1 = (i: number) => { const x = Math.sin(i * 91.7 + 13.3) * 43758.5453; return x - Math.floor(x); };
export const TypedBars: React.FC<{ n: number; x: number; y: number; unit?: number }> = ({ n, x, y, unit = 1 }) => {
  let cx = x;
  const bars: React.ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const w = (7 + h1(i) * 6) * unit; const tall = h1(i + 40) > 0.55; const h = (tall ? 15 : 10) * unit;
    bars.push(<div key={i} style={{ position: 'absolute', left: cx, top: y + (15 * unit - h) , width: w, height: h, borderRadius: 2.5 * unit, background: 'rgba(255,255,255,0.88)' }} />);
    cx += w + 3.5 * unit;
  }
  return <>{bars}</>;
};
export const typedEnd = (n: number, x: number, unit = 1) => { let cx = x; for (let i = 0; i < n; i++) cx += (7 + h1(i) * 6) * unit + 3.5 * unit; return cx; };

/** Two concentric lime ripples at (x,y) (page coords), start frame `s`, each 10f. */
export const Ripples: React.FC<{ x: number; y: number; s: number; r1?: number; r2?: number }> = ({ x, y, s, r1 = 54, r2 = 78 }) => {
  const f = useCurrentFrame();
  return <>{[0, 1].map((r) => {
    const st = s + r * 3; if (f < st || f > st + 10) return null;
    const t = interpolate(f, [st, st + 10], [0, 1], { ...CL, easing: outCubic });
    const rad = interpolate(t, [0, 1], [14, r === 0 ? r1 : r2]);
    return <div key={r} style={{ position: 'absolute', left: x - rad, top: y - rad, width: rad * 2, height: rad * 2, borderRadius: '50%', border: `2px solid ${LIME}`, opacity: 1 - t, zIndex: 8 }} />;
  })}</>;
};
