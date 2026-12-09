// PROCESS (protagonist, fresh): transition-travel, both variants.
// A shared-element-morph (SharedElementMorph.tsx): a close-up of one real card (a crop of the step screenshot) holds, then shrinks/moves/gains
// rounded corners and lands exactly in its slot of the full screenshot. Kept: hold 35 f, morph 25 f bezier(.4,0,.2,1) to 1.03 then 10 f out(cubic)
// back to 1 (position/size/radius share ONE progress p), content rendered at slot size and scaled with the container (same object), shadow converging
// 36/110/.32 -> 2/8/.06, background at .9 opacity then 5 f to 1 across the landing frame, slot rect exact to the pixel (measured on the still).
// C letterform-zoom (LetterformZoom.tsx): giant title with the counter of a letter cut out of a plate (SVG mask), new page visible only through the hole,
// scale = 28^t with t = bezier(.6,0,.85,.5) over f25-85, origin on the counter centre, plate opacity 1->0 over scale 15..24, blur = desired/scale,
// page micro-dolly 1->1.1 then 25 f back to 1.
// Changed: the card/page are real screenshot crops, plate = brand lime with the word "Explore" (Inter 900) and the 'o' counter as the hole (centre
// measured at runtime with getExtentOfChar, not hand-estimated), A starts at 600 px wide (1.9x css, texture limit) instead of full screen.
import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';
import { LIME, Pill, Shot, Stage, View, clamp01 } from './common';

export const morphSfx = (): StudioSfx[] => [{ at: 30, src: 'air-woosh-quick', vol: 0.25 }, { at: 62, src: 'click-camera', vol: 0.35 }, { at: 62, src: 'hit-weak', vol: 0.22 }];
export const zoomSfx = (): StudioSfx[] => [{ at: 22, src: 'riser-cine', vol: 0.3 }, { at: 84, src: 'impact-cine-big', vol: 0.3 }];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const Z = 4 / 3; // background zoom (1440 css -> 1920 px)

/** A: slot = card rect in css px of the screenshot; oy = vertical screen offset of the zoomed screenshot. */
export const Morph: React.FC<{ i: number; file: string; slot: [number, number, number, number]; oy: number }> = ({ i, file, slot, oy }) => {
  const f = useCurrentFrame();
  const [cx, cy, cw, ch] = slot;
  const SLOT = { x: cx * Z, y: cy * Z - oy, w: cw * Z, h: ch * Z, r: 18 };
  const W0 = 600, H0 = (W0 * ch) / cw;
  const FULL = { x: 960 - W0 / 2, y: 540 - H0 / 2, w: W0, h: H0, r: 30 };
  const drive = interpolate(f, [35, 60], [0, 1.03], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.4, 0, 0.2, 1) });
  const settle = interpolate(f, [60, 70], [1.03, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const p = f <= 60 ? drive : settle;
  const x = lerp(FULL.x, SLOT.x, p), y = lerp(FULL.y, SLOT.y, p), w = lerp(FULL.w, SLOT.w, p), h = lerp(FULL.h, SLOT.h, p), r = lerp(FULL.r, SLOT.r, p);
  const ps = clamp01(p);
  const bgO = interpolate(f, [58, 63], [0.9, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
  const bgDim = interpolate(f, [0, 12], [0.45, 0.9], { extrapolateRight: 'clamp' });
  const glow = interpolate(ps, [0, 1], [1, 0.35]);
  const ring = interpolate(f, [62, 72, 100], [0, 1, 0.7], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const k = w / cw; // card content scale (screen px per css px)
  return (
    <Stage>
      <div style={{ position: 'absolute', left: 0, top: -oy, opacity: bgO * bgDim }}><Shot file={file} style={{ transform: `scale(${Z})`, transformOrigin: '0 0' }} /></div>
      <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: r, overflow: 'hidden', boxShadow: `0 ${lerp(36, 2, ps)}px ${lerp(110, 8, ps)}px rgba(0,0,0,${lerp(0.7, 0.3, ps)}), 0 0 0 3px ${LIME}, 0 0 ${60 * glow}px ${LIME}${Math.round(120 * glow).toString(16).padStart(2, '0')}` }}>
        <View file={file} x={cx} y={cy} w={cw} h={ch} s={k} />
      </div>
      {ring > 0 && <div style={{ position: 'absolute', left: SLOT.x - 8, top: SLOT.y - 8, width: SLOT.w + 16, height: SLOT.h + 16, borderRadius: SLOT.r + 8, boxShadow: `0 0 0 3px ${LIME}, 0 0 36px ${LIME}88`, opacity: ring * (f > 62 ? 1 : 0) }} />}
      <Pill i={i} left={150} />
    </Stage>
  );
};

const FS = 400, BASE = 690, ZOOM_MAX = 28;
const titleFont: React.CSSProperties = { fontFamily: BRAND.font, fontWeight: 900, fontSize: FS, letterSpacing: -8 };

/** C: the page seen through the 'o' counter is the screenshot at 1.5x, window (x0,y0) css. */
export const Letterform: React.FC<{ i: number; file: string; x0: number; y0: number }> = ({ i, file, x0, y0 }) => {
  const f = useCurrentFrame();
  const cut = `lfz-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const ref = useRef<SVGTextElement>(null);
  const [o, setO] = useState({ x: 1110, y: BASE - 0.27 * FS });
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) { try { const r = el.getExtentOfChar(4); if (r.width > 0) setO({ x: r.x + r.width / 2, y: BASE - 0.27 * FS }); } catch { /* keep guess */ } }
  }, []);
  const t = interpolate(f, [25, 85], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.6, 0, 0.85, 0.5) });
  const scale = Math.pow(ZOOM_MAX, t);
  const plateO = interpolate(scale, [15, 24], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const visBlur = interpolate(t, [0, 0.45, 1], [0, 1.5, 16], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const bScale = f < 85 ? interpolate(t, [0, 1], [1, 1.1]) : interpolate(f, [85, 110], [1.1, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const S = 1.5;
  return (
    <Stage>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${bScale})`, transformOrigin: `${o.x}px ${o.y}px` }}>
        <View file={file} x={x0} y={y0} w={1920 / S} h={1080 / S} s={S} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 110, background: `linear-gradient(to bottom, rgba(5,7,11,0), ${BRAND.bg})` }} />
      </div>
      {plateO > 0 && (
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${scale})`, transformOrigin: `${o.x}px ${o.y}px`, opacity: plateO, filter: visBlur / scale > 0.02 ? `blur(${visBlur / scale}px)` : undefined }}>
          <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0 }}>
            <defs>
              <mask id={cut}>
                <rect width={1920} height={1080} fill="#fff" />
                <text x={960} y={BASE} textAnchor="middle" fill="#000" style={titleFont}>Explore</text>
              </mask>
            </defs>
            <rect width={1920} height={1080} fill={LIME} mask={`url(#${cut})`} />
            <text ref={ref} x={960} y={BASE} textAnchor="middle" fill="none" stroke="#05070b" strokeWidth={4} opacity={0.35} style={titleFont}>Explore</text>
          </svg>
        </div>
      )}
      <AbsoluteFill style={{ pointerEvents: 'none' }}><Pill i={i} from={f < 85 ? 4 : 90} /></AbsoluteFill>
    </Stage>
  );
};
