// ui-to-brand-morph, variant B (input-morph-assemble), ported from demos/outro/ui-to-brand-morph/InputMorphsIntoLogo.tsx.
// Kept (tuned): CLICK 22 (cursor 22f out-cubic in, press .82 for 4f, 6f flash), FLY 26 (content flies out 12f in-cubic to (+700,-380) rotate -10deg), MORPH 34 spring(damping 13, stiffness 90,
// mass .9) driving x/y/w/h/r together with border -> solid fill from the same spring, three primitives drop from -260px at 56/70/84 with spring(damping 12, stiffness 110, mass .85),
// breathing scale 1 +-.03 sin(.18 rad/f) about the mark centre from 108.
// Changed: the "input box" is a REAL crop of the studio's search field (highlighted state, 1.9x) instead of an empty input; the mark is MIRRORED (big dot right, tall pill left,
// pink dot) in lime/white/pink, then slides left (108-124) and the wordmark lands letter by letter (scale 2.2 -> 1 with blur 16 -> 0, big+blurry on arrival, sharp on landing, 1.5f stagger);
// studio name, smartvid.app and the brand line follow; final >= 30f still.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, NAME, clamp } from './common';

const CX = 960, CY = 500, LIME = BRAND.lime, PINK = '#ff2e88';
const FINAL = {
  main: { w: 300, h: 108, r: 54 },
  big: { x: CX + 204, y: CY + 10, d: 108 },
  vp: { x: CX - 96, y: CY - 152, w: 108, h: 260, r: 54 },
  small: { x: CX - 150, y: CY - 226, d: 76 },
};
const BW = 555, BH = 106;

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const CLICK = 22, FLY = 26, MORPH = 34, DROPS = [56, 70, 84], SETTLE = 108;
  const box0 = { x: CX - BW / 2, y: CY + 10 - BH / 2, w: BW, h: BH, r: 26 };
  const curX = interpolate(f, [0, CLICK], [1500, box0.x + BW - 90], { ...clamp, easing: Easing.out(Easing.cubic) });
  const curY = interpolate(f, [0, CLICK], [900, box0.y + BH / 2], { ...clamp, easing: Easing.out(Easing.cubic) });
  const press = f >= CLICK && f <= CLICK + 4 ? 0.82 : 1;
  const curGone = interpolate(f, [FLY + 4, FLY + 12], [1, 0], clamp);
  const flash = f >= CLICK && f <= CLICK + 6;
  const fly = interpolate(f, [FLY, FLY + 12], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  const m = spring({ frame: f - MORPH, fps, config: { damping: 13, stiffness: 90, mass: 0.9 } });
  const bw = interpolate(m, [0, 1], [box0.w, FINAL.main.w]);
  const bh = interpolate(m, [0, 1], [box0.h, FINAL.main.h]);
  const br = interpolate(m, [0, 1], [box0.r, FINAL.main.r]);
  const bx = CX - bw / 2, by = CY + 10 - bh / 2;
  const sp = (i: number) => spring({ frame: f - DROPS[i], fps, config: { damping: 12, stiffness: 110, mass: 0.85 } });
  const breathe = f >= SETTLE ? 1 + 0.03 * Math.sin((f - SETTLE) * 0.18) : 1;
  const shift = interpolate(f, [SETTLE, SETTLE + 16], [0, -430], { ...clamp, easing: Easing.out(Easing.cubic) });
  const dropY = (fy: number, s: number) => interpolate(s, [0, 1], [-260, fy]);
  const s0 = sp(0), s1 = sp(1), s2 = sp(2);
  const letters = NAME.split('');
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden', fontFamily: BRAND.font }}>
      <AbsoluteFill style={{ transform: `translateX(${shift}px)` }}>
        <AbsoluteFill style={{ transform: `scale(${breathe})`, transformOrigin: `${CX + 27}px ${CY - 40}px` }}>
          <div style={{ position: 'absolute', left: bx, top: by, width: bw, height: bh, borderRadius: br, border: `4px solid ${flash ? '#fff' : LIME}`, background: `rgba(217,255,0,${m})`, boxSizing: 'border-box', boxShadow: m > 0.6 ? `0 0 60px ${LIME}55` : `0 0 30px ${LIME}33` }} />
          {f >= DROPS[0] && <div style={{ position: 'absolute', left: FINAL.big.x - FINAL.big.d / 2, top: dropY(FINAL.big.y - FINAL.big.d / 2, s0), width: FINAL.big.d, height: FINAL.big.d, borderRadius: '50%', background: '#fff', boxShadow: '0 0 40px rgba(255,255,255,0.25)' }} />}
          {f >= DROPS[1] && <div style={{ position: 'absolute', left: FINAL.vp.x - FINAL.vp.w / 2, top: dropY(FINAL.vp.y - FINAL.vp.h / 2, s1), width: FINAL.vp.w, height: FINAL.vp.h, borderRadius: FINAL.vp.r, background: LIME, boxShadow: `0 0 40px ${LIME}44` }} />}
          {f >= DROPS[2] && <div style={{ position: 'absolute', left: FINAL.small.x - FINAL.small.d / 2, top: dropY(FINAL.small.y - FINAL.small.d / 2, s2), width: FINAL.small.d, height: FINAL.small.d, borderRadius: '50%', background: PINK, boxShadow: `0 0 40px ${PINK}66` }} />}
        </AbsoluteFill>
      </AbsoluteFill>
      {fly < 1 && (
        <div style={{ position: 'absolute', left: box0.x, top: box0.y, width: BW, height: BH, borderRadius: 26, overflow: 'hidden', opacity: 1 - fly, transform: `translate(${fly * 700}px, ${-fly * 380}px) rotate(${-fly * 10}deg)` }}>
          <Crop file="search" x={172} y={328} w={292} h={56} k={1.9} />
        </div>
      )}
      <div style={{ position: 'absolute', left: curX, top: curY, opacity: curGone, transform: `scale(${press})`, zIndex: 50 }}>
        <svg width={40} height={44} viewBox="0 0 40 44"><path d="M4 2 L4 34 L13 26 L19 40 L26 37 L20 23 L32 22 Z" fill="#fff" stroke={BRAND.bg} strokeWidth={2} /></svg>
      </div>
      <div style={{ position: 'absolute', left: 880, top: 330, whiteSpace: 'nowrap' }}>
        <div style={{ fontWeight: 900, fontSize: 92, color: '#fff', letterSpacing: -2, lineHeight: 1.1 }}>
          {letters.map((c, i) => {
            const t = interpolate(f, [SETTLE + i * 1.5, SETTLE + i * 1.5 + 10], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
            return <span key={i} style={{ display: 'inline-block', whiteSpace: 'pre', opacity: t, transform: `scale(${2.2 - 1.2 * t})`, filter: t < 1 ? `blur(${16 * (1 - t)}px)` : undefined }}>{c}</span>;
          })}
        </div>
        <div style={{ marginTop: 14, fontWeight: 900, fontSize: 46, color: LIME, opacity: interpolate(f, [SETTLE + 36, SETTLE + 50], [0, 1], clamp) }}>smartvid.app</div>
        <div style={{ marginTop: 10, fontWeight: 900, fontSize: 34, color: '#fff', opacity: 0.85 * interpolate(f, [SETTLE + 44, SETTLE + 58], [0, 1], clamp) }}>Every creative tool, one place.</div>
      </div>
    </AbsoluteFill>
  );
};
