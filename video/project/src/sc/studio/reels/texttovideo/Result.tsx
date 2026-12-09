// chip-lift-to-user-pill (interaction) ported from demos/interaction/chip-lift-to-user-pill/ChipLiftToUserPill.tsx, design space 480x270 via DesignStage, t = frame/150 (the tuned 150 f timeline), then a hold.
// Kept (all tuned): 4x3 chip grid 40x24 (gaps 10/9), target at column 2 / row 2, appended last (top layer); the 3-step hard-cut invert a = seg(.04->.085, linear) quantised to 0/.5/1 (NO easing);
// others fade + scale .9 by Manhattan distance d0 = .10 + dist*.022, each .075 outQuad; the target grows LEFT-anchored 40 -> 190 over t .26-.44 outCubic; the name types on g (stagger .052 instead of .062 for 13 chars,
// still inside g<1 and finishing before the dot), dot outBack at g .85-1 pinned to w-15; connector 0 -> 90 px t .47-.57; badge 26 px scale .8 -> 1 t .56-.63. The old 2-letter labels fade within g*5.
// Changed: the 12 chips are REAL crops of the studio's sidebar nav (the 12 studios) and the target is the highlighted Video item; inverted = lime fill with the crop multiplied onto it; the pill types the studio
// name "Text to Video"; dot is ink; the badge is a circle holding the first result clip, which then expands into a 16:9 panel (second clip below it) over the dimmed real result screenshot. Caption dropped (no invented copy).
import React from 'react';
import { AbsoluteFill, Easing, interpolate } from 'remotion';
import { useCurrentFrame } from 'remotion';
import { DesignStage, E, lerp, seg } from '../../../Motion';
import { GuideImg, ResultClip } from '../../StudioFilm';
import { BG, BRAND, CL, Crop, ID, LIME, NAME, RESULTS, Rect, stepFile } from './common';

const COLS = 4, ROWS = 3, CW = 40, CH = 24, GX = 10, GY = 9, GX0 = 8, GY0 = 70;
const TC = 1, TR = 1, PW0 = CW, PW1 = 190;
const TX = GX0 + TC * (CW + GX), TY = GY0 + TR * (CH + GY);
// sidebar nav items (display coords of the 2000 px preview), crop 94x72 each; Video is the lime one
const NAV: Record<string, number> = { APPS: 171, EXPLORE: 248, TEMPLATES: 326, ACADEMY: 402, IMAGE: 541, EDIT: 617, UPSCALE: 695, CHARACTER: 771, PRODUCT: 863, BRAND: 941, VIDEO: 1080, CINEMA: 1156 }; // label baseline y (display coords)
const ORDER = ['APPS', 'EDIT', 'IMAGE', 'ACADEMY', 'EXPLORE', 'VIDEO', 'UPSCALE', 'BRAND', 'TEMPLATES', 'CHARACTER', 'PRODUCT', 'CINEMA'];
const navRect = (key: string): Rect => [6, NAV[key] - 62, 82, 76];
const cells = ORDER.map((key, i) => {
  const r = Math.floor(i / COLS), c = i % COLS;
  return { key, x: GX0 + c * (CW + GX), y: GY0 + r * (CH + GY), dist: Math.abs(c - TC) + Math.abs(r - TR), isT: c === TC && r === TR };
});
const OTHERS = cells.filter((c) => !c.isT);
const NAME_CHARS = NAME.split('');
const KC = 0.42; // design px per CSS px of the nav crop (-> 1.85 css px per px at 4x, texture is 2x)
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

const NavChip: React.FC<{ k: string; invert?: boolean; opacity?: number }> = ({ k, invert, opacity = 1 }) => (
  <div style={{ position: 'absolute', left: (CW - 82 * 0.72 * KC) / 2, top: (CH - 76 * 0.72 * KC) / 2, opacity, filter: invert ? 'invert(1)' : undefined, mixBlendMode: invert ? 'multiply' : undefined }}>
    <Crop file={stepFile(4)} r={navRect(k)} k={KC} />
  </div>
);

export const Result: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 150);
  const a = seg(t, 0.04, 0.085, E.linear);
  const aq = a < 0.34 ? 0 : a < 0.67 ? 0.5 : 1;
  const g = seg(t, 0.26, 0.44, E.outCubic);
  const w = lerp(g, PW0, PW1);
  const dq = seg(g, 0.85, 1, E.outBack);
  const cw = seg(t, 0.47, 0.57, E.outQuad);
  const bp = seg(t, 0.56, 0.63, E.outCubic);
  // clips: badge (circle) -> panel A, panel B slides in
  const ex = interpolate(f, [150, 188], [0, 1], { ...CL, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const bIn = interpolate(f, [164, 192], [0, 1], { ...CL, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const lineFade = 1 - ex;
  const bx = 1424, by = 468, bs = 104;
  const A = { x: 1136, y: 120, w: 680, h: 380 }, B = { x: 1136, y: 540, w: 680, h: 380 };
  const ax = lerp(ex, bx, A.x), ay = lerp(ex, by, A.y), aw = lerp(ex, bs, A.w), ah = lerp(ex, bs, A.h), ar = lerp(ex, 52, 26);
  const backIn = interpolate(f, [0, 10], [0, 1], CL);
  const shotIn = interpolate(f, [150, 186], [0, 1], { ...CL, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  return (
    <AbsoluteFill style={{ background: BG }}>
      <AbsoluteFill style={{ opacity: backIn * 0.9 }}>
        <div style={{ position: 'absolute', left: 0, top: -60, filter: 'blur(9px) brightness(0.3) saturate(0.8)', transform: 'scale(1.04)' }}>
          <GuideImg studio={ID} file={stepFile(4)} style={{ width: 1920, height: 1200, maxWidth: 'none' }} />
        </div>
      </AbsoluteFill>
      <DesignStage bg="transparent">
        <div style={{ position: 'absolute', left: 20, top: 15, width: 440, height: 240 }}>
          {OTHERS.map((o, i) => {
            const d0 = 0.1 + o.dist * 0.022;
            const p = seg(t, d0, d0 + 0.075, E.outQuad);
            return (
              <div key={i} style={{ position: 'absolute', left: o.x, top: o.y, width: CW, height: CH, borderRadius: CH / 2, background: '#0b1016', border: '1px solid #2a323c', overflow: 'hidden', boxSizing: 'border-box', opacity: 1 - p, transform: `scale(${lerp(p, 1, 0.9)})` }}>
                <NavChip k={o.key} />
              </div>
            );
          })}
          <div style={{ position: 'absolute', left: TX, top: TY, width: w, height: CH, borderRadius: CH / 2, background: aq === 0 ? '#0b1016' : aq === 0.5 ? '#6f8000' : LIME, border: `1px solid ${aq === 0 ? '#2a323c' : LIME}`, overflow: 'hidden', boxSizing: 'border-box', boxShadow: aq ? `0 0 6px ${LIME}88` : undefined }}>
            <div style={{ position: 'absolute', left: 0, top: 0, width: CW, height: CH, opacity: 1 - clamp01(g * 5) }}>
              <NavChip k="VIDEO" invert={aq > 0} />
            </div>
            <div style={{ position: 'absolute', left: 13, top: 0, height: CH, display: 'flex', alignItems: 'center', whiteSpace: 'nowrap' }}>
              {NAME_CHARS.map((ch, i) => {
                const p = seg(g, 0.18 + i * 0.052, 0.18 + i * 0.052 + 0.05, E.outQuad);
                return <span key={i} style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 11, color: BG, opacity: p, whiteSpace: 'pre', transform: `translateY(${lerp(p, 2, 0)}px)`, display: 'inline-block' }}>{ch}</span>;
              })}
            </div>
            <div style={{ position: 'absolute', top: (CH - 7) / 2, left: w - 15, width: 7, height: 7, borderRadius: '50%', background: BG, opacity: clamp01(dq * 2), transform: `scale(${dq})` }} />
          </div>
          <div style={{ position: 'absolute', left: TX + PW1, top: TY + CH / 2, height: 1, width: `${(cw * 90).toFixed(1)}px`, background: LIME, opacity: lineFade }} />
        </div>
      </DesignStage>
      {/* crisp real result screenshot region, bottom-left, after the pill row */}
      <div style={{ position: 'absolute', left: 112, top: 740 + (1 - shotIn) * 60, opacity: shotIn, borderRadius: 22, boxShadow: "0 0 0 2px rgba(255,255,255,0.16)" }}>
        <Crop file={stepFile(4)} r={[322, 424, 1452, 424]} k={0.85} radius={22} />
      </div>
      {/* badge -> panel A (first result clip) */}
      {bp > 0 ? (
        <div style={{ position: 'absolute', left: ax, top: ay, width: aw, height: ah, borderRadius: ar, overflow: 'hidden', opacity: bp, transform: `scale(${lerp(bp, 0.8, 1)})`, boxShadow: `0 0 0 3px ${LIME}, 0 0 34px ${LIME}66` }}>
          <ResultClip name={RESULTS[0]} style={{ width: '100%', height: '100%' }} />
        </div>
      ) : null}
      {bIn > 0 ? (
        <div style={{ position: 'absolute', left: B.x + (1 - bIn) * 160, top: B.y, width: B.w, height: B.h, borderRadius: 26, overflow: 'hidden', opacity: bIn, boxShadow: `0 0 0 3px ${LIME}, 0 0 34px ${LIME}66` }}>
          <ResultClip name={RESULTS[1]} style={{ width: B.w, height: B.h }} />
        </div>
      ) : null}
      <div style={{ position: 'absolute', left: 56, top: 34, opacity: shotIn, transform: `translateY(${(1 - shotIn) * -16}px)`, display: 'inline-flex', alignItems: 'center', gap: 14, padding: '12px 30px 12px 18px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${LIME}`, boxShadow: `0 0 28px ${LIME}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff' }}>
        <span style={{ width: 20, height: 20, borderRadius: 10, background: LIME }} />Result
      </div>
    </AbsoluteFill>
  );
};
