// CLOSE: ui-strip-away-outro (outro). Real UI layers of the "Send to Video Studio" screenshot evaporate from the outside in, every 4f,
// each flying off toward its own side; only the lime-outlined button survives, slides to screen centre and grows, fades, and the
// wordmark takes over on black.
// Kept: strip stagger 4f x 6 layers (sidebar, hero, 4 cards at +3f, rows, frames header, toolbar last), STRIP_DUR 14f ease-in quad with
// per-layer directional offsets (-140,0 / 0,-90 / +-70 / +-80,-60 ...), the button layer leaves last and is above everything (zIndex),
// press spring (damping 12 / stiffness 220), slide-to-centre 18f inOut cubic + x1.5 scale + halo growing, fade +52 for 12f,
// wordmark spring (damping 14 / stiffness 90) at +62 with 86% -> 100% scale, cursor fades 10f after the click.
// Changed: CLICK 22 (not 34) so the wordmark still gets >= 30f of stillness in 10 beats; button halo is lime (brand) not white;
//          the layers are rectangular slices of the real screenshot (no UI redrawn), the wordmark is the studio name + tagline + site.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';
import { BASE, Crop, LIME, STUDIO_NAME, Stage, stepOf } from './common';

const CLICK = 22, STRIP_DUR = 14, SC = 1.2, PX = 96; // screenshot is drawn at 1.2 with a 96px left offset
const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const outroSfx = (): StudioSfx[] => [
  { at: CLICK, src: 'click-camera', vol: 0.35 }, { at: CLICK + 4, src: 'sweep-fast', vol: 0.25 },
  { at: CLICK + 62, src: 'sparkle', vol: 0.25, dur: 50 },
];

// non-overlapping partition of the 1440x900 page: x, y, w, h (CSS px) + strip start offset after the click + flight (dx, dy)
type L = { x: number; y: number; w: number; h: number; at: number; dx: number; dy: number };
const CARD_X = [66, 428, 765, 1101, 1440];
const LAYERS: L[] = [
  { x: 0, y: 0, w: 66, h: 900, at: 4, dx: -140, dy: 0 }, // sidebar
  { x: 66, y: 52, w: 1374, h: 220, at: 8, dx: 0, dy: -90 }, // hero banner
  ...[0, 1, 2, 3].map((k) => ({ x: CARD_X[k], y: 545, w: CARD_X[k + 1] - CARD_X[k], h: 355, at: 12 + k * 3, dx: k % 2 ? 70 : -70, dy: 50 + k * 10 })), // frame cards
  { x: 66, y: 0, w: 1374, h: 52, at: 16, dx: 80, dy: -60 }, // header
  { x: 66, y: 272, w: 1374, h: 80, at: 16, dx: -80, dy: -60 }, // brief row
  { x: 66, y: 352, w: 1374, h: 58, at: 18, dx: -80, dy: -40 }, // file row
  { x: 66, y: 410, w: 1374, h: 39, at: 18, dx: 80, dy: -40 }, // undo row
  { x: 66, y: 512, w: 1374, h: 33, at: 20, dx: 0, dy: 40 }, // frames header
  { x: 66, y: 449, w: 1176, h: 63, at: 24, dx: 0, dy: -50 }, // toolbar (without the button)
];
const BTN = { x: 1242, y: 452, w: 177, h: 58 }; // the lime-outlined button + its glow margin (button itself: 165x47 at +6,+4)
const STRIP_BTN = CLICK + 24; // button starts migrating when the last layer starts leaving
const BTN_FADE = CLICK + 52, LOGO_IN = CLICK + 62;

export const UiStripAway: React.FC = () => {
  const f = useCurrentFrame();
  const { file } = stepOf(5);
  const press = spring({ frame: f - CLICK, fps: 30, config: { damping: 12, stiffness: 220 } });
  const pressScale = f < CLICK ? 1 : 1 - 0.12 * Math.sin(Math.min(1, press) * Math.PI);
  const c = interpolate(f, [STRIP_BTN, STRIP_BTN + 18], [0, 1], { easing: Easing.inOut(Easing.cubic), ...cl });
  const btnOp = interpolate(f, [BTN_FADE, BTN_FADE + 12], [1, 0], cl);
  // button region centre: page (1338, 480.5) -> screen
  const bx = PX + (BTN.x + BTN.w / 2) * SC, by = (BTN.y + BTN.h / 2) * SC;
  const logoP = spring({ frame: f - LOGO_IN, fps: 30, config: { damping: 14, stiffness: 90 } });
  const cx = interpolate(f, [3, CLICK - 2], [1150, bx + 6], { easing: Easing.inOut(Easing.quad), ...cl });
  const cy = interpolate(f, [3, CLICK - 2], [760, by + 8], { easing: Easing.inOut(Easing.quad), ...cl });
  const curO = interpolate(f, [CLICK + 6, CLICK + 16], [1, 0], cl);
  const ring = interpolate(f, [CLICK, CLICK + 14], [0, 1], { easing: Easing.out(Easing.cubic), ...cl });
  return (
    <Stage bg={BASE}>
      {LAYERS.map((l, k) => {
        const p = interpolate(f, [CLICK + l.at, CLICK + l.at + STRIP_DUR], [0, 1], { easing: Easing.in(Easing.quad), ...cl });
        if (p >= 1) return null;
        return (
          <div key={k} style={{ position: 'absolute', left: PX + l.x * SC, top: l.y * SC, opacity: 1 - p, transform: `translate(${l.dx * p}px, ${l.dy * p}px)` }}>
            <Crop file={file} x={l.x} y={l.y} w={l.w} h={l.h} scale={SC} />
          </div>
        );
      })}
      {/* survivor: the lime-outlined button, topmost the whole time */}
      <div style={{ position: 'absolute', left: bx - (BTN.w * SC) / 2 + (960 - bx) * c, top: by - (BTN.h * SC) / 2 + (540 - by) * c, width: BTN.w * SC, height: BTN.h * SC, zIndex: 30, opacity: btnOp, clipPath: `inset(${4 * SC - 8}px ${6 * SC - 8}px ${7 * SC - 8}px ${6 * SC - 8}px round 16px)`, transform: `scale(${(1 + 0.5 * c) * pressScale})` }}>
        <div style={{ position: 'absolute', left: 6 * SC, top: 4 * SC, width: 165 * SC, height: 47 * SC, borderRadius: 12, boxShadow: `0 0 ${30 + 50 * c}px ${LIME}${Math.round((0.2 + 0.45 * c) * 255).toString(16).padStart(2, '0')}` }} />
        <Crop file={file} x={BTN.x} y={BTN.y} w={BTN.w} h={BTN.h} scale={SC} />
      </div>
      {f >= CLICK && f < CLICK + 14 && <div style={{ position: 'absolute', left: bx - 150 * ring, top: by - 150 * ring, width: 300 * ring, height: 300 * ring, borderRadius: '50%', border: `4px solid ${LIME}`, opacity: 1 - ring, zIndex: 29, transform: `translate(${(960 - bx) * c}px, ${(540 - by) * c}px)` }} />}
      {f >= LOGO_IN && (
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: logoP, transform: `scale(${0.86 + 0.14 * Math.min(1, logoP)})` }}>
          <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 170, color: '#fff', letterSpacing: -4, lineHeight: 1 }}>{STUDIO_NAME}</div>
          <div style={{ marginTop: 26, fontFamily: BRAND.font, fontWeight: 900, fontSize: 40, color: 'rgba(255,255,255,0.72)' }}>Every creative tool, one place.</div>
          <div style={{ marginTop: 22, fontFamily: BRAND.font, fontWeight: 900, fontSize: 46, color: LIME }}>smartvid.app</div>
        </AbsoluteFill>
      )}
      <svg width={40} height={44} viewBox="0 0 20 22" style={{ position: 'absolute', left: cx, top: cy, opacity: curO, zIndex: 40 }}>
        <path d="M2 1 L2 17 L6.5 13.2 L9.4 20 L12.4 18.7 L9.5 12 L15 11.6 Z" fill="#fff" stroke="#05070b" strokeWidth="1.4" />
      </svg>
    </Stage>
  );
};
