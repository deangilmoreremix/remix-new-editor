// ui-strip-away-outro (close) ported from demos/outro/ui-strip-away-outro. Kept (all tuned): CLICK f34, six strip layers outer->centre (+4f each from CLICK+4: sidebar, display half, webcam half,
// top bar left/right, tabs row), STRIP_DUR 14f with in-quad (accelerating exit) + per-layer directional offsets, layers are whole UI blocks, button spring(12,220) press pulse, the button slides to screen centre
// over 18f (inOut cubic) while scaling x1.5 with a glow that grows with the black-out, button fade at CLICK+52 (12f), wordmark spring(14,90) at CLICK+62 scaling .86->1, cursor fades 10f after the click,
// button always on top. Changed: the 'editor' is the REAL Export screenshot cut into semantic UI blocks (clip rects of the same frame), the survivor is the real lime Export tab crop (a terminal action),
// glow is lime (high contrast on black), wordmark = 'smartvid.app' + tagline; shot is 10 beats = 148f (demo 130f) so the wordmark holds ~50f. The button grows 1.2 -> 1.8x CSS (still texture-sharp).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, OX, Rect, Shot, clamp, stepFile } from './common';

const CLICK = 34, STRIP_DUR = 14, BTN_FADE = CLICK + 52, LOGO_IN = CLICK + 62;
const strip = (f: number, start: number, dx: number, dy: number) => {
  const p = interpolate(f, [start, start + STRIP_DUR], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) });
  return { opacity: 1 - p, transform: `translate(${dx * p}px, ${dy * p}px)` };
};
const Layer: React.FC<{ r: Rect; style: React.CSSProperties }> = ({ r, style }) => (
  <div style={{ position: 'absolute', left: OX + r.x * 1.2, top: r.y * 1.2, width: r.w * 1.2, height: r.h * 1.2, overflow: 'hidden', ...style }}>
    <div style={{ position: 'absolute', left: -r.x * 1.2, top: -r.y * 1.2 }}><Shot file={stepFile(7)} /></div>
  </div>
);
const BTN: Rect = { x: 200, y: 121, w: 84, h: 50 }; // the lime Export tab (ring included)

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sidebar = strip(f, CLICK + 4, -140, 0);
  const disp = strip(f, CLICK + 8, 90, 20);
  const webcam = strip(f, CLICK + 12, -70, 40);
  const topL = strip(f, CLICK + 16, -80, -60);
  const topR = strip(f, CLICK + 16, 80, -60);
  const tabs = strip(f, CLICK + 20, 0, -50);
  const dark = interpolate(f, [CLICK + 20, CLICK + 20 + STRIP_DUR + 6], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) });

  const press = spring({ frame: f - CLICK, fps, config: { damping: 12, stiffness: 220 } });
  const pressScale = f < CLICK ? 1 : 1 - 0.12 * Math.sin(Math.min(1, press) * Math.PI);
  const btnOp = interpolate(f, [BTN_FADE, BTN_FADE + 12], [1, 0], clamp);
  const mv = interpolate(f, [CLICK + 24, CLICK + 24 + 18], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const kk = 1.2 + 0.6 * mv;
  const bw = BTN.w * kk, bh = BTN.h * kk;
  const x0 = OX + BTN.x * 1.2, y0 = BTN.y * 1.2;
  const bx = x0 + (960 - bw / 2 - x0) * mv, by = y0 + (540 - bh / 2 - y0) * mv;
  const logo = spring({ frame: f - LOGO_IN, fps, config: { damping: 14, stiffness: 90 } });
  const cx = interpolate(f, [4, CLICK - 2], [820, OX + 242 * 1.2], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const cy = interpolate(f, [4, CLICK - 2], [640, 150 * 1.2], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const curOp = interpolate(f, [CLICK + 6, CLICK + 16], [1, 0], clamp);

  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <Layer r={{ x: 0, y: 0, w: 68, h: 900 }} style={sidebar} />
      <Layer r={{ x: 750, y: 186, w: 690, h: 714 }} style={disp} />
      <Layer r={{ x: 68, y: 186, w: 682, h: 714 }} style={webcam} />
      <Layer r={{ x: 68, y: 0, w: 682, h: 104 }} style={topL} />
      <Layer r={{ x: 750, y: 0, w: 690, h: 104 }} style={topR} />
      <Layer r={{ x: 68, y: 104, w: 1372, h: 82 }} style={tabs} />
      <div style={{ position: 'absolute', left: bx + bw / 2 - 450, top: by + bh / 2 - 450, width: 900, height: 900, borderRadius: 450, background: `radial-gradient(circle, ${BRAND.lime}${Math.round(60 * mv * dark).toString(16).padStart(2, '0')} 0%, transparent 65%)`, opacity: btnOp, zIndex: 29 }} />
      <div style={{ position: 'absolute', left: bx, top: by, opacity: btnOp, transform: `scale(${pressScale})`, borderRadius: 22, overflow: 'hidden', zIndex: 30, boxShadow: `0 0 ${30 + 40 * mv}px ${BRAND.lime}${Math.round((0.3 + 0.4 * mv) * 255).toString(16).padStart(2, '0')}` }}>
        <Crop file={stepFile(7)} x={BTN.x} y={BTN.y} w={BTN.w} h={BTN.h} k={kk} r={22} />
      </div>
      {f >= LOGO_IN ? (
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ opacity: logo, transform: `scale(${0.86 + 0.14 * logo})`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 30 }}>
            <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 110, color: '#fff', letterSpacing: 1 }}>smartvid.app</div>
            <div style={{ fontFamily: BRAND.font, fontWeight: 800, fontSize: 36, letterSpacing: 4, color: BRAND.lime }}>Every creative tool, one place.</div>
          </div>
        </AbsoluteFill>
      ) : null}
      <svg width={40} height={44} viewBox="0 0 20 22" style={{ position: 'absolute', left: cx, top: cy, opacity: curOp, zIndex: 40 }}>
        <path d="M2 1 L2 17 L6.5 13.2 L9.4 20 L12.4 18.7 L9.5 12 L15 11.6 Z" fill="#fff" stroke="#05070b" strokeWidth="1.4" />
      </svg>
    </AbsoluteFill>
  );
};
