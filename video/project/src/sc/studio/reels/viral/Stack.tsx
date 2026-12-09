// bottom-push-stack-wipe (fresh protagonist, transition/bottom-push-stack-wipe) + depth-layer-moves (reused, as a VERTICAL multiplane inside every chapter).
// Kept (tuned) from BottomPushStackWipe: every chapter is a full-screen layer with its own saturated ground; chapter j pushes in from the bottom with heavy ease-out
// cubic-bezier(.12,.9,.2,1) over 30f while the previous one is pushed out at the same speed (y = (1-in)*H - out*H), 40px seam shadow (black .30) on the new top edge that is gone when
// settled, content is pinned in the chapter's own coordinates (window, bars), all pushes in the same direction (up), pushed-out layers unmounted, chapter content stays still
// while the push is running (the drive starts after it).
// Kept (tuned) from MultiplaneReal: 3 layers, coefficients 0.35 / 0.7 / 1.4, bg = whole page (blur 2px, saturate .92, opacity .85, scaled up so no edge shows), mid = sharp reading
// crops, fg = floating slices with blur 3px.
// Changed: ground colours are lime + 7 saturated hues (demo: slack green/blue/pink); the "window card" is the real screenshot; the parallax drive is vertical (+-120 px, alternating sign per
// chapter), unlike the first reels' horizontal slide and dolly; mid/fg layers are real crops of the control being used.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { StepPill } from '../../StudioFilm';
import { Crop, Shot, STEPS, clamp, lf } from './common';

const H = 1080, PUSH = 30;
const heavy = Easing.bezier(0.12, 0.9, 0.2, 1);
const GROUND = [BRAND.lime, '#ff2e88', '#2f6bff', '#ff8a1f', '#14d9b5', '#8a4dff', '#ff4d2e', '#25c8ff'];

type C = { x: number; y: number; w: number; h: number; k: number };
type Ch = { mid: C[]; fg: C; fgX: number };
// crops are CSS px of the step screenshot (the lime highlight = the control being used)
const CH: Ch[] = [
  { mid: [{ x: 178, y: 104, w: 690, h: 204, k: 1.5 }], fg: { x: 470, y: 334, w: 192, h: 44, k: 1.9 }, fgX: 1200 },
  { mid: [{ x: 172, y: 100, w: 780, h: 56, k: 1.5 }, { x: 172, y: 440, w: 400, h: 120, k: 1.6 }], fg: { x: 172, y: 518, w: 120, h: 36, k: 1.9 }, fgX: 230 },
  { mid: [{ x: 940, y: 326, w: 395, h: 62, k: 1.7 }, { x: 567, y: 441, w: 768, h: 330, k: 1.0 }], fg: { x: 1244, y: 328, w: 94, h: 56, k: 1.9 }, fgX: 1210 },
  { mid: [{ x: 172, y: 326, w: 295, h: 60, k: 1.9 }, { x: 470, y: 334, w: 476, h: 46, k: 1.5 }], fg: { x: 957, y: 441, w: 373, h: 160, k: 1.0 }, fgX: 250 },
  { mid: [{ x: 172, y: 346, w: 385, h: 264, k: 1.6 }], fg: { x: 957, y: 354, w: 373, h: 230, k: 1.0 }, fgX: 1180 },
  { mid: [{ x: 172, y: 400, w: 390, h: 110, k: 1.7 }, { x: 957, y: 424, w: 373, h: 118, k: 1.0 }], fg: { x: 957, y: 151, w: 373, h: 240, k: 1.0 }, fgX: 1190 },
  { mid: [{ x: 178, y: 456, w: 382, h: 46, k: 1.8 }], fg: { x: 178, y: 509, w: 373, h: 240, k: 1.0 }, fgX: 250 },
  { mid: [{ x: 48, y: 240, w: 680, h: 60, k: 1.6 }, { x: 48, y: 374, w: 1342, h: 110, k: 1.0 }], fg: { x: 1256, y: 742, w: 140, h: 50, k: 1.9 }, fgX: 1180 },
];
const FILE = (j: number) => STEPS[j].file;

const Chapter: React.FC<{ j: number; fc: number }> = ({ j, fc }) => {
  const ch = CH[j], file = FILE(j), sign = j % 2 ? -1 : 1;
  const q = interpolate(fc, [PUSH - 6, 126], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const dr = sign * (-120 + 240 * q);
  const midY = ch.mid.length === 1 ? [450] : [330, 585];
  return (
    <AbsoluteFill style={{ background: GROUND[j] }}>
      <div style={{ position: 'absolute', top: 70, right: 120, width: 420, height: 26, borderRadius: 13, background: 'rgba(255,255,255,0.28)' }} />
      <div style={{ position: 'absolute', bottom: 40, left: 160, width: 300, height: 26, borderRadius: 13, background: 'rgba(255,255,255,0.22)' }} />
      <div style={{ position: 'absolute', top: 24, right: 640, width: 70, height: 70, borderRadius: '50%', background: 'rgba(255,255,255,0.18)' }} />
      <div style={{ position: 'absolute', left: 240, top: 150, width: 1440, height: 900, borderRadius: 28, overflow: 'hidden', background: '#05070b', boxShadow: '0 30px 80px rgba(0,0,0,0.35)', border: '2px solid rgba(255,255,255,0.18)' }}>
        <div style={{ position: 'absolute', left: -144, top: -90, transform: `translateY(${-dr * 0.35}px)`, filter: 'blur(2px) saturate(0.92)', opacity: 0.85 }}>
          <Shot file={file} k={1.2} />
        </div>
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(5,7,11,0.35)' }} />
        {ch.mid.map((c, i) => (
          <div key={i} style={{ position: 'absolute', left: 720 - (c.w * c.k) / 2, top: midY[i] - (c.h * c.k) / 2, transform: `translateY(${-dr * 0.7}px)`, borderRadius: 18, overflow: 'hidden', boxShadow: '0 18px 50px rgba(0,0,0,0.55)', border: `2px solid ${BRAND.lime}` }}>
            <Crop file={file} {...c} />
          </div>
        ))}
        <div style={{ position: 'absolute', left: ch.fgX - (ch.fg.w * ch.fg.k) / 2, top: (sign > 0 ? 770 : 130) - (ch.fg.h * ch.fg.k) / 2, transform: `translateY(${-dr * 1.4}px)`, filter: 'blur(3px)', borderRadius: 14, overflow: 'hidden', boxShadow: '0 14px 40px rgba(0,0,0,0.5)' }}>
          <Crop file={file} {...ch.fg} />
        </div>
      </div>
      <StepPill n={j + 1} label={STEPS[j].label} style={{ position: 'absolute', left: 240, top: 40, background: 'rgba(5,7,11,0.92)' }} />
    </AbsoluteFill>
  );
};

/** `prev` = scene that sits under chapter 0 (frozen opening). Chapters 1..8 push in every 9 beats starting at item frame 0. */
export const Stack: React.FC<{ prev: React.ReactNode; fromBeat: number }> = ({ prev, fromBeat }) => {
  const f = useCurrentFrame();
  const starts = CH.map((_, j) => lf(fromBeat, 9 * j));
  const prog = starts.map((s) => interpolate(f, [s, s + PUSH], [0, 1], { ...clamp, easing: heavy }));
  const layers: React.ReactNode[] = [];
  for (let j = -1; j < CH.length; j++) {
    const inn = j < 0 ? 1 : prog[j];
    const out = j + 1 < CH.length ? prog[j + 1] : 0;
    const y = (1 - inn) * H - out * H;
    if (y <= -H || y >= H) continue;
    layers.push(
      <AbsoluteFill key={j} style={{ transform: `translateY(${y}px)` }}>
        {j < 0 ? prev : <Chapter j={j} fc={Math.max(0, f - starts[j])} />}
        {j >= 0 && <div style={{ position: 'absolute', top: -40, left: 0, right: 0, height: 40, background: 'linear-gradient(to top, rgba(0,0,0,0.30), rgba(0,0,0,0))', opacity: inn < 1 ? 1 : 0 }} />}
      </AbsoluteFill>,
    );
  }
  return <AbsoluteFill style={{ overflow: 'hidden', background: '#000' }}>{layers}</AbsoluteFill>;
};
