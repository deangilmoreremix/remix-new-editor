// PROCESS (steps 2, 4, 5, 7, 8): graze-face-tour (camera / ui-entrance), ported from demos/camera/graze-face-tour/GrazeFaceTour.tsx (the FRESH protagonist).
// Kept (all tuned): CSS perspective 1050 / origin 50% 46%, big tilt (rx 12-20, ry +-20-30, rz +-5-6) with a path across the surface; elements float above the UI (H 120-180) with a same-shape soft shadow
// (offset .22h/.42h, scale 1+.0011h, blur 3.5+.085h, brightness .32 saturate .4, opacity min(.38,.16+.004h)); the float element is lifted (-.34h, -.78h); landing = easeFall bezier(.5,.05,.6,1) over FALL .34
// of the segment, land times staggered 0.2 -> 0.85 along the travel direction (parallel falls, never serial); camera path eased bezier(.45,0,.25,1); far end darkened; neon edge glow; blurred neon outlines behind;
// screen-space shallow depth of field (focus ellipse 58%x52%, outer blur 16 px, mask stops 34/72/92%); vignette; relay of segments with 7 f cross-fades (no black frame); segments are 66 f here (demo 50 f), then >= 15 f dead still.
// Changed: the "floating text" are real horizontal bands of the real masked screenshot (cropped at their true slot, x 362-1146 css), the ground is the same screenshot dimmed to .3 (so the landing band
// fills its own slot); plane drawn at K 1.5 (cam scale <= 1.1 => <= 1.65 px per css px, texture sharp); neon pink/violet -> lime/teal-dim (brand); focus ellipse moves with the segment; the lifted band is brightened 1.3x
// (card pitfall: airborne elements must not sink into the dark ground).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { LIME, Crop, Shot, Pill, cl } from './common';

const K = 1.5;
const X0 = 362, W = 784;
const easeIO = Easing.bezier(0.45, 0, 0.25, 1);
const easeFall = Easing.bezier(0.5, 0.05, 0.6, 1);
export type Band = { y0: number; y1: number; x0?: number; w?: number; land: number; H?: number };
export type Seg = { rx: number; ry: number; rz: number; scale: number; x: [number, number]; y: [number, number]; edge: 'left' | 'top'; bands: Band[]; focus: [number, number] };
const SEG = 66, FADE = 7;

const lift = (t: number, land: number, H: number) => {
  const FALL = 0.34;
  const p = Math.min(1, Math.max(0, (t - (land - FALL)) / FALL));
  return (1 - easeFall(p)) * H;
};

const Floating: React.FC<{ file: string; b: Band; t: number }> = ({ file, b, t }) => {
  const x0 = b.x0 ?? X0, w = b.w ?? W, hh = lift(t, b.land, b.H ?? 140);
  const body = <Crop file={file} x={x0} y={b.y0} w={w} h={b.y1 - b.y0} k={K} r={0} />;
  return (
    <div style={{ position: 'absolute', left: x0 * K, top: b.y0 * K, width: w * K, height: (b.y1 - b.y0) * K }}>
      {hh > 1.5 ? (
        <div style={{ position: 'absolute', inset: 0, transform: `translate(${hh * 0.22}px, ${hh * 0.42}px) scale(${1 + hh * 0.0011})`, filter: `blur(${3.5 + hh * 0.085}px) brightness(0.32) saturate(0.4)`, opacity: Math.min(0.38, 0.16 + hh * 0.004) * 1.6, pointerEvents: 'none' }}>{body}</div>
      ) : null}
      <div style={{ transform: `translate(${-hh * 0.34}px, ${-hh * 0.78}px)`, filter: hh > 1.5 ? `brightness(${1 + Math.min(0.45, hh * 0.0035)})` : undefined }}>{body}</div>
    </div>
  );
};

const Plane: React.FC<{ file: string; s: Seg; t: number }> = ({ file, s, t }) => {
  const cx = interpolate(t, [0, 1], s.x, { easing: easeIO }), cy = interpolate(t, [0, 1], s.y, { easing: easeIO });
  const col = { left: X0 * K, top: 90 * K, width: W * K, height: 760 * K };
  return (
    <AbsoluteFill style={{ perspective: 1050, perspectiveOrigin: '50% 46%' }}>
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, transformStyle: 'preserve-3d', transform: `scale(${s.scale}) rotateX(${s.rx}deg) rotateY(${s.ry}deg) rotateZ(${s.rz}deg) translate(${-cx * K}px, ${-cy * K}px)`, transformOrigin: '0 0' }}>
        <div style={{ position: 'absolute', left: 0, top: 0 }}>
          {/* neon edge light along the lit column */}
          {s.edge === 'left' ? (
            <>
              <div style={{ position: 'absolute', left: col.left - 90, top: col.top, width: 110, height: col.height, background: `linear-gradient(185deg, ${LIME}, #3a8f6b 55%, #1d4b3a)`, filter: 'blur(70px)', opacity: 0.55 }} />
              <div style={{ position: 'absolute', left: col.left - 14, top: col.top, width: 6, height: col.height, background: `linear-gradient(180deg, ${LIME}, #7fd6b0)`, filter: 'blur(3px)', opacity: 0.8 }} />
            </>
          ) : (
            <>
              <div style={{ position: 'absolute', left: col.left, top: col.top - 90, width: col.width, height: 110, background: `linear-gradient(90deg, ${LIME}, #3a8f6b 55%, #1d4b3a)`, filter: 'blur(70px)', opacity: 0.5 }} />
              <div style={{ position: 'absolute', left: col.left, top: col.top - 14, width: col.width, height: 6, background: `linear-gradient(90deg, ${LIME}, #7fd6b0)`, filter: 'blur(3px)', opacity: 0.75 }} />
            </>
          )}
          <Shot file={file} k={K} style={{ filter: 'brightness(.5) saturate(.9)' }} />
          {s.bands.map((b, i) => <Floating key={i} file={file} b={b} t={t} />)}
          {/* far end darkens */}
          <div style={{ position: 'absolute', left: 0, top: 0, width: 1440 * K, height: 900 * K, background: s.edge === 'left' ? 'linear-gradient(105deg, rgba(0,0,10,0) 30%, rgba(0,0,10,.18) 75%, rgba(0,0,10,.34) 100%)' : 'linear-gradient(175deg, rgba(0,0,10,0) 35%, rgba(0,0,10,.16) 80%, rgba(0,0,10,.32) 100%)', pointerEvents: 'none' }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const NeonRects: React.FC<{ drift: number }> = ({ drift }) => (
  <AbsoluteFill style={{ overflow: 'hidden' }}>
    <div style={{ position: 'absolute', left: -140 + drift * 40, top: 240, width: 620, height: 380, border: `4px solid ${LIME}`, borderRadius: 34, filter: 'blur(9px)', opacity: 0.32 }} />
    <div style={{ position: 'absolute', left: 60 + drift * 25, top: 700, width: 420, height: 260, border: '4px solid #3ad6a0', borderRadius: 28, filter: 'blur(10px)', opacity: 0.3 }} />
    <div style={{ position: 'absolute', right: -180 - drift * 30, top: -80, width: 560, height: 340, border: `4px solid ${LIME}`, borderRadius: 30, filter: 'blur(12px)', opacity: 0.25 }} />
  </AbsoluteFill>
);

const Stage: React.FC<{ file: string; segs: Seg[]; f: number }> = ({ file, segs, f }) => (
  <AbsoluteFill style={{ background: '#05070b' }}>
    {segs.map((s, i) => {
      const local = f - i * SEG;
      if (local < -FADE || local > SEG + FADE + 200) return null;
      const t = Math.min(1, Math.max(0, local / SEG));
      const last = i === segs.length - 1;
      const opacity = interpolate(local, [-FADE, 0, SEG - FADE, SEG], [i === 0 ? 1 : 0, 1, 1, last ? 1 : 0], cl);
      return <AbsoluteFill key={i} style={{ opacity }}><NeonRects drift={t} /><Plane file={file} s={s} t={t} /></AbsoluteFill>;
    })}
  </AbsoluteFill>
);

export const Graze: React.FC<{ n: number; file: string; segs: Seg[] }> = ({ n, file, segs }) => {
  const f = useCurrentFrame();
  const si = Math.min(segs.length - 1, Math.max(0, Math.floor(f / SEG)));
  const [fx, fy] = segs[si].focus;
  const mask = `radial-gradient(ellipse 70% 64% at ${fx}% ${fy}%, transparent 40%, rgba(0,0,0,.8) 76%, black 96%)`;
  return (
    <AbsoluteFill style={{ background: '#05070b', filter: 'brightness(1.5)' }}>
      <Stage file={file} segs={segs} f={f} />
      <AbsoluteFill style={{ filter: 'blur(9px)', WebkitMaskImage: mask, maskImage: mask }}><Stage file={file} segs={segs} f={f} /></AbsoluteFill>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 90% 80% at 50% 45%, transparent 40%, rgba(2,2,6,.4) 78%, rgba(1,1,4,.8) 100%)', pointerEvents: 'none' }} />
      <Pill n={n} from={4} f={f} />
    </AbsoluteFill>
  );
};

// ---- per-chapter paths (CSS px centres of the screenshot) ----
const SEC_FIELDS: Band[] = [
  { y0: 575, y1: 650, land: 0.24 }, { y0: 652, y1: 728, land: 0.42 }, { y0: 730, y1: 806, land: 0.6 }, { y0: 808, y1: 900, land: 0.8 },
];
export const G2: Seg[] = [ // website screenshot and logo
  { rx: 12, ry: 28, rz: -5, scale: 1.1, x: [560, 700], y: [190, 330], edge: 'left', focus: [44, 46], bands: [{ y0: 138, y1: 232, land: 0.22 }, { y0: 232, y1: 500, land: 0.5, H: 170 }, { y0: 505, y1: 568, land: 0.78 }] },
  { rx: 20, ry: -20, rz: 6, scale: 1.05, x: [760, 700], y: [400, 700], edge: 'top', focus: [40, 40], bands: SEC_FIELDS },
];
export const G4: Seg[] = [ // colors
  { rx: 14, ry: 28, rz: -5, scale: 1.08, x: [640, 740], y: [170, 430], edge: 'left', focus: [46, 50], bands: [{ y0: 92, y1: 160, land: 0.2 }, { y0: 186, y1: 280, land: 0.36 }, { y0: 290, y1: 384, land: 0.52 }, { y0: 392, y1: 488, land: 0.7 }] },
  { rx: 18, ry: -22, rz: 5, scale: 1.1, x: [800, 700], y: [520, 700], edge: 'top', focus: [42, 44], bands: [{ y0: 496, y1: 594, land: 0.22 }, { y0: 604, y1: 724, land: 0.52, H: 170 }, { y0: 732, y1: 848, land: 0.8 }] },
];
export const G5: Seg[] = [ // detected fonts
  { rx: 20, ry: -20, rz: 6, scale: 1.05, x: [820, 700], y: [150, 360], edge: 'top', focus: [40, 40], bands: [{ y0: 92, y1: 160, land: 0.2 }, { y0: 186, y1: 280, land: 0.4 }, { y0: 290, y1: 384, land: 0.6 }] },
  { rx: 14, ry: 28, rz: -5, scale: 1.1, x: [640, 760], y: [440, 640], edge: 'left', focus: [46, 50], bands: [{ y0: 392, y1: 488, land: 0.2 }, { y0: 494, y1: 598, land: 0.48, H: 170 }, { y0: 604, y1: 724, land: 0.72 }, { y0: 732, y1: 848, land: 0.85 }] },
];
export const G7: Seg[] = [ // past campaigns
  { rx: 12, ry: -26, rz: 4, scale: 1.08, x: [820, 700], y: [190, 420], edge: 'top', focus: [42, 44], bands: [{ y0: 92, y1: 160, land: 0.2 }, { y0: 186, y1: 280, land: 0.38 }, { y0: 290, y1: 384, land: 0.56 }, { y0: 392, y1: 488, land: 0.74 }] },
  { rx: 15, ry: 26, rz: -5, scale: 1.12, x: [620, 740], y: [560, 760], edge: 'left', focus: [46, 50], bands: [{ y0: 496, y1: 596, land: 0.2 }, { y0: 604, y1: 724, land: 0.45 }, { y0: 730, y1: 850, land: 0.78, H: 180 }] },
];
export const G8: Seg[] = [ // save: fields first, then the header and the Save button last
  { rx: 18, ry: -22, rz: 5, scale: 1.05, x: [760, 720], y: [720, 470], edge: 'top', focus: [42, 44], bands: [{ y0: 505, y1: 568, land: 0.8 }, { y0: 575, y1: 650, land: 0.68 }, { y0: 652, y1: 728, land: 0.56 }, { y0: 730, y1: 806, land: 0.44 }, { y0: 808, y1: 900, land: 0.3 }] },
  { rx: 15, ry: 26, rz: -5, scale: 1.08, x: [600, 980], y: [380, 200], edge: 'left', focus: [60, 34], bands: [{ y0: 232, y1: 500, land: 0.2 }, { y0: 138, y1: 232, x0: 362, w: 424, land: 0.5 }, { y0: 134, y1: 196, x0: 786, w: 360, land: 0.82, H: 190 }] },
];
