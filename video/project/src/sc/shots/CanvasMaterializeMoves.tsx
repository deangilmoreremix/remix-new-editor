// Port of demos/interaction/canvas-materialize-moves/PanelToCanvasMaterialize.tsx (variant A, panel-to-canvas row -> card).
// Why A: the real Workbench is a left media panel + preview + inspector + a three-track timeline; "content leaves the panel and
// becomes entities on an open canvas" is exactly A (row -> card morph). B (typed prompt -> node tree) has no real UI to carry it.
// Kept from the demo (tuned): tick frames 12/22/32 with spring(damping 10, stiffness 260) pop, button press 46f (3f down / 9f total),
// fly starts 54/60/66 (6f stagger), flight spring(damping 16, stiffness 60, 34f) on a quadratic bezier with the mid-point lifted 170px,
// row -> card shape morph (size + radius 10 -> 18) with the row/card cross-fade windows (row out by u 0.45, card in after it),
// source slots collapse to dashed outlines, cursor travels 8f -> 42f with inOut(quad), shadows grow with u. Opacities clamped (spring overshoot).
// Changed: grey placeholder rows/cards -> real Workbench slices (Media panel, preview white frame, Inspector, transport bar, three-track
// timeline); wave 1 = preview/inspector/transport fly out of the panel onto the canvas (landing tilt reduced from +-2 to <= 1.2 deg so the
// editor still reads as an editor); wave 2 (same recipe, 26f flights, ticks + a second press) lands the Caption strip, the Shots clips and
// the Background clip onto the empty lanes (tilt 0, they must align to the lanes). Paper/amber skin -> #05070b + lime #d9ff00. No text added.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { Slice } from '../Slice';
import { Rect } from '../masks';
import { BRAND } from '../beat';

export const CANVAS_BEATS = 10;
export const CANVAS_SFX_HINTS = [
  { at: 12, kind: 'click', note: 'first tick pops (22, 32 follow)' },
  { at: 46, kind: 'click', note: 'Upload button pressed' },
  { at: 54, kind: 'whoosh', note: 'preview / inspector / transport fly out of the panel' },
  { at: 86, kind: 'impact', note: 'preview frame lands on the canvas' },
  { at: 82, kind: 'click', note: 'second press' },
  { at: 90, kind: 'whoosh', note: 'timeline clips fly onto the lanes' },
  { at: 120, kind: 'sparkle', note: 'last clip lands, timeline complete' },
];

const PAGE = 'workbench';
const LIME = BRAND.lime;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const c01 = (x: number) => Math.min(1, Math.max(0, x));

// ---- real Workbench slices (page CSS px, read by eye off workbench-full.png) ----
const PANEL: Rect = { x: 68, y: 460, w: 226, h: 440 }; // tabs + upload box + empty panel body
const PREVIEW: Rect = { x: 316, y: 914, w: 1280, h: 719 }; // the real white frame
const INSPECTOR: Rect = { x: 1622, y: 464, w: 296, h: 238 };
const TRANSPORT: Rect = { x: 310, y: 2088, w: 1300, h: 46 };
const TL: Rect = { x: 68, y: 2178, w: 1264, h: 194 }; // ruler + three track headers + lanes
const CLIP_CAP: Rect = { x: 347, y: 2206, w: 122, h: 49 };
const CLIP_SHOTS: Rect = { x: 207, y: 2262, w: 824, h: 49 };
const CLIP_BG: Rect = { x: 207, y: 2318, w: 824, h: 49 };
// lane patches that blank the clips out of the timeline slice (lane colour + the 1 s grid, lines at page x = 207 + 60k)
const PATCHES: Rect[] = [
  { x: 345, y: 2204, w: 127, h: 53 },
  { x: 209, y: 2260, w: 824, h: 53 },
  { x: 209, y: 2316, w: 824, h: 53 },
];

// ---- canvas layout (1920x1080) ----
const KP = 1.3; // panel + timeline scale
const PANEL_POS = { x: 40, y: 100 };
const TL_POS = { x: 138, y: 750 };
const KV = 0.8; // preview scale
const PREVIEW_POS = { x: 400, y: 100 };
const INSP_POS = { x: 1450, y: 100 };
const TRANSP_POS = { x: 400, y: 697 };
const KT = 1026 / 1300;
const tlx = (px: number) => TL_POS.x + (px - TL.x) * KP;
const tly = (py: number) => TL_POS.y + (py - TL.y) * KP;

type Card = {
  rect: Rect; page: Rect; k: number; x: number; y: number; rot: number;
  chip: number; tick: number; fly: number; dur: number; radius: number;
};
// slots in the panel body (frame coords)
const SLOT_X = PANEL_POS.x + 14, SLOT_W = 266, SLOT_H = 40, SLOT_Y0 = PANEL_POS.y + 252, SLOT_STEP = 52;
const CARDS: Card[] = [
  { rect: PREVIEW, page: PREVIEW, k: KV, x: PREVIEW_POS.x, y: PREVIEW_POS.y, rot: -0.8, chip: 0, tick: 12, fly: 54, dur: 34, radius: 10 },
  { rect: INSPECTOR, page: INSPECTOR, k: KP, x: INSP_POS.x, y: INSP_POS.y, rot: 1.2, chip: 1, tick: 22, fly: 60, dur: 34, radius: 14 },
  { rect: TRANSPORT, page: TRANSPORT, k: KT, x: TRANSP_POS.x, y: TRANSP_POS.y, rot: -0.8, chip: 2, tick: 32, fly: 66, dur: 34, radius: 10 },
  { rect: CLIP_CAP, page: CLIP_CAP, k: KP, x: tlx(CLIP_CAP.x), y: tly(CLIP_CAP.y), rot: 0, chip: 3, tick: 62, fly: 90, dur: 26, radius: 6 },
  { rect: CLIP_SHOTS, page: CLIP_SHOTS, k: KP, x: tlx(CLIP_SHOTS.x), y: tly(CLIP_SHOTS.y), rot: 0, chip: 4, tick: 67, fly: 95, dur: 26, radius: 6 },
  { rect: CLIP_BG, page: CLIP_BG, k: KP, x: tlx(CLIP_BG.x), y: tly(CLIP_BG.y), rot: 0, chip: 5, tick: 72, fly: 100, dur: 26, radius: 6 },
];
const slot = (i: number) => ({ x: SLOT_X, y: SLOT_Y0 + i * SLOT_STEP, w: SLOT_W, h: SLOT_H });

const BUTTON1 = 46, BUTTON2 = 82;
// real Upload box inside the panel slice (page 79..281 x 524..624) in frame coords
const BTN = { x: PANEL_POS.x + (79 - PANEL.x) * KP, y: PANEL_POS.y + (524 - PANEL.y) * KP, w: 202 * KP, h: 100 * KP };

const Check: React.FC<{ frame: number; at: number; fps: number }> = ({ frame, at, fps }) => {
  const on = frame >= at;
  const pop = spring({ frame: frame - at, fps, config: { damping: 10, stiffness: 260 } });
  return (
    <div style={{
      width: 24, height: 24, borderRadius: 7, boxSizing: 'border-box',
      border: `3px solid ${on ? LIME : 'rgba(255,255,255,0.28)'}`, background: on ? LIME : 'transparent',
      transform: on ? `scale(${0.8 + 0.2 * pop})` : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
      boxShadow: on ? `0 0 ${14 * Math.min(1, pop)}px rgba(217,255,0,0.55)` : 'none',
    }}>
      {on && (
        <svg width="14" height="14" viewBox="0 0 18 18">
          <path d="M3 9.5 L7.2 13.5 L15 4.5" stroke="#05070b" strokeWidth="3.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </div>
  );
};

const Chip: React.FC<{ card: Card; frame: number; fps: number }> = ({ card, frame, fps }) => {
  const s = slot(card.chip);
  const flown = frame >= card.fly;
  return (
    <div style={{
      position: 'absolute', left: s.x, top: s.y, width: s.w, height: s.h, borderRadius: 10, boxSizing: 'border-box',
      border: flown ? '2px dashed rgba(255,255,255,0.16)' : '2px solid rgba(217,255,0,0.35)',
      background: flown ? 'transparent' : '#0d0f12', display: 'flex', alignItems: 'center', gap: 14, padding: '0 14px',
    }}>
      {!flown && (
        <>
          <Check frame={frame} at={card.tick} fps={fps} />
          <div style={{ height: 10, width: 70 + (card.chip % 3) * 26, borderRadius: 5, background: 'rgba(255,255,255,0.2)' }} />
        </>
      )}
    </div>
  );
};

const Flying: React.FC<{ card: Card; idx: number; frame: number; fps: number }> = ({ card, idx, frame, fps }) => {
  if (frame < card.fly) return null;
  const u = spring({ frame: frame - card.fly, fps, config: { damping: 16, stiffness: 60 }, durationInFrames: card.dur });
  const s = slot(card.chip);
  const cw = card.rect.w * card.k, ch = card.rect.h * card.k;
  const mx = (s.x + card.x) / 2, my = Math.min(s.y, card.y) - 170;
  const x = (1 - u) * (1 - u) * s.x + 2 * (1 - u) * u * mx + u * u * card.x;
  const y = (1 - u) * (1 - u) * s.y + 2 * (1 - u) * u * my + u * u * card.y;
  const w = s.w + (cw - s.w) * u, h = s.h + (ch - s.h) * u;
  const radius = 10 + (card.radius - 10) * u;
  const rowOp = c01(1 - u * 2.2), cardOp = c01((u - 0.45) / 0.55);
  const landed = c01((frame - (card.fly + card.dur)) / 10);
  const glow = u < 1 ? 0.5 : 0.5 - 0.3 * landed; // lime neon outline, strongest in the air, settles on landing
  const flash = frame >= card.fly + card.dur - 6 ? Math.max(0, 1 - (frame - (card.fly + card.dur - 6)) / 14) : 0;
  const shadow = interpolate(u, [0, 1], [0.25, 0.5], clamp);
  return (
    <div style={{
      position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: radius, overflow: 'hidden', boxSizing: 'border-box',
      transform: `rotate(${card.rot * u}deg)`, background: '#0d0f12', zIndex: 10 + idx,
      boxShadow: `0 0 0 2px rgba(217,255,0,${glow + flash * 0.5}), 0 0 ${24 + 40 * flash}px rgba(217,255,0,${0.12 + 0.3 * flash}), 0 ${10 + 14 * u}px ${24 + 20 * u}px rgba(0,0,0,${shadow})`,
    }}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', gap: 14, padding: '0 14px', opacity: rowOp }}>
        <div style={{ width: 24, height: 24, borderRadius: 7, background: LIME }} />
        <div style={{ height: 10, width: 70 + (card.chip % 3) * 26, borderRadius: 5, background: 'rgba(255,255,255,0.2)' }} />
      </div>
      <div style={{ position: 'absolute', left: 0, top: 0, width: card.rect.w, height: card.rect.h, transformOrigin: '0 0', transform: `scale(${w / card.rect.w})`, opacity: cardOp }}>
        <Slice page={PAGE} rect={card.page} />
      </div>
    </div>
  );
};

const Cursor: React.FC<{ frame: number }> = ({ frame }) => {
  const bx = BTN.x + BTN.w * 0.62, by = BTN.y + BTN.h * 0.55;
  const mv = (a: number, b: number) => interpolate(frame, [8, BUTTON1 - 4], [a, b], { easing: Easing.inOut(Easing.quad), ...clamp });
  const nudge = interpolate(frame, [BUTTON1 + 12, BUTTON2 - 6, BUTTON2], [0, 26, 0], clamp);
  const press = (b: number) => interpolate(frame, [b, b + 3, b + 8], [1, 0.78, 1], clamp);
  const sc = press(BUTTON1) * press(BUTTON2);
  const op = interpolate(frame, [4, 12], [0, 1], clamp);
  return (
    <svg width={40} height={44} viewBox="0 0 20 22" style={{ position: 'absolute', left: mv(900, bx), top: mv(560, by) + nudge * 0.0, transform: `scale(${sc})`, zIndex: 40, opacity: op, filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.6))' }}>
      <path d="M2 1 L2 17 L6.5 13.2 L9.4 20 L12.4 18.7 L9.5 12 L15 11.6 Z" fill="#fff" stroke={LIME} strokeWidth="1.4" />
    </svg>
  );
};

export const CanvasMaterializeMoves: React.FC<{ D: number }> = ({ D: _D }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const inP = (a: number, b: number) => interpolate(frame, [a, b], [0, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  const frameOp = inP(0, 12);
  const panelIn = inP(0, 14), tlIn = inP(2, 16);
  const press = (b: number) => interpolate(frame, [b, b + 3, b + 9], [0, 1, 0], clamp);
  const btn = Math.max(press(BUTTON1), press(BUTTON2));

  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.075) 3px, transparent 3px)', backgroundSize: '52px 52px', backgroundPosition: '26px 26px' }} />
      <div style={{ position: 'absolute', inset: 22, borderRadius: 34, boxShadow: `0 0 0 3px rgba(217,255,0,${0.55 * frameOp}), 0 0 70px rgba(217,255,0,${0.12 * frameOp}), inset 0 0 90px rgba(217,255,0,${0.04 * frameOp})` }} />

      {/* source panel (real Media panel: tabs + Upload box) */}
      <div style={{ position: 'absolute', left: PANEL_POS.x - (1 - panelIn) * 90, top: PANEL_POS.y, width: PANEL.w * KP, height: PANEL.h * KP, opacity: panelIn, borderRadius: 14, overflow: 'hidden', boxShadow: '0 0 0 2px rgba(217,255,0,0.3), 0 16px 40px rgba(0,0,0,0.5)' }}>
        <div style={{ transformOrigin: '0 0', transform: `scale(${KP})`, width: PANEL.w, height: PANEL.h }}>
          <Slice page={PAGE} rect={PANEL} />
        </div>
      </div>
      <div style={{ position: 'absolute', left: BTN.x - (1 - panelIn) * 90, top: BTN.y, width: BTN.w, height: BTN.h, borderRadius: 12, background: LIME, opacity: btn * 0.28, transform: `scale(${1 - btn * 0.04})`, boxShadow: `0 0 0 2px rgba(217,255,0,${btn})` }} />
      {panelIn >= 1 && CARDS.map((c) => <Chip key={c.chip} card={c} frame={frame} fps={fps} />)}

      {/* empty timeline (real ruler + track headers + lanes; clips blanked, they arrive in wave 2) */}
      <div style={{ position: 'absolute', left: TL_POS.x, top: TL_POS.y + (1 - tlIn) * 80, width: TL.w * KP, height: TL.h * KP, opacity: tlIn, borderRadius: 12, overflow: 'hidden', boxShadow: '0 0 0 2px rgba(217,255,0,0.3), 0 16px 40px rgba(0,0,0,0.5)' }}>
        <div style={{ position: 'relative', transformOrigin: '0 0', transform: `scale(${KP})`, width: TL.w, height: TL.h }}>
          <Slice page={PAGE} rect={TL} />
          {PATCHES.map((p, i) => (
            <div key={i} style={{
              position: 'absolute', left: p.x - TL.x, top: p.y - TL.y, width: p.w, height: p.h, backgroundColor: '#19191c',
              backgroundImage: 'repeating-linear-gradient(90deg, transparent 0px, transparent 59px, #212124 59px, #212124 60px)',
              backgroundPositionX: (80 - (p.x - TL.x)) % 60,
            }} />
          ))}
        </div>
      </div>

      {CARDS.map((c, i) => <Flying key={i} card={c} idx={i} frame={frame} fps={fps} />)}
      <Cursor frame={frame} />
    </AbsoluteFill>
  );
};
