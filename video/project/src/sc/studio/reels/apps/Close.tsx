// ui-strip-away-outro (close). Kept from the demo (UiStripAwayOutro.tsx): CLICK f34; six strip layers staggered from the outside in at CLICK+4,+8,+12,+16,+20,+24
// (sidebar, panel, cards, bar ends, canvas bottom, bar middle), STRIP_DUR 14f Easing.in(quad), each fades while drifting off-screen along its own direction (50-140px);
// cards inside staggered another 3f each with alternating +-70px drift; background darkens with the canvas layer (+20f, 20f); the button is the ONLY survivor: spring(damping 12,
// stiffness 220) press pulse, slides to centre in 18f inOut cubic from +24f while scaling x1.5 with a growing glow, fades from +52f over 12f; the cursor fades within 10f of the click;
// wordmark takes over at +62f with spring(damping 14, stiffness 90) 86%->100%; button always on top (zIndex 30).
// Changed: the "editor" is the REAL overview screenshot (k=1.333, y 0..810) cut into semantic blocks by clip (sidebar, top bar, hero text, step cards, search, app grid); the surviving button is
// the lime "Explore apps" pill from that screenshot (lime = brand highlight on the black field); wordmark "smartvid.app" with "Every creative tool, one place." beneath; tail hold after the lockup.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BRAND } from '../../../beat';
import { Shot, TAG } from './common';

const CLICK = 34, DUR = 14, K = 1920 / 1440;
const ease = (f: number, s: number) => interpolate(f, [s, s + DUR], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.quad) });

/** Block of the full-page screenshot (css rect) kept in place; drifts/fades with progress p. */
const Block: React.FC<{ rect: [number, number, number, number]; p: number; dx: number; dy: number; r?: number }> = ({ rect, p, dx, dy, r = 0 }) => {
  const [x, y, w, h] = rect;
  return (
    <div style={{ position: 'absolute', left: x * K, top: y * K, width: w * K, height: h * K, overflow: 'hidden', borderRadius: r, opacity: 1 - p, transform: `translate(${dx * p}px, ${dy * p}px)` }}>
      <Shot file="overview" k={K} style={{ position: 'absolute', left: -x * K, top: -y * K }} />
    </div>
  );
};

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const c = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  const S = { side: CLICK + 4, bar: CLICK + 8, cards: CLICK + 12, search: CLICK + 16, hero: CLICK + 20, steps: CLICK + 24 };
  // pill (css rect of the lime "Explore apps" pill)
  const PILL: [number, number, number, number] = [684, 100, 140, 34];
  const pc = interpolate(f, [S.steps, S.steps + 18], [0, 1], { ...c, easing: Easing.inOut(Easing.cubic) });
  const bx0 = PILL[0] * K, by0 = PILL[1] * K, bw = PILL[2] * K, bh = PILL[3] * K;
  const cx = bx0 + bw / 2 + (960 - (bx0 + bw / 2)) * pc, cy = by0 + bh / 2 + (540 - (by0 + bh / 2)) * pc;
  const sc = 1 + 0.5 * pc;
  const press = spring({ frame: f - CLICK, fps, config: { damping: 12, stiffness: 220 } });
  const pressS = f < CLICK ? 1 : 1 - 0.12 * Math.sin(Math.min(1, press) * Math.PI);
  const bOp = interpolate(f, [CLICK + 52, CLICK + 64], [1, 0], c);
  const dark = interpolate(f, [S.hero, S.hero + DUR + 6], [0, 1], { ...c, easing: Easing.inOut(Easing.quad) });
  const logo = spring({ frame: f - (CLICK + 62), fps, config: { damping: 14, stiffness: 90 } });
  const curX = interpolate(f, [4, CLICK - 2], [900, bx0 + bw * 0.7], { ...c, easing: Easing.inOut(Easing.quad) });
  const curY = interpolate(f, [4, CLICK - 2], [760, by0 + bh * 0.6], { ...c, easing: Easing.inOut(Easing.quad) });
  const curOp = interpolate(f, [CLICK + 6, CLICK + 16], [1, 0], c);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ opacity: 1 - dark * 0.0 }}>
        {/* app grid: four rows of cards by column, staggered 3f, alternating drift */}
        {[0, 1, 2, 3].map((i) => <Block key={i} rect={[100 + i * 330, 520, 318, 290]} p={ease(f, S.cards + i * 3)} dx={i % 2 ? 70 : -70} dy={50 + i * 10} r={18} />)}
        <Block rect={[0, 56, 68, 754]} p={ease(f, S.side)} dx={-140} dy={0} />
        <Block rect={[0, 0, 1440, 56]} p={ease(f, S.bar)} dx={0} dy={-60} />
        <Block rect={[68, 56, 1372, 44]} p={ease(f, S.bar)} dx={0} dy={-60} />
        <Block rect={[480, 440, 520, 80]} p={ease(f, S.search)} dx={0} dy={50} r={40} />
        <Block rect={[296, 136, 920, 110]} p={ease(f, S.hero)} dx={0} dy={-40} />
        <Block rect={[296, 250, 920, 180]} p={ease(f, S.steps)} dx={0} dy={30} r={20} />
        <Block rect={[68, 100, 616, 36]} p={ease(f, S.hero)} dx={-40} dy={-30} />
        <Block rect={[824, 100, 616, 36]} p={ease(f, S.hero)} dx={40} dy={-30} />
      </div>
      <div style={{ position: 'absolute', left: cx - bw / 2, top: cy - bh / 2, width: bw, height: bh, zIndex: 30, opacity: bOp, transform: `scale(${sc * pressS})`, borderRadius: 999, overflow: 'hidden', boxShadow: `0 0 ${30 + 60 * pc}px rgba(217,255,0,${0.3 + 0.4 * pc * dark})` }}>
        <Shot file="overview" k={K} style={{ position: 'absolute', left: -bx0, top: -by0 }} />
      </div>
      {f >= CLICK + 62 && (
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 26 }}>
          <div style={{ opacity: logo, transform: `scale(${0.86 + 0.14 * logo})`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 150, letterSpacing: '-0.02em', color: '#fff' }}>smartvid<span style={{ color: BRAND.lime }}>.app</span></div>
          <div style={{ opacity: logo, fontFamily: BRAND.font, fontWeight: 700, fontSize: 40, color: 'rgba(255,255,255,0.7)' }}>{TAG}</div>
        </AbsoluteFill>
      )}
      <svg width={40} height={44} viewBox="0 0 20 22" style={{ position: 'absolute', left: curX, top: curY, opacity: curOp, zIndex: 40 }}>
        <path d="M2 1 L2 17 L6.5 13.2 L9.4 20 L12.4 18.7 L9.5 12 L15 11.6 Z" fill="#fff" stroke="#05070b" strokeWidth="1.4" />
      </svg>
    </AbsoluteFill>
  );
};
