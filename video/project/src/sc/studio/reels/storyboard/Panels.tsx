// CHAPTERS 5-7: panel-grid-moves (rhythm), one式 per chapter.
//   5 Compare frames  -> C comic-panel-split  (same page, three camera positions, 12deg seams, last panel's slanted edge eats the screen)
//   6 Send to Video   -> B flip-grid-reflow   (6 cards in a row fly in a straight line to a 3x2 grid, brightness pulse)
//   7 Save and export -> A grid-flash-mosaic  (3x3 cells hard-cut in on a 2f sixteenth grid, centre cell zooms and swallows the screen)
// All three are fed with the real screenshot only (tiles / crops / the whole page).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { BASE, Crop, LIME, Page, Pill, Stage, stepOf } from './common';

const oc = Easing.out(Easing.cubic);
const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/* ------------------------------------------------------------------ C: comic-panel-split (chapter 5) */
const C_SPLIT = 20, C_POP = 3, C_STAGGER = 2, C_HOLD_END = 45, C_EXPAND_END = 57;
export const panelCSfx = (): StudioSfx[] => [
  { at: C_SPLIT, src: 'click-camera', vol: 0.3 }, { at: C_SPLIT + 2, src: 'click-camera', vol: 0.3 }, { at: C_SPLIT + 4, src: 'click-camera', vol: 0.3 },
  { at: C_HOLD_END, src: 'sweep-short', vol: 0.3 },
];
// camera positions on the "Compare frames" screenshot, in page coords (page = 1.2x screenshot, left offset 96):
// Frame A image centre CSS (469,490) -> (659,588); Frame B image centre CSS (969,490) -> (1259,588)
const S_CLOSE = 1.55; // x1.2 page scale = 1.86 CSS, inside the sharp range (demo used 1.9 / 2.6)

export const PanelC: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const { file } = stepOf(i);
  const PageC = <div style={{ position: 'relative', width: 1920, height: 1080 }}><Page file={file} /></div>;
  let body: React.ReactNode;
  if (f >= C_EXPAND_END) {
    body = (
      <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
        <div style={{ width: 1920, height: 1080, transform: `translate(-299px, -48px) scale(${S_CLOSE})`, transformOrigin: '1259px 588px' }}>{PageC}</div>
      </AbsoluteFill>
    );
  } else if (f < C_SPLIT) {
    body = <AbsoluteFill style={{ background: BASE }}>{PageC}</AbsoluteFill>;
  } else {
    const push = interpolate(f, [C_SPLIT + 2 * C_STAGGER + C_POP, C_HOLD_END], [0, 1], cl);
    const ex = interpolate(f, [C_HOLD_END, C_EXPAND_END], [0, 1], { ...cl, easing: oc });
    const e3Top = 1410 + ex * (-60 - 1410), e3Bot = 1180 + ex * (-290 - 1180);
    const panels = [
      { clip: 'polygon(0px 0px, 745px 0px, 515px 1080px, 0px 1080px)', cx: 315, ox: 960, oy: 540, base: 1 + push * 0.03, tx: 0, ty: 0, z: 1 },
      { clip: 'polygon(755px 0px, 1400px 0px, 1170px 1080px, 525px 1080px)', cx: 962, ox: 659, oy: 588, base: S_CLOSE + push * 0.055, tx: 303, ty: -48, z: 1 },
      { clip: `polygon(${e3Top}px 0px, 1920px 0px, 1920px 1080px, ${e3Bot}px 1080px)`, cx: 1607, ox: 1259, oy: 588, base: S_CLOSE + push * 0.08 * (1 - ex), tx: 348 + ex * (-299 - 348), ty: -48, z: 3 },
    ];
    const seam1 = Math.min(interpolate(f, [C_SPLIT + C_STAGGER, C_SPLIT + C_STAGGER + 2], [0, 1], cl), interpolate(f, [C_HOLD_END, C_HOLD_END + 3], [1, 0], cl));
    const seam2 = Math.min(interpolate(f, [C_SPLIT + 2 * C_STAGGER, C_SPLIT + 2 * C_STAGGER + 2], [0, 1], cl), interpolate(f, [C_EXPAND_END - 4, C_EXPAND_END], [1, 0], cl));
    body = (
      <AbsoluteFill style={{ background: BASE }}>
        {panels.map((p, k) => {
          const start = C_SPLIT + k * C_STAGGER;
          if (f < start) return null;
          const pop = interpolate(f, [start, start + C_POP], [0, 1], { ...cl, easing: oc });
          const pulse = 0.3 * (1 - pop);
          return (
            <div key={k} style={{ position: 'absolute', inset: 0, zIndex: p.z, clipPath: p.clip, transform: `scale(${1.06 - 0.06 * pop})`, transformOrigin: `${p.cx}px 540px` }}>
              <div style={{ width: 1920, height: 1080, transform: `translate(${p.tx}px, ${p.ty}px) scale(${p.base})`, transformOrigin: `${p.ox}px ${p.oy}px` }}>{PageC}</div>
              {pulse > 0.005 && <div style={{ position: 'absolute', inset: 0, background: `rgba(0,0,0,${pulse})` }} />}
            </div>
          );
        })}
        <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, zIndex: 5, pointerEvents: 'none' }}>
          {seam1 > 0.005 && <g opacity={seam1}><line x1={750} y1={-10} x2={520} y2={1090} stroke="#05070b" strokeWidth={16} /><line x1={750} y1={-10} x2={520} y2={1090} stroke={LIME} strokeWidth={10} /></g>}
          {seam2 > 0.005 && <g opacity={seam2}><line x1={e3Top - 5} y1={-10} x2={e3Bot - 5} y2={1090} stroke="#05070b" strokeWidth={16} /><line x1={e3Top - 5} y1={-10} x2={e3Bot - 5} y2={1090} stroke={LIME} strokeWidth={10} /></g>}
        </svg>
      </AbsoluteFill>
    );
  }
  return <Stage>{body}<Pill i={i} /></Stage>;
};

/* ------------------------------------------------------------------ B: flip-grid-reflow (chapter 6) */
const B_CW = 240, B_CH = 225, B_N = 6; // a card is a 480x450 tile of the screenshot at 0.5
const B_BEAT = 30, B_STAGGER = 1.5, B_MOVE = 16, B_SETTLE = 3, B_SCALE = 1.8, B_OVER = 1.02;
const ROW_Y = 330;
const ROW: [number, number][] = Array.from({ length: B_N }, (_, k) => [180 + B_CW / 2 + k * (B_CW + 24), ROW_Y]);
const GC = [498, 960, 1422], GR = [342.5, 777.5]; // 3x2 of 432x405 tiles, 30px gaps
const GRID: [number, number][] = [[GC[0], GR[0]], [GC[0], GR[1]], [GC[1], GR[0]], [GC[1], GR[1]], [GC[2], GR[0]], [GC[2], GR[1]]];
export const panelBSfx = (): StudioSfx[] => [{ at: B_BEAT, src: 'swoosh-quick', vol: 0.3 }, { at: 58, src: 'hit-weak', vol: 0.35 }];

export const PanelB: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const { file } = stepOf(i);
  const pulsing = f >= 58 && f <= 64;
  const bright = pulsing ? interpolate(f, [58, 61, 64], [1, 0.78, 1], cl) : 1;
  return (
    <Stage>
      <div style={{ position: 'absolute', inset: 0, ...(pulsing ? { filter: `brightness(${bright})` } : {}) }}>
        {Array.from({ length: B_N }).map((_, k) => {
          const t0 = B_BEAT + k * B_STAGGER;
          const [x0, y0] = ROW[k], [x1, y1] = GRID[k];
          const e = { ...cl, easing: Easing.inOut(Easing.cubic) };
          const x = interpolate(f, [t0, t0 + B_MOVE], [x0, x1], e), y = interpolate(f, [t0, t0 + B_MOVE], [y0, y1], e);
          const s = f < t0 + B_MOVE ? interpolate(f, [t0, t0 + B_MOVE], [1, B_SCALE * B_OVER], e) : interpolate(f, [t0 + B_MOVE, t0 + B_MOVE + B_SETTLE], [B_SCALE * B_OVER, B_SCALE], { ...cl, easing: oc });
          const col = Math.floor(k / 2), row = k % 2; // tile that belongs in this grid slot
          return (
            <div key={k} style={{ position: 'absolute', left: x - B_CW / 2, top: y - B_CH / 2, width: B_CW, height: B_CH, transform: `scale(${s})`, zIndex: k }}>
              <Crop file={file} x={col * 480} y={row === 0 ? 0 : 440} w={480} h={450} scale={0.5} style={{ borderRadius: 8, boxShadow: `0 0 0 1.5px ${LIME}aa, 0 0 14px ${LIME}33` }} />
            </div>
          );
        })}
      </div>
      <Pill i={i} />
    </Stage>
  );
};

/* ------------------------------------------------------------------ A: grid-flash-mosaic (chapter 7) */
const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };
const A_W = 480, A_H = 300, A_GAP = 12;
const A_X = (1920 - (A_W * 3 + A_GAP * 2)) / 2, A_Y = (1080 - (A_H * 3 + A_GAP * 2)) / 2;
const A_FILL = 25, A_STEP = 2;
const A_ORDER = Array.from({ length: 9 }, (_, k) => k).sort((a, b) => h(a + 1) - h(b + 1));
const A_RANK: number[] = []; A_ORDER.forEach((cell, k) => (A_RANK[cell] = k));
const A_LAST = A_FILL + 8 * A_STEP + 3, A_HOLD_END = A_LAST + 14, A_ZOOM_END = A_HOLD_END + 14;
const A_ZOOM = 3.6; // 480 * 3.6 = 1728: the cell becomes the whole page at 1.2x (the page bg is ~ the stage bg, so it reads full-frame)
// windows (x,y) onto the "Save and export" screenshot at 1:1, cell 4 (centre) is the whole page at 1/3
const A_CROPS: ([number, number] | null)[] = [[96, 70], [300, 230], [960, 370], [96, 370], null, [560, 420], [0, 600], [520, 600], [960, 600]];
export const panelASfx = (): StudioSfx[] => [{ at: A_FILL, src: 'transition-snap', vol: 0.32 }, { at: A_ZOOM_END - 3, src: 'impact-cine-big', vol: 0.4, dur: 40 }];

export const PanelA: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const { file } = stepOf(i);
  if (f < A_FILL) return <Stage><Page file={file} /><Pill i={i} top={8} /></Stage>;
  if (f >= A_ZOOM_END) return <Stage bg={BASE}><Page file={file} /><Pill i={i} from={0} top={8} /></Stage>;
  const breath = f >= A_LAST && f < A_HOLD_END ? 1 + 0.008 * Math.sin((Math.PI * (f - A_LAST)) / 14) : 1;
  const zoom = interpolate(f, [A_HOLD_END, A_ZOOM_END], [1, A_ZOOM], { easing: Easing.in(Easing.cubic), ...cl });
  const gone = 1 - Math.min(1, Math.max(0, ((zoom - 1) / (A_ZOOM - 1) - 0.55) / 0.4)); // neighbours + cell outline fade out as the page lands
  return (
    <Stage>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${breath})`, transformOrigin: '960px 540px' }}>
        {Array.from({ length: 9 }).map((_, k) => {
          const start = A_FILL + A_RANK[k] * A_STEP;
          if (f < start) return null;
          const pop = interpolate(f, [start, start + 3], [1.18, 1], cl);
          const dark = interpolate(f, [start, start + 2], [0.45, 0], cl);
          const center = k === 4;
          const crop = A_CROPS[k];
          return (
            <div key={k} style={{ position: 'absolute', left: A_X + (k % 3) * (A_W + A_GAP), top: A_Y + Math.floor(k / 3) * (A_H + A_GAP), width: A_W, height: A_H, overflow: 'hidden', background: '#0b0f16', transform: `scale(${center ? pop * zoom : pop})`, transformOrigin: 'center', opacity: center ? 1 : gone, zIndex: center ? 10 : 1 }}>
              {crop ? <Crop file={file} x={crop[0]} y={crop[1]} w={A_W} h={A_H} scale={1} /> : <Crop file={file} x={0} y={0} w={1440} h={900} scale={A_W / 1440} />}
              <div style={{ position: 'absolute', inset: 0, border: `3px solid ${LIME}`, boxSizing: 'border-box', opacity: gone }} />
              {dark > 0.001 && <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: dark }} />}
            </div>
          );
        })}
      </div>
      <Pill i={i} top={8} />
    </Stage>
  );
};
