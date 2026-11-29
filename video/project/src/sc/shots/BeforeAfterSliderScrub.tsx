// Port of demos/data/before-after-slider-scrub/BeforeAfterSliderScrub.tsx (card before-after-slider-scrub).
// Kept from the demo: slider rests at 8%, fast whip 8 -> 76% (out cubic, 12f) = impact point, bounce 76 -> 70% (inOut cubic, 12f -> 10f here),
// hold, slow scrub 70 -> 40% (inOut quad, ~4-5x slower than the whip), stop at 40% (after stays visible), handle scaleX stretch from
// the frame-to-frame velocity (peak 1.18), the reveal edge IS the slider x (clip-path inset follows the bar), true stillness at the end.
// Changed: FakeDashboard -> the Edit Studio's own before/after tiles (left half = BEFORE layer, right half = AFTER layer of the same frame),
// white bar/handle -> lime bar with glow, rounded lime-outlined frame on #05070b. Two scrubs in sequence (whole-beat cut at beat 5),
// the second one is a little shorter because the shot only has 10 beats.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { BRAND, beatF } from '../beat';

export const SLIDER_BEATS = 10; // ~148f
export const SLIDER_SFX_HINTS = [
  { at: 3, kind: 'whoosh', note: 'whip, colorize tile (impact at f15)' },
  { at: 15, kind: 'impact', note: 'whip lands / overshoot' },
  { at: 18, kind: 'click', note: 'bounce tick' },
  { at: 71, kind: 'whoosh', note: 'cut to the second tile' },
  { at: 78, kind: 'whoosh', note: 'whip, skin tile' },
  { at: 90, kind: 'impact', note: 'whip lands / overshoot' },
  { at: 93, kind: 'click', note: 'bounce tick' },
];

const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

type Tile = {
  file: string;
  // crop rectangles in source px of the 4x slice: before layer and after layer share w/h (same frame)
  bx: number; ax: number; y: number; w: number; h: number;
  scale: number; // source px -> stage px
  // timeline relative to tile start
  t0: number; fling: number; bounce: number; hold: number; scrub: number;
};

const TILES: Tile[] = [
  // colorize: photo-only crop (the baked-in captions below the photos are cut away)
  { file: 'edit-tile-colorize.png', bx: 62, ax: 874, y: 86, w: 796, h: 599, scale: 1.5, t0: 3, fling: 15, bounce: 25, hold: 33, scrub: 69 },
  // enhance-skin: face band, corner BEFORE/AFTER labels cut away
  { file: 'edit-tile-enhance-skin.png', bx: 0, ax: 876, y: 90, w: 856, h: 640, scale: 1.4, t0: 2, fling: 14, bounce: 24, hold: 30, scrub: 60 },
];
const CUT = beatF(5); // second tile starts here
const XFADE = 6; // tile 1 dips out before tile 2 comes in (no double exposure)

const posAt = (f: number, k: Tile): number => {
  if (f < k.fling) return interpolate(f, [k.t0, k.fling], [8, 76], { easing: Easing.out(Easing.cubic), ...CL });
  if (f < k.bounce) return interpolate(f, [k.fling, k.bounce], [76, 70], { easing: Easing.inOut(Easing.cubic), ...CL });
  if (f < k.hold) return 70;
  return interpolate(f, [k.hold, k.scrub], [70, 40], { easing: Easing.inOut(Easing.quad), ...CL });
};

const TileView: React.FC<{ k: Tile; f: number; opacity: number; scaleIn: number }> = ({ k, f, opacity, scaleIn }) => {
  const FW = Math.round(k.w * k.scale);
  const FH = Math.round(k.h * k.scale);
  const p = posAt(f, k);
  const x = (p / 100) * FW;
  const v = Math.abs(posAt(f, k) - posAt(f - 1, k));
  const squish = 1 + Math.min(v / 8, 1) * 0.18;
  const src = staticFile(`textures/live/${k.file}`);
  const layer = (sx: number): React.CSSProperties => ({
    position: 'absolute', left: -sx * k.scale, top: -k.y * k.scale, width: 1732 * k.scale, maxWidth: 'none',
  });
  return (
    <div style={{ position: 'absolute', left: (1920 - FW) / 2, top: (1080 - FH) / 2, width: FW, height: FH, opacity, transform: `scale(${scaleIn})` }}>
      <div
        style={{
          position: 'absolute', inset: 0, borderRadius: 30, overflow: 'hidden', background: BRAND.bg,
          boxShadow: `0 0 0 2px ${BRAND.lime}, 0 0 46px rgba(217,255,0,0.22), 0 30px 90px rgba(0,0,0,0.6)`,
        }}
      >
        {/* BEFORE layer */}
        <Img src={src} style={layer(k.bx)} />
        {/* AFTER layer: revealed left of the bar, edge = slider x */}
        <div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 ${FW - x}px 0 0)` }}>
          <Img src={src} style={layer(k.ax)} />
        </div>
        {/* slider line with soft glow */}
        <div
          style={{
            position: 'absolute', left: x - 2, top: 0, width: 4, height: FH, background: BRAND.lime,
            boxShadow: '0 0 12px 2px rgba(217,255,0,0.85), 0 0 40px 8px rgba(217,255,0,0.35)',
          }}
        />
      </div>
      {/* handle (outside the clipped frame so it never gets cut) */}
      <div
        style={{
          position: 'absolute', left: x - 44, top: FH / 2 - 44, width: 88, height: 88, borderRadius: 44, boxSizing: 'border-box',
          background: BRAND.bg, border: `3px solid ${BRAND.lime}`, transform: `scaleX(${squish})`,
          boxShadow: '0 0 26px rgba(217,255,0,0.55), 0 6px 24px rgba(0,0,0,0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
        }}
      >
        <div style={{ width: 0, height: 0, borderTop: '10px solid transparent', borderBottom: '10px solid transparent', borderRight: `14px solid ${BRAND.lime}` }} />
        <div style={{ width: 0, height: 0, borderTop: '10px solid transparent', borderBottom: '10px solid transparent', borderLeft: `14px solid ${BRAND.lime}` }} />
      </div>
    </div>
  );
};

export const BeforeAfterSliderScrub: React.FC<{ D: number }> = () => {
  const frame = useCurrentFrame();
  const out = interpolate(frame, [CUT - XFADE, CUT - 1], [1, 0], { easing: Easing.in(Easing.quad), ...CL });
  const inn = interpolate(frame, [CUT, CUT + 6], [0, 1], { easing: Easing.bezier(0.16, 1, 0.3, 1), ...CL });
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      {frame < CUT - 1 && <TileView k={TILES[0]} f={frame} opacity={out} scaleIn={interpolate(out, [0, 1], [0.96, 1])} />}
      {frame >= CUT && <TileView k={TILES[1]} f={frame - CUT} opacity={inn} scaleIn={interpolate(inn, [0, 1], [1.05, 1])} />}
    </AbsoluteFill>
  );
};
