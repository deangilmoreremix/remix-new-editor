// Ports of the video-shotcraft demo sources (demos/…), re-skinned for smartvid.app.
// Kept from the demos: every timing, easing and parameter that the cards mark as tuned.
// Changed: placeholder UI -> real captures of the app, ink/amber -> app dark + lime, copy -> approved copy only.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { PageCam2D, CamKey2D } from './PageCam2D';
import { E, lerp, seg } from './Motion';
import { BEAT_INT, BRAND, FPS, beatF } from './beat';
import layout from '../live-layout.json';

const { lime: LIME, bg: BG, font: FONT } = BRAND;
export type Rect = { x: number; y: number; w: number; h: number };

// Count/claim text in the live UI is blurred out (claims rule).
export const Mask: React.FC<{ r: Rect; pad?: number }> = ({ r, pad = 10 }) => (
  <div style={{ position: 'absolute', left: r.x - pad, top: r.y - pad, width: r.w + pad * 2, height: r.h + pad * 2, backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)', background: 'rgba(5,7,11,0.78)', borderRadius: 6 }} />
);

// The app's own stack mark (from the live header).
export const StackMark: React.FC<{ size: number }> = ({ size }) => (
  <div style={{ width: size, height: size, background: '#fff', borderRadius: size * 0.25, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 ${size * 0.1}px ${size * 0.3}px rgba(0,0,0,.5)` }}>
    <svg width={size * 0.75} height={size * 0.75} viewBox="0 0 24 24" fill="none">
      <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="black" />
      <path d="M2 17L12 22L22 17" stroke="black" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2 12L12 17L22 12" stroke="black" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </div>
);

// =====================================================================
// brand-ink-open  (demos/typography/brand-ink-open/BrandInkOpen.tsx)
// crosshair draw-on -> glyph-by-glyph letterpress -> typewriter kicker -> >=1s hold -> lift/shrink/fade
// =====================================================================
export const BrandInkOpen: React.FC<{ D: number; wordmark?: string; kicker?: string }> = ({ D, wordmark = 'smartvid.app', kicker = 'Every creative tool, one place' }) => {
  const frame = useCurrentFrame();
  const vDraw = interpolate(frame, [0, 9], [100, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const hDraw = interpolate(frame, [8, 18], [100, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.linear });
  const crossFade = interpolate(frame, [24, 34], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const perChar = 0.7, kickStart = 28;
  const kickChars = Math.floor(Math.max(0, frame - kickStart) / perChar);
  const kickDone = kickStart + kicker.length * perChar;
  const cursorOn = (() => {
    if (frame < kickStart) return false;
    if (frame < kickDone) return true;
    if (frame > D - 9) return false;
    return Math.floor((frame - kickDone) / 2) % 2 === 0;
  })();
  // exit: last 7 frames (lift 40px + shrink 12% + fade), same as the demo
  const brandOut = interpolate(frame, [D - 7, D], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.4, 0, 0.5, 1) });
  return (
    <AbsoluteFill style={{ backgroundColor: BG, justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ textAlign: 'center', opacity: 1 - brandOut, transform: `translateY(${-brandOut * 40}px) scale(${1 - brandOut * 0.12})` }}>
        <svg width={64} height={64} viewBox="0 0 64 64" style={{ display: 'block', margin: '0 auto 34px', opacity: crossFade }}>
          <line x1={32} y1={2} x2={32} y2={62} stroke={LIME} strokeWidth={5} strokeLinecap="round" pathLength={100} strokeDasharray={100} strokeDashoffset={vDraw} />
          <line x1={2} y1={32} x2={62} y2={32} stroke={LIME} strokeWidth={5} strokeLinecap="round" pathLength={100} strokeDasharray={100} strokeDashoffset={hDraw} />
        </svg>
        <div style={{ fontFamily: FONT, fontSize: 132, fontWeight: 900, color: '#fff', letterSpacing: '-0.03em', lineHeight: 1, whiteSpace: 'pre', display: 'inline-flex', alignItems: 'flex-end' }}>
          {wordmark.split('').map((ch, i) => {
            const delay = 10 + i * 3; // demo: 10 + i*3, 12f
            const t = interpolate(frame, [delay, delay + 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.2, 0.7, 0.25, 1) });
            const gc = delay + 12;
            const glint = interpolate(frame, [gc - 4, gc, gc + 4], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
            return (
              <span key={i} style={{ position: 'relative', display: 'inline-block', opacity: t, transform: `scale(${1.6 - 0.6 * t})`, transformOrigin: 'center bottom', filter: `blur(${(1 - t) * 6}px)`, color: i >= wordmark.indexOf('.') ? LIME : '#fff' }}>
                {ch}
                <span style={{ position: 'absolute', left: '50%', bottom: -6, transform: 'translateX(-50%)', width: `${glint * 100}%`, height: 2, background: LIME, opacity: glint, borderRadius: 2 }} />
              </span>
            );
          })}
        </div>
        <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: 26, letterSpacing: '0.14em', color: 'rgba(255,255,255,.62)', marginTop: 30, textTransform: 'uppercase', height: 30, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <span style={{ whiteSpace: 'pre' }}>{kicker.slice(0, kickChars)}</span>
          <span style={{ display: 'inline-block', width: 14, height: 24, marginLeft: 4, background: LIME, opacity: cursorOn ? 0.85 : 0 }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

// =====================================================================
// spotlight-hero-card  (demos/opening/spotlight-hero-card/SpotlightHeroCard.tsx)
// roving spotlight locks one real card -> oblique push-in -> card rises and hovers -> beam laps -> reseat
// protagonist = the "YouTube Thumbnail" tile on the live Templates page (centre x ~ 994)
// =====================================================================
const HERO = layout.hero;
const HPAGE_H = layout.templates.pageH;
const MCX = HERO.x + HERO.w / 2, MCY = HERO.y + HERO.h / 2;
const RADIUS = 16;
const PUSH_EASE = Easing.bezier(0.35, 0, 0.2, 1);
const POP_EASE = Easing.bezier(0.2, 1.25, 0.3, 1);
const RESEAT_EASE = Easing.bezier(0.4, 0, 0.3, 1.05);

export const SpotlightHeroCard: React.FC<{ D: number }> = ({ D }) => {
  const frame = useCurrentFrame();
  const keys: CamKey2D[] = [
    { frame: 0, cx: 960, cy: 540, zoom: 0.78, rotX: 0, rotY: 0, rotZ: 0, persp: 1200 },
    { frame: 32, cx: 960, cy: 540, zoom: 0.78, rotX: 0, rotY: 0, rotZ: 0, persp: 1200 },
    { frame: 48, cx: MCX - 30, cy: MCY, zoom: 2.6, rotX: 8, rotY: 34, rotZ: 2, persp: 1200 },
    { frame: D - 1, cx: MCX - 30, cy: MCY, zoom: 2.6, rotX: 8, rotY: 34, rotZ: 2, persp: 1200 },
  ];
  const macroIn = interpolate(frame, [0, 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const spotEase = Easing.bezier(0.4, 0, 0.3, 1);
  const spotX = interpolate(frame, [4, 8, 16, 22, 28, 48], [25, 25, 70, 42, 50, 50], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: spotEase });
  const spotY = interpolate(frame, [4, 8, 16, 22, 28, 48], [30, 30, 45, 60, 67, 50], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: spotEase });
  const spotOn = interpolate(frame, [2, 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const poolBase = interpolate(frame, [22, 32, 48], [620, 420, 360], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.4, 0, 0.3, 1) });
  const poolPulse = interpolate(frame, [32, 36, 41], [0, 0.06, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const poolRx = poolBase * (1 + poolPulse), poolRy = poolBase * 0.8 * (1 + poolPulse);
  const vignette = interpolate(frame, [22, 32, 48], [0.34, 0.6, 0.72], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }); // darker than the paper demo: dark UI needs a deeper room
  const rise = interpolate(frame, [48, 58], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: POP_EASE });
  const reseat = interpolate(frame, [112, 130], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: RESEAT_EASE });
  const lift = rise * (1 - reseat);
  const bob = Math.sin(((frame - 58) / 40) * Math.PI * 2) * 4 * lift;
  const z = 110 * lift + bob;
  const landed = frame >= 130;
  const press = interpolate(frame, [126, 129, 130], [1, 0.997, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const shadow = `0 ${8 * lift}px ${10 + 12 * lift}px rgba(0,0,0,${0.5 * lift}), 0 ${46 * lift}px ${90 * lift}px rgba(0,0,0,${0.6 * lift})`;
  const slotVis = Math.min(1, rise * 2) * (1 - reseat);
  const landPulse = interpolate(frame, [126, 130, 134], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const slotEdge = Math.min(1, 0.4 * (1 - reseat)) + landPulse * 0.6;
  const beam1Prog = interpolate(frame, [60, 74], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.linear });
  const beam1On = frame >= 59 && frame <= 75;
  const beam2Prog = interpolate(frame, [80, 100], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.4, 0, 0.4, 1) });
  const beam2On = frame >= 79 && frame <= 101;
  const beamTrail = interpolate(frame, [100, 112], [0.35, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const bw = HERO.w + 6, bh = HERO.h + 6;
  const hiresIn = interpolate(frame, [32, 38], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ backgroundColor: BG }}>
      <AbsoluteFill style={{ opacity: macroIn }}>
        <PageCam2D src="textures/live/templates-full.png" pageH={HPAGE_H} keys={keys} ease={PUSH_EASE} bg={BG}>
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 8, background: 'rgba(255,255,255,0.4)', filter: 'blur(6px)', opacity: 0.6 * Math.min(1, lift + Math.max(0, (frame - 32) / 16)), pointerEvents: 'none' }} />
          <div style={{ transformStyle: 'preserve-3d' }}>
            {slotVis > 0.02 ? (
              <div style={{ position: 'absolute', left: HERO.x - 2, top: HERO.y - 2, width: HERO.w + 4, height: HERO.h + 4, background: '#050505', borderRadius: RADIUS, opacity: slotVis, boxShadow: `inset 0 0 26px rgba(217,255,0,${0.1 * slotEdge})` }}>
                <div style={{ position: 'absolute', inset: 0, borderRadius: RADIUS, border: `1.5px solid ${LIME}`, opacity: slotEdge, pointerEvents: 'none' }} />
              </div>
            ) : null}
            <div style={{ position: 'absolute', left: HERO.x, top: HERO.y, width: HERO.w, height: HERO.h, transform: `translateZ(${z}px) scale(${press})`, transformOrigin: 'center center', transformStyle: 'preserve-3d' }}>
              <div style={{ position: 'absolute', inset: 0, borderRadius: RADIUS, overflow: 'hidden', boxShadow: landed ? 'none' : shadow }}>
                <Img src={staticFile('textures/live/hero-card.png')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
                <Img src={staticFile('textures/live/hero-card-hires.png')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', opacity: hiresIn }} />
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(160deg, rgba(255,255,255,0.22), transparent 40%)', opacity: lift, pointerEvents: 'none' }} />
              </div>
              <div style={{ position: 'absolute', inset: 0, borderRadius: RADIUS, boxShadow: `inset 0 0 0 1px rgba(255,255,255,${0.5 * lift})`, pointerEvents: 'none' }} />
              {(beam1On || beam2On) && lift > 0.4 ? (
                <svg width={bw} height={bh} viewBox={`0 0 ${bw} ${bh}`} style={{ position: 'absolute', left: -3, top: -3, overflow: 'visible', pointerEvents: 'none', opacity: beam1On ? 1 : 0.62, filter: `drop-shadow(0 0 6px ${LIME}) drop-shadow(0 0 18px rgba(217,255,0,0.45))` }}>
                  <rect x={2} y={2} width={bw - 4} height={bh - 4} rx={RADIUS} fill="none" stroke={LIME} strokeWidth={beam1On ? 5 : 3.5} strokeLinecap="round" pathLength={1} strokeDasharray="0.14 1" strokeDashoffset={-(beam1On ? beam1Prog : beam2Prog)} />
                  <rect x={2} y={2} width={bw - 4} height={bh - 4} rx={RADIUS} fill="none" stroke="rgba(255,255,255,0.98)" strokeWidth={beam1On ? 2.5 : 1.75} strokeLinecap="round" pathLength={1} strokeDasharray="0.14 1" strokeDashoffset={-(beam1On ? beam1Prog : beam2Prog)} />
                </svg>
              ) : null}
              {beamTrail > 0.01 ? <div style={{ position: 'absolute', inset: -3, borderRadius: RADIUS + 3, border: `1.5px solid ${LIME}`, opacity: beamTrail, pointerEvents: 'none' }} /> : null}
            </div>
          </div>
        </PageCam2D>
        <AbsoluteFill style={{ background: `radial-gradient(${poolRx}px ${poolRy}px at ${spotX}% ${spotY}%, rgba(255,255,255,0.0), rgba(0,0,0,${0.18 * spotOn}) 45%, rgba(0,0,0,${vignette * spotOn}) 100%)`, pointerEvents: 'none', opacity: spotOn }} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// =====================================================================
// wall-reveal-moves / bento-light-up  (demos/ui-entrance/wall-reveal-moves/BentoLightUp.tsx)
// 3x2 wall of REAL app cards stands by dim; a lime stroke traces each cell, the card lifts to full light
// cell cadence = one cell per beat (the demo's GAP=12f becomes the beat)
// =====================================================================
const BENTO = ['tile-templates', 'tile-cinema-templates', 'tile-storyboard', 'tile-animate', 'tile-ai-vfx', 'tile-video-tools'];
const CELL_W = 480, CELL_H = 292, GUT = 44;
const LEFT = (1920 - (CELL_W * 3 + GUT * 2)) / 2;
const TOP = (1080 - (CELL_H * 2 + GUT)) / 2;

const Cell: React.FC<{ i: number; frame: number; first: number }> = ({ i, frame, first }) => {
  const start = first + Math.round(i * BEAT_INT * FPS);
  const x = LEFT + (i % 3) * (CELL_W + GUT), y = TOP + Math.floor(i / 3) * (CELL_H + GUT);
  const draw = interpolate(frame, [start, start + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const strokeFade = interpolate(frame, [start + 12, start + 26], [1, 0.4], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
  const lit = interpolate(frame, [start + 6, start + 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const rise = interpolate(frame, [start + 6, start + 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.3, 1.4, 0.5, 1) });
  const jitter = Math.abs((Math.sin(i * 127.3) * 43758.5453) % 1);
  const glow = lit * (1 - lit) * 4 * (14 + jitter * 6);
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: CELL_W, height: CELL_H }}>
      <div style={{ opacity: 0.18 + 0.82 * lit, transform: `translateY(${20 * (1 - rise)}px)`, boxShadow: lit > 0.5 ? `0 0 ${glow}px rgba(217,255,0,${0.35 * lit * (1 - lit) * 4})` : 'none', borderRadius: 14, overflow: 'hidden', width: CELL_W, height: CELL_H }}>
        <Img src={staticFile(`textures/live/${BENTO[i]}.png`)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      </div>
      {draw > 0 && (
        <svg width={CELL_W} height={CELL_H} viewBox={`0 0 ${CELL_W} ${CELL_H}`} style={{ position: 'absolute', left: 0, top: 20 * (1 - rise), overflow: 'visible' }}>
          <rect x={2} y={2} width={CELL_W - 4} height={CELL_H - 4} rx={14} fill="none" stroke={LIME} strokeWidth={4} pathLength={100} strokeDasharray={100} strokeDashoffset={100 * (1 - draw)} opacity={strokeFade} style={{ filter: `drop-shadow(0 0 ${6 + jitter * 4}px ${LIME})` }} />
        </svg>
      )}
    </div>
  );
};

export const BentoLightUp: React.FC<{ D: number }> = ({ D }) => {
  const frame = useCurrentFrame();
  const first = beatF(1);
  const allLit = first + Math.round(5 * BEAT_INT * FPS) + 14;
  const push = interpolate(frame, [allLit - 6, allLit + 19], [1, 1.04], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.33, 0, 0.2, 1) });
  void D;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${push})`, transformOrigin: '960px 540px' }}>
        {BENTO.map((_, i) => <Cell key={i} i={i} frame={frame} first={first} />)}
      </div>
    </AbsoluteFill>
  );
};

// =====================================================================
// cursor-flyover  (demos/camera/cursor-flyover/CursorFlyover.tsx)
// overview fade-in, then the camera visits four targets with a cursor that clicks; world coords are %.
// The demo's fake window is replaced by a real 2x capture of Video Studio.
// =====================================================================
const CAM = [
  { tx: 50, ty: 50, s: 0.8, cx: 50, cy: 52 },
  { tx: 12, ty: 46, s: 1.72, cx: 11.5, cy: 46.5 }, // model picker button
  { tx: 62, ty: 38, s: 1.72, cx: 66, cy: 37.8 }, // prompt box
  { tx: 52, ty: 46, s: 1.72, cx: 51, cy: 46.2 }, // Advanced
  { tx: 90, ty: 45, s: 1.72, cx: 94.4, cy: 45.6 }, // Generate
];
const WIN = [[0.2, 0.32], [0.4, 0.52], [0.6, 0.72], [0.79, 0.91]];
const KEY = ['tx', 'ty', 's', 'cx', 'cy'];
type Vec = Record<string, number>;
const acc = (t: number, base: Vec, kfs: { at: number[]; to: Vec }[], keys: string[], ease: (x: number) => number) => {
  const out: Vec = {}; for (const k of keys) out[k] = base[k];
  let prev = base;
  for (const kf of kfs) { const u = seg(t, kf.at[0], kf.at[1], ease); for (const k of keys) out[k] += u * (kf.to[k] - prev[k]); prev = kf.to; }
  return out;
};

export const CursorFlyover: React.FC<{ D: number; src: string; masks?: Rect[]; video?: React.ReactNode }> = ({ D, src, masks = [], video }) => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / (D - 1));
  const v = acc(t, CAM[0], WIN.map((w, i) => ({ at: w, to: CAM[i + 1] })), KEY, E.inOutCubic);
  const fade = seg(t, 0, 0.14, E.outCubic);
  let click = 0, hold = 0;
  for (let i = 0; i < WIN.length; i++) {
    const c = seg(t, WIN[i][1], WIN[i][1] + 0.055, E.outCubic);
    if (c > 0 && c < 1) { click = c; hold = 1; } else if (c >= 1 && t < (WIN[i + 1] ? WIN[i + 1][0] : 1.01)) { click = 1; hold = 1; }
  }
  const W = 1920, H = 1080, K = 4; // demo design px -> output px (1920/480)
  return (
    <AbsoluteFill style={{ background: '#080910', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transformOrigin: '0 0', transform: `translate(${50 - v.tx * v.s}%,${50 - v.ty * v.s}%) scale(${v.s})`, opacity: fade }}>
        <div style={{ position: 'absolute', inset: 0, filter: `blur(${(1 - fade) * 5 * K}px)` }}>
          {video ?? <Img src={staticFile(src)} style={{ position: 'absolute', width: W, height: H }} />}
          {masks.map((m, i) => <Mask key={i} r={m} />)}
        </div>
        <div style={{ position: 'absolute', left: `${v.cx}%`, top: `${v.cy}%`, width: 12 * K, height: 12 * K, borderRadius: '50%', border: `${0.7 * K}px solid ${LIME}`, opacity: hold ? (1 - click) * 0.85 : 0, transform: `translate(-50%,-50%) scale(${(0.3 + click * 1.6) / v.s})` }} />
        <svg viewBox="0 0 24 24" style={{ position: 'absolute', left: `${v.cx}%`, top: `${v.cy}%`, width: 22 * K * 0.7, height: 22 * K * 0.7, transformOrigin: '0 0', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.75))', pointerEvents: 'none', zIndex: 40, transform: `scale(${1 / v.s})` }}>
          <path d="M4 2 L4 19 L9 14.4 L12.2 21.5 L15.4 20 L12.2 13 L19 12.6 Z" fill={click > 0 && click < 0.4 ? LIME : '#fff'} stroke="#101320" strokeWidth={1.1} />
        </svg>
      </div>
    </AbsoluteFill>
  );
};

// =====================================================================
// logo-shrink-wordmark-lockup  (demos/outro/logo-shrink-wordmark-lockup/LogoShrinkWordmarkLockup.tsx)
// big mark shrinks with a small overshoot brake -> shifts left -> wordmark letters stagger in. The demo's
// abstract ring is replaced by the app's own stack mark. No tagline (it is the opening kicker already).
// =====================================================================
const WORD = 'smartvid.app';
const FS = 118;
const TEXT_W = (() => {
  try { const c = document.createElement('canvas').getContext('2d')!; c.font = `900 ${FS}px Inter`; return c.measureText(WORD).width - FS * 0.03 * (WORD.length - 1); } catch { return FS * 0.56 * WORD.length; }
})();
export const LogoShrinkLockup: React.FC<{ D: number }> = ({ D }) => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / (D - 1));
  const ICON = 132, GAP = 34;
  const k = seg(t, 0.02, 0.28, E.inOutCubic);
  const brake = Math.sin(seg(t, 0.26, 0.37) * Math.PI) * 0.06;
  const s = lerp(k, 5.4, 1) * (1 + brake);
  const shiftFinal = -(TEXT_W + GAP) / 2; // mark ends left of centre
  const shift = seg(t, 0.34, 0.47, E.inOutCubic) * shiftFinal;
  const textLeft = (ICON + GAP - (ICON + GAP + TEXT_W) / 2) + 0; // text starts right of the mark
  void textLeft;
  const groupW = ICON + GAP + TEXT_W;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 960 - ICON / 2, top: 540 - ICON / 2, width: ICON, height: ICON, transform: `translateX(${shift}px) scale(${s})`, transformOrigin: 'center center', opacity: seg(t, 0, 0.06) }}>
        <StackMark size={ICON} />
      </div>
      <div style={{ position: 'absolute', left: 960 - groupW / 2 + ICON + GAP, top: 540 - FS / 2, height: FS, display: 'flex', alignItems: 'center' }}>
        {WORD.split('').map((ch, i) => {
          const lk = seg(t, 0.46 + i * 0.035, 0.46 + i * 0.035 + 0.1, E.outCubic);
          return <span key={i} style={{ fontFamily: FONT, fontWeight: 900, fontSize: FS, letterSpacing: '-0.03em', lineHeight: 1, color: i >= WORD.indexOf('.') ? LIME : '#fff', opacity: lk, transform: `translateX(${lerp(lk, 32, 0)}px)` }}>{ch}</span>;
        })}
      </div>
    </AbsoluteFill>
  );
};
