// dashboard-glow-highlight-pill (effects) ported from demos/effects/dashboard-glow-highlight-pill/DashboardGlowHighlightPill.tsx.
// Kept (all tuned): 60f timeline in 480x270 design space (DesignStage zoom), 10-key POSE table with inOutQuad between keys, title fade 0.30-0.355 inQuad, dash opacity 0.298-0.315,
// blur up 0.58-0.66 / down 0.80-0.93 (x0.52), dim 0.22, 6-key blob path (22x22 -> 96x16, monotone, no back-swing, fades 0.655-0.678), draw-on 0.655-0.775 outQuad,
// settle 0.79-0.93 (2.9 -> 1.0 px, bright -> thin), base before text (0.665 / 0.715), modal+stroke share ONE box and transform chain at 0.45/0.5 drift, SVG viewBox 1:1 px (no preserveAspectRatio none),
// blob = solid core + box-shadow (no screen blend), start point SX derived from the blob's last frame.
// Changed: the exchange dashboard is the REAL chapter screenshot (full width crop); the Focus Mode popup is a real crop of the same screenshot (the region the step is about);
// "Ready." becomes the step label; gold palette -> lime/white; blob path is affine-remapped so it still lands on the popup's bottom edge (mirror option for variety);
// popup size follows the crop aspect. After t=1 the final frame is held (>= 25f still).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { DesignStage, E, lerp, seg } from '../../../Motion';
import { BRAND } from '../../../beat';
import { Crop, Pill, Rect, stepLabel } from './common';

const KF = (rows: number[][], t: number): number[] => {
  if (t <= rows[0][0]) return rows[0].slice(1);
  for (let i = 1; i < rows.length; i++) {
    if (t <= rows[i][0]) {
      const a = rows[i - 1], b = rows[i];
      const p = E.inOutQuad((t - a[0]) / (b[0] - a[0]));
      return a.slice(1).map((_, k) => lerp(p, a[k + 1], b[k + 1]));
    }
  }
  return rows[rows.length - 1].slice(1);
};
const POSE = [
  [0.3, 34.0, -13.0, -7.0, 47.0, 1.62], [0.322, 24.0, -11.0, -5.5, 30.0, 1.44], [0.345, 13.0, -8.0, -3.5, 14.0, 1.22], [0.365, 5.5, -5.0, -1.6, 4.0, 1.055],
  [0.42, 2.6, -3.0, -0.6, 0.4, 1.005], [0.5, 2.2, -2.0, -0.3, 0.0, 0.966], [0.62, 1.8, -0.6, 0.0, -0.5, 0.943], [0.67, 1.6, 0.6, -0.4, -0.8, 0.852],
  [0.72, 1.4, 1.4, -0.8, -1.1, 0.707], [1.0, 1.2, 2.6, -0.9, -1.3, 0.7],
];
const BLOB = [[0.4, 80.5, 42.0, 22, 22], [0.44, 79.7, 46.5, 27, 30], [0.5, 77.7, 56.3, 29, 36], [0.56, 71.1, 63.9, 56, 25], [0.61, 57.6, 65.2, 82, 21], [0.65, 44.1, 67.4, 96, 16]];
const RW = 480, RH = 270, MRAD = 5, BO = 0.5, P_L = 100;
const DASH_R: Rect = { x: 0, y: 0, w: 2000, h: 1177 }; // 87% x 91% box = aspect 1.699

export const Glow: React.FC<{ n: number; popup: Rect; mw: number; mcx?: number; mcy?: number; mirror?: boolean; start?: number }> = ({ n, popup, mw, mcx = 50, mcy = 50, mirror = false, start = 3 }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, Math.max(0, (f - start) / 60));
  const file = n === 1 ? 'overview' : ['overview', 'how-it-works-steps', 'ai-video-watermark-remover-card', 'ai-video-object-remover-and-logo-remover-cards', 'removing-a-watermark-in-video-studio'][n - 1];
  const label = stepLabel(n);

  // popup geometry (design px). height follows the crop aspect.
  const BW = (RW * mw) / 100;
  const BH = (BW / popup.w) * popup.h;
  const mh = (BH / RH) * 100;
  const kP = BW / popup.w;
  const sxFrac = 0.3245;
  const ex = mirror ? mcx + mw / 2 - sxFrac * mw : mcx - mw / 2 + sxFrac * mw; // blob / stroke start x on the bottom edge (%)
  const ey = mcy + mh / 2;
  const SX = ((ex - (mcx - mw / 2)) / mw) * BW;
  const sx0 = mirror ? 19.5 : 80.5;
  const TRACE_D =
    `M${SX.toFixed(1)} ${(BH - BO).toFixed(1)} L${(MRAD + BO).toFixed(1)} ${(BH - BO).toFixed(1)} A${MRAD} ${MRAD} 0 0 1 ${BO} ${(BH - MRAD - BO).toFixed(1)} L${BO} ${(MRAD + BO).toFixed(1)}` +
    ` A${MRAD} ${MRAD} 0 0 1 ${(MRAD + BO).toFixed(1)} ${BO} L${(BW - MRAD - BO).toFixed(1)} ${BO} A${MRAD} ${MRAD} 0 0 1 ${(BW - BO).toFixed(1)} ${(MRAD + BO).toFixed(1)}` +
    ` L${(BW - BO).toFixed(1)} ${(BH - MRAD - BO).toFixed(1)} A${MRAD} ${MRAD} 0 0 1 ${(BW - MRAD - BO).toFixed(1)} ${(BH - BO).toFixed(1)} L${SX.toFixed(1)} ${(BH - BO).toFixed(1)}`;

  const yOut = seg(t, 0.3, 0.355, E.inQuad);
  const br = 0.85 + 0.15 * Math.sin(t * Math.PI * 9);
  const [prx, pry0, ptx0, pty, ps] = KF(POSE, t);
  const pry = mirror ? -pry0 : pry0, ptx = mirror ? -ptx0 : ptx0;
  const dashOp = t >= 0.298 ? seg(t, 0.298, 0.315) : 0;
  const blUp = seg(t, 0.58, 0.66, E.inOutQuad), blDown = seg(t, 0.8, 0.93, E.inOutQuad);
  const bl = blUp * (1 - blDown * 0.52);
  const gOn = seg(t, 0.385, 0.425, E.outCubic), gOff = seg(t, 0.655, 0.678, E.inQuad);
  const [bx0, by0, bw, bh] = KF(BLOB, t);
  const bx = sx0 + ((bx0 - 80.5) * (ex - sx0)) / (44.1 - 80.5);
  const by = 42 + ((by0 - 42) * (ey - 42)) / (67.4 - 42);
  const dr = seg(t, 0.655, 0.775, E.outQuad), settle = seg(t, 0.79, 0.93, E.inOutQuad);
  const mBase = seg(t, 0.665, 0.75, E.outCubic), mc = seg(t, 0.715, 0.84, E.outCubic);
  const mDrift = ` rotateX(${(prx * 0.45).toFixed(2)}deg) rotateY(${(pry * 0.45).toFixed(2)}deg) translate(${(ptx * 0.5).toFixed(2)}%,${(pty * 0.5).toFixed(2)}%)`;
  const modalTransform = `translate(-50%,-50%) scale(${(0.985 + mc * 0.015).toFixed(4)})` + mDrift;
  const fs = Math.min(27, 430 / (label.length * 0.58));

  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <DesignStage bg="#05070a" raster="zoom">
        <div style={{ position: 'absolute', inset: 0, background: '#05070a', overflow: 'hidden', perspective: 800 }}>
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'radial-gradient(130% 95% at 42% -8%,rgba(217,255,0,.10),rgba(90,110,0,.05) 42%,rgba(0,0,0,0) 74%)' }} />
          <div style={{ position: 'absolute', left: '50%', top: '49%', transform: 'translate(-50%,-50%)', fontSize: fs, fontWeight: 900, fontFamily: BRAND.font, letterSpacing: 0.2, whiteSpace: 'nowrap', background: 'linear-gradient(178deg,#ffffff 6%,#f3ffa8 44%,#d9ff00 70%,#a9c400 100%)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', opacity: 1 - yOut,
            filter: `drop-shadow(0 0 7px rgba(217,255,0,${(0.8 * br).toFixed(2)})) drop-shadow(0 0 20px rgba(217,255,0,${(0.5 * br).toFixed(2)})) drop-shadow(0 0 44px rgba(160,200,0,.3))` }}>
            {label}
          </div>
          {/* the real screenshot as the "dashboard" */}
          <div style={{ position: 'absolute', left: '50%', top: '50%', width: '87%', height: '91%', opacity: dashOp,
            transform: `translate(-50%,-50%) translate(${ptx.toFixed(2)}%,${pty.toFixed(2)}%) rotateX(${prx.toFixed(2)}deg) rotateY(${pry.toFixed(2)}deg) scale(${ps.toFixed(4)})` }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 6, border: '1px solid #24272d', overflow: 'hidden', boxShadow: '0 20px 50px rgba(0,0,0,.6)', background: '#050505',
              filter: `blur(${(bl * 4.5).toFixed(2)}px) brightness(${(1.3 + bl * 0.05).toFixed(3)}) saturate(1.06)` }}>
              <Crop file={file} R={DASH_R} k={(RW * 0.87) / DASH_R.w} />
            </div>
          </div>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(6,5,4,.4)', opacity: blUp * 0.22, pointerEvents: 'none' }} />
          {/* travelling light blob: solid core + box-shadow glow */}
          <div style={{ position: 'absolute', left: `${bx.toFixed(2)}%`, top: `${by.toFixed(2)}%`, width: Number(bw.toFixed(1)), height: Number(bh.toFixed(1)), borderRadius: Number((bh / 2).toFixed(1)), transform: 'translate(-50%,-50%)',
            background: 'radial-gradient(60% 60% at 50% 50%,#ffffff 0%,#fbffe0 40%,#eaff7a 66%,rgba(217,255,0,.5) 85%,rgba(217,255,0,0))', filter: 'blur(2px)', opacity: gOn * (1 - gOff), pointerEvents: 'none',
            boxShadow: '0 0 18px rgba(230,255,110,.95),0 0 44px rgba(217,255,0,.6),0 0 90px rgba(170,210,0,.35)' }} />
          {/* popup = real crop */}
          <div style={{ position: 'absolute', left: `${mcx}%`, top: `${mcy}%`, width: `${mw}%`, height: `${mh}%`, transform: modalTransform, opacity: Math.max(mBase * 0.72, mc), borderRadius: MRAD, overflow: 'hidden', background: '#0b0c0a',
            border: '1px solid rgba(217,255,0,.3)', boxShadow: `0 0 ${(12 * mc).toFixed(1)}px rgba(217,255,0,${(0.3 * mc).toFixed(3)}),0 18px 44px rgba(0,0,0,.72)`, boxSizing: 'border-box' }}>
            <div style={{ position: 'absolute', left: -1, top: -1 }}><Crop file={file} R={popup} k={kP} /></div>
          </div>
          {/* glow stroke: same box + same transform chain, 1:1 px viewBox */}
          <div style={{ position: 'absolute', left: `${mcx}%`, top: `${mcy}%`, width: `${mw}%`, height: `${mh}%`, transform: modalTransform, pointerEvents: 'none', opacity: dr > 0.001 ? 1 - settle * 0.42 : 0, mixBlendMode: 'screen' }}>
            <svg viewBox={`0 0 ${BW.toFixed(2)} ${BH.toFixed(2)}`} style={{ width: '100%', height: '100%', overflow: 'visible' }}>
              <path d={TRACE_D} pathLength={P_L} fill="none" stroke={settle > 0.5 ? BRAND.lime : '#f6ffc0'} strokeWidth={Number((2.9 - settle * 1.9).toFixed(2))} strokeLinecap="round" strokeDasharray={`${P_L} ${P_L}`} strokeDashoffset={Number((P_L * (1 - dr)).toFixed(1))}
                style={{ filter: settle > 0.001 ? `drop-shadow(0 0 ${(3 - settle * 2.3).toFixed(2)}px rgba(230,255,110,${(0.95 - settle * 0.5).toFixed(2)})) drop-shadow(0 0 ${(10 - settle * 8).toFixed(1)}px rgba(217,255,0,${(0.75 - settle * 0.62).toFixed(2)}))` : 'drop-shadow(0 0 3px rgba(230,255,110,.95)) drop-shadow(0 0 10px rgba(217,255,0,.75)) drop-shadow(0 0 26px rgba(170,210,0,.4))' }} />
            </svg>
          </div>
        </div>
      </DesignStage>
      <Pill n={n} opacity={seg(f, 28, 44)} />
    </AbsoluteFill>
  );
};
