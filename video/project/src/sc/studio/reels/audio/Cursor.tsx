import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { GuideImg } from '../../StudioFilm';
import { BG, CL, LIME, PX, Pill, S, STUDIO_ID, clamp01, toScreen } from './common';

// input-trigger-moves A, cursor-performance punch-in (demo kept, same tuned timeline): bezier glide with a wrist overshoot (t -> 1.05 at f24,
// back to 1 by f30), hover lift f30-34 (+5%), click f40 (cursor dips 3px, press 0.94 and back), punch-in 1 -> zoom f40-52 out-cubic with the
// origin pinned on the click point (cursor in the same layer), hold to f72, ease back f72-90 inOut-cubic, ripple 60 -> 380px out-cubic 22f with a
// separate linear 26f fade (unmounted at f66), true still afterwards. Differences: per chapter own arc, click target and punch depth.
const A = { cursorInEnd: 30, click: 40, punchEnd: 52, holdEnd: 72, backEnd: 90 };
export type CursorCfg = { file: string; click: [number, number]; ctl: { x: number; y: number; w: number; h: number; r: number }; p0: [number, number]; p1: [number, number]; p2: [number, number]; zoom: number };

const Cursor: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <svg width={48} height={48} viewBox="0 0 28 28" style={{ position: 'absolute', left: x - 3.4, top: y - 1.7, filter: 'drop-shadow(0 4px 7px rgba(0,0,0,0.6))' }}>
    <path d="M2 1 L2 23 L8 17.5 L11.5 25 L15.5 23.2 L12 15.8 L20 15 Z" fill="#ffffff" stroke="#05070b" strokeWidth={1.6} strokeLinejoin="round" />
  </svg>
);

export const CursorClick: React.FC<{ i: number; cfg: CursorCfg }> = ({ i, cfg }) => {
  const f = useCurrentFrame();
  const CLK = toScreen(cfg.click[0], cfg.click[1]);
  const P0 = { x: cfg.p0[0], y: cfg.p0[1] }, P1 = { x: cfg.p1[0], y: cfg.p1[1] }, P2 = { x: cfg.p2[0], y: cfg.p2[1] }, P3 = CLK;
  const bez = (t: number) => { const u = 1 - t; return { x: u * u * u * P0.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * P3.x, y: u * u * u * P0.y + 3 * u * u * t * P1.y + 3 * u * t * t * P2.y + t * t * t * P3.y }; };
  const t = f < 24 ? interpolate(f, [0, 24], [0, 1.05], { ...CL, easing: Easing.out(Easing.cubic) }) : interpolate(f, [24, A.cursorInEnd], [1.05, 1], { ...CL, easing: Easing.inOut(Easing.quad) });
  const cur = bez(t);
  const dip = interpolate(f, [A.click, A.click + 2, A.click + 6], [0, 3, 0], CL);
  const lift = interpolate(f, [A.cursorInEnd, A.cursorInEnd + 4], [0, 1], CL);
  const press = interpolate(f, [A.click, A.click + 2, A.click + 6], [1, 0.94, 1], CL);
  const zoom = f < A.holdEnd ? interpolate(f, [A.click, A.punchEnd], [1, cfg.zoom], { ...CL, easing: Easing.out(Easing.cubic) }) : interpolate(f, [A.holdEnd, A.backEnd], [cfg.zoom, 1], { ...CL, easing: Easing.inOut(Easing.cubic) });
  const alive = f >= A.click && f < A.click + 26;
  const rd = interpolate(f, [A.click, A.click + 22], [60, 380], { ...CL, easing: Easing.out(Easing.cubic) });
  const ro = interpolate(f, [A.click, A.click + 26], [0.9, 0], CL);
  const rb = interpolate(f, [A.click, A.click + 22], [9, 3], { ...CL, easing: Easing.out(Easing.cubic) });
  const c = cfg.ctl, sc = (1 + 0.05 * lift) * press;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${zoom})`, transformOrigin: `${CLK.x}px ${CLK.y}px` }}>
        <GuideImg studio={STUDIO_ID} file={cfg.file} style={{ position: 'absolute', left: PX, top: 0, width: 1728, height: 1080 }} />
        {/* the control: +5% on hover, 0.94 on press (same pixels, lifted) */}
        <div style={{ position: 'absolute', left: PX + c.x * S, top: c.y * S, width: c.w * S, height: c.h * S, overflow: 'hidden', borderRadius: c.r * S, transform: `scale(${sc})`, transformOrigin: 'center', opacity: lift }}>
          <GuideImg studio={STUDIO_ID} file={cfg.file} style={{ position: 'absolute', left: -c.x * S, top: -c.y * S, width: 1728, height: 1080 }} />
        </div>
        {alive && <div style={{ position: 'absolute', left: CLK.x - rd / 2, top: CLK.y - rd / 2, width: rd, height: rd, borderRadius: '50%', border: `${rb}px solid ${LIME}`, opacity: ro }} />}
        <Cursor x={cur.x} y={cur.y + dip} />
      </div>
      <Pill i={i} vis={1 - clamp01((zoom - 1) * 40)} />
    </AbsoluteFill>
  );
};
export const cursorSfx = () => [{ at: 4, src: 'air-woosh-quick', vol: 0.2 }, { at: A.click, src: 'click-camera', vol: 0.6 }, { at: A.click, src: 'sparkle-touch', vol: 0.25 }];

// click points / controls in page css px (checked against the guide frames)
export const CUR_STYLE: CursorCfg = { file: 'style-music', click: [700, 492], ctl: { x: 142, y: 470, w: 1224, h: 44, r: 20 }, p0: [1800, 160], p1: [1500, 900], p2: [1000, 1010], zoom: 1.45 };
export const CUR_DURATION: CursorCfg = { file: 'duration', click: [230, 513], ctl: { x: 202, y: 496, w: 56, h: 33, r: 16 }, p0: [160, 1030], p1: [900, 1110], p2: [1500, 560], zoom: 1.6 };
export const CUR_UPLOAD: CursorCfg = { file: 'audio-upload-and-drag-and-drop', click: [720, 477], ctl: { x: 142, y: 442, w: 1224, h: 70, r: 6 }, p0: [1860, 1000], p1: [1700, 120], p2: [400, 180], zoom: 1.4 };
