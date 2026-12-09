// ui-to-brand-morph, variant B (input-morph-assemble). Kept (tuned): CLICK 22 (cursor 22f outCubic in, press .82 for 4f, button flash 6f), FLY 26 (content flies out accelerating
// 12f in-cubic to (+700,-380) rotate -10deg), MORPH 34 spring(damping 13, stiffness 90, mass .9) driving x/y/w/h/r together, border -> solid fill with the same spring,
// three primitives drop from -260px at 56/70/84 with spring(damping 12, stiffness 110, mass .85), breathing scale 1 +-.03 sin(.18 rad/f) from 108, origin on the mark centre.
// Changed: the "input box" is a REAL crop of the toolbar (Save highlighted) instead of an empty input; palette lime/white; mark sits higher (CY 430) and, after it settles,
// "smartvid.app" lands letter by letter (scale 1.6->1 + blur 14->0, big+blurry while arriving, sharp on landing) and the studio line fades in below; final >=30f still.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig, interpolate, spring, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, clamp, ease, stepFile } from './common';

const CX = 960, CY = 430, LIME = BRAND.lime, WHITE = '#f4f6ee';
const FINAL = {
  mainPill: { x: CX - 150, y: CY + 10, w: 300, h: 108, r: 54 },
  bigDot: { x: CX - 204, y: CY + 10, d: 108 },
  vPill: { x: CX + 96, y: CY - 152, w: 108, h: 260, r: 54 },
  smallDot: { x: CX + 150, y: CY - 226, d: 76 },
};
const WORD = 'smartvid.app';

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const CLICK = 22, FLY = 26, MORPH = 34, DROPS = [56, 70, 84], SETTLE = 108, WORD0 = 88;
  const box0 = { x: CX - 430, y: CY - 70, w: 860, h: 141, r: 26 };
  const cursorX = interpolate(f, [0, CLICK], [1500, box0.x + 780], { ...clamp, easing: Easing.out(Easing.cubic) });
  const cursorY = interpolate(f, [0, CLICK], [900, box0.y + 70], { ...clamp, easing: Easing.out(Easing.cubic) });
  const press = f >= CLICK && f <= CLICK + 4 ? 0.82 : 1;
  const cursorGone = interpolate(f, [FLY + 4, FLY + 12], [1, 0], clamp);
  const flash = f >= CLICK && f <= CLICK + 6;
  const flyT = interpolate(f, [FLY, FLY + 12], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  const m = spring({ frame: f - MORPH, fps, config: { damping: 13, stiffness: 90, mass: 0.9 } });
  const mainTop = FINAL.mainPill.y - FINAL.mainPill.h / 2;
  const bx = interpolate(m, [0, 1], [box0.x, FINAL.mainPill.x]);
  const by = interpolate(m, [0, 1], [box0.y, mainTop]);
  const bw = interpolate(m, [0, 1], [box0.w, FINAL.mainPill.w]);
  const bh = interpolate(m, [0, 1], [box0.h, FINAL.mainPill.h]);
  const br = interpolate(m, [0, 1], [box0.r, FINAL.mainPill.r]);
  const drop = (i: number) => spring({ frame: f - DROPS[i], fps, config: { damping: 12, stiffness: 110, mass: 0.85 } });
  const breathe = f >= SETTLE ? 1 + 0.03 * Math.sin((f - SETTLE) * 0.18) : 1;
  const dropY = (fy: number, s: number) => interpolate(s, [0, 1], [-260, fy]);
  const s0 = drop(0), s1 = drop(1), s2 = drop(2);
  const glow = '0 0 40px rgba(217,255,0,0.25)';
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${breathe})`, transformOrigin: `${CX}px ${CY - 40}px` }}>
        <div style={{ position: 'absolute', left: bx, top: by, width: bw, height: bh, borderRadius: br, border: `4px solid ${LIME}`, background: `rgba(217,255,0,${m})`, boxSizing: 'border-box', overflow: 'hidden', boxShadow: m > 0.6 ? '0 0 60px rgba(217,255,0,0.35)' : 'none' }}>
          <div style={{ position: 'absolute', left: -4, top: -4, opacity: (1 - flyT) * (1 - m), transform: `translate(${flyT * 700}px, ${-flyT * 380}px) rotate(${-flyT * 10}deg)` }}>
            <Crop file={stepFile(10)} x={560} y={118} w={450} h={74} ow={860} oh={141} />
            {flash && <div style={{ position: 'absolute', left: 726, top: 32, width: 113, height: 77, borderRadius: 16, background: 'rgba(255,255,255,.55)' }} />}
          </div>
        </div>
        {f >= DROPS[0] && <div style={{ position: 'absolute', left: FINAL.bigDot.x - FINAL.bigDot.d / 2, top: dropY(FINAL.bigDot.y - FINAL.bigDot.d / 2, s0), width: FINAL.bigDot.d, height: FINAL.bigDot.d, borderRadius: '50%', background: WHITE, boxShadow: glow }} />}
        {f >= DROPS[1] && <div style={{ position: 'absolute', left: FINAL.vPill.x - FINAL.vPill.w / 2, top: dropY(FINAL.vPill.y - FINAL.vPill.h / 2, s1), width: FINAL.vPill.w, height: FINAL.vPill.h, borderRadius: FINAL.vPill.r, background: WHITE, boxShadow: glow }} />}
        {f >= DROPS[2] && <div style={{ position: 'absolute', left: FINAL.smallDot.x - FINAL.smallDot.d / 2, top: dropY(FINAL.smallDot.y - FINAL.smallDot.d / 2, s2), width: FINAL.smallDot.d, height: FINAL.smallDot.d, borderRadius: '50%', background: LIME, boxShadow: '0 0 40px rgba(217,255,0,0.45)' }} />}
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: cursorX, top: cursorY, opacity: cursorGone, transform: `scale(${press})`, zIndex: 50 }}>
        <svg width={46} height={46} viewBox="0 0 24 24"><path d="M3 2 L3 19 L8 14.5 L11.5 22 L14.5 20.5 L11 13.5 L18 13.5 Z" fill="#fff" stroke="#05070b" strokeWidth={1.4} strokeLinejoin="round" /></svg>
      </div>
      <div style={{ position: 'absolute', left: 0, width: 1920, top: 640, display: 'flex', justifyContent: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 124, color: '#fff', letterSpacing: -2 }}>
        {WORD.split('').map((ch, i) => {
          const c = ease(f, WORD0 + i * 2.5, WORD0 + i * 2.5 + 10);
          return <span key={i} style={{ display: 'inline-block', opacity: c, transform: `scale(${1 + (1 - c) * 0.6})`, filter: `blur(${(1 - c) * 14}px)`, color: ch === '.' ? LIME : '#fff' }}>{ch}</span>;
        })}
      </div>
      <div style={{ position: 'absolute', left: 0, width: 1920, top: 800, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 46, color: 'rgba(255,255,255,.82)', opacity: ease(f, 108, 122), transform: `translateY(${(1 - ease(f, 108, 122)) * 18}px)` }}>
        Every creative tool, one place.
      </div>
    </AbsoluteFill>
  );
};
