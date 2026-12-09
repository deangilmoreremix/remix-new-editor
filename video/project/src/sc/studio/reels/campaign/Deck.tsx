// deck-deal-flyin (ui-entrance) ported from demos/ui-entrance/deck-deal-flyin/DeckDealFlyin.tsx. Variant for this reel: the cards are NOT a 6x4 tile grid of a whole
// screenshot; they are the real UI elements of the screen (concept cards / platform chips / result cards, cut at their own boundaries) dealt from a physical pile into their
// own slots, onto the screenshot whose content area is emptied (a near-black cover) until each card lands.
// Kept (tuned, frames of the demo): orbit close-up 0-34 on the pile (rotX 46/rotY -30/rotZ 9 -> 42/26/-7, persp 1100), brushed-metal table (4 layers, 9000 px plane, fades 34-56),
// anticipation 28-36 (pile down 48 px + top card back 30 px, easeOut), cue_k = 36 + 4k - 0.0792 k(k-1), flight 8 f bezier(.3,0,.2,1) with z arc +90 and scale peak 1.06, settle 4 f
// bezier(.3,0,.25,1.15), press .996 -> 1 over 2 f, landed = identity transform, shadow collapses 2-4 f after the card, 5% lagging blur(6px) ghost, deterministic pile jitter ((k*7)%9-4)*2,
// camera pull-back 34-62 / 62-98 then rest (> 0.5 s). Changed: STACK_STEP = 78/N (demo 3 px x 26 cards) so the pile keeps the same ~78 px physical height with only 5-8 cards,
// pieces have their own sizes (pile centred on PC), corner radius 16 -> 0 on landing (seams close), the chase-scroll is replaced by the pull-back + tilt-out (single screen).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, K, Layer, OX, Pill, R4, clamp } from './common';

const SETTLE_EASE = Easing.bezier(0.3, 0, 0.25, 1.15);
const DIVE_EASE = Easing.bezier(0.3, 0, 0.2, 1);
const DEAL_START = 36, HOVER_H = 40;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
type Key = { frame: number; cx: number; cy: number; zoom: number; rotX: number; rotY: number; rotZ: number; persp: number };

export const Deck: React.FC<{ n: number; file: string; pieces: R4[]; pile: { x: number; y: number }; cover?: string; zoom?: number; mirror?: boolean }> = ({ n, file, pieces, pile, cover = '#040404', zoom = 1.5, mirror = false }) => {
  const frame = useCurrentFrame();
  const N = pieces.length, STACK_STEP = Math.round(78 / N);
  const m = mirror ? -1 : 1;
  const KEYS: Key[] = [
    { frame: 0, cx: pile.x - 30 * m, cy: pile.y + 60, zoom, rotX: 46, rotY: -30 * m, rotZ: 9 * m, persp: 1100 },
    { frame: 34, cx: pile.x + 30 * m, cy: pile.y + 40, zoom: zoom - 0.05, rotX: 42, rotY: 26 * m, rotZ: -7 * m, persp: 1100 },
    { frame: 62, cx: 960, cy: 540, zoom: 0.95, rotX: 26, rotY: 0, rotZ: 2 * m, persp: 1300 },
    { frame: 98, cx: 960, cy: 540, zoom: 1, rotX: 0, rotY: 0, rotZ: 0, persp: 1300 },
  ];
  let a = KEYS[0], b = KEYS[KEYS.length - 1];
  for (let i = 0; i < KEYS.length - 1; i++) if (frame >= KEYS[i].frame && frame <= KEYS[i + 1].frame) { a = KEYS[i]; b = KEYS[i + 1]; break; }
  const ct = a.frame === b.frame ? 1 : interpolate(frame, [a.frame, b.frame], [0, 1], { ...clamp, easing: Easing.bezier(0.33, 0, 0.15, 1) });
  const cam = { cx: lerp(a.cx, b.cx, ct), cy: lerp(a.cy, b.cy, ct), zoom: lerp(a.zoom, b.zoom, ct), rotX: lerp(a.rotX, b.rotX, ct), rotY: lerp(a.rotY, b.rotY, ct), rotZ: lerp(a.rotZ, b.rotZ, ct), persp: lerp(a.persp, b.persp, ct) };
  const antT = interpolate(frame, [28, 36], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });

  const cards = pieces.map((r, k) => {
    const w = (r[2] - r[0]) * K, h = (r[3] - r[1]) * K;
    return {
      k, r, w, h, x: OX + r[0] * K, y: r[1] * K,
      cue: DEAL_START + 4 * k - 0.0792 * k * (k - 1),
      px: pile.x - w / 2 + (((k * 7) % 9) - 4) * 2, py: pile.y - h / 2 + (((k * 5) % 7) - 3) * 2,
      protZ: ((k * 11) % 7) - 3, pz: (N - k) * STACK_STEP,
    };
  });
  const metalO = interpolate(frame, [34, 56], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, perspective: `${cam.persp * cam.zoom}px`, perspectiveOrigin: '960px 540px' }}>
        <div style={{ position: 'absolute', width: 1920, height: 1080, zoom: cam.zoom, transform: `translate(${960 / cam.zoom - cam.cx}px, ${540 / cam.zoom - cam.cy}px) rotateY(${cam.rotY}deg) rotateX(${cam.rotX}deg) rotateZ(${cam.rotZ}deg)`, transformOrigin: `${cam.cx}px ${cam.cy}px`, transformStyle: 'preserve-3d' }}>
          {metalO > 0 ? (
            <div style={{ position: 'absolute', left: -3000, top: -3000, width: 9000, height: 9000, opacity: metalO, pointerEvents: 'none', background: [
              `radial-gradient(1300px 900px at ${3000 + pile.x}px ${3000 + pile.y}px, rgba(217,255,0,0.14), rgba(255,190,120,0.05) 40%, transparent 68%)`,
              'repeating-linear-gradient(100deg, rgba(255,255,255,0.028) 0px, rgba(255,255,255,0.028) 1px, transparent 2px, transparent 7px)',
              'repeating-linear-gradient(100deg, rgba(0,0,0,0.16) 0px, rgba(0,0,0,0.16) 2px, transparent 4px, transparent 13px)',
              'linear-gradient(115deg, #2a2d33 0%, #383c44 28%, #22242a 55%, #33363e 78%, #1d1f24 100%)'].join(', ') }} />
          ) : null}
          {/* the screen itself, content area emptied */}
          <div style={{ position: 'absolute', left: OX, top: 0, width: 1440 * K, height: 900 * K, opacity: 1 - metalO * 0 }}>
            <Layer file={file} />
            {cards.map((c) => <div key={c.k} style={{ position: 'absolute', left: c.r[0] * K, top: c.r[1] * K, width: c.w, height: c.h, background: cover }} />)}
          </div>
          {cards.map((c) => {
            const { cue } = c;
            const diveT = interpolate(frame, [cue, cue + 8], [0, 1], { ...clamp, easing: DIVE_EASE });
            const settleT = interpolate(frame, [cue + 8, cue + 12], [0, 1], { ...clamp, easing: SETTLE_EASE });
            const dx = (c.px - c.x) * (1 - diveT), dy = (c.py - c.y) * (1 - diveT);
            const rotF = c.protZ * (1 - diveT);
            const arc = Math.sin(diveT * Math.PI) * 90;
            const zDive = interpolate(diveT, [0, 1], [c.pz, HOVER_H]) + arc;
            const z = frame < cue ? c.pz : zDive * (1 - settleT);
            const dealScale = 1 + Math.sin(diveT * Math.PI) * 0.06;
            const press = interpolate(frame, [cue + 10, cue + 11, cue + 12], [1, 0.996, 1], clamp);
            const scale = dealScale * press;
            const landed = frame >= cue + 12;
            const inPile = frame < cue;
            const antDy = inPile ? 48 * antT : 0;
            const antPull = c.k === 0 && inPile ? 30 * antT : 0;
            const transform = landed ? 'translate3d(0px,0px,0px)' : inPile ? `translate3d(${c.px - c.x - antPull}px, ${c.py - c.y + antDy}px, ${c.pz}px) rotateZ(${c.protZ}deg)` : `translate3d(${dx}px, ${dy}px, ${z}px) rotateZ(${rotF}deg) scale(${scale})`;
            const lagT = interpolate(frame, [cue + 11, cue + 15], [0, 1], clamp);
            const shadow = landed && lagT >= 1 ? 'none' : inPile ? '0 1px 3px rgba(0,0,0,.5)' : `0 ${36 - 34 * lagT}px ${70 - 66 * lagT}px rgba(0,0,0,${0.55 - 0.5 * lagT})`;
            const radius = landed ? 0 : lerp(16, 0, settleT);
            const showGhost = diveT > 0.02 && diveT < 0.98;
            return (
              <div key={c.k} style={{ transformStyle: 'preserve-3d' }}>
                {showGhost ? (
                  <div style={{ position: 'absolute', left: c.x, top: c.y, width: c.w, height: c.h, transform: `translate3d(${dx + (c.px - c.x) * 0.05 * (1 - diveT)}px, ${dy + (c.py - c.y) * 0.05 * (1 - diveT)}px, ${z}px) rotateZ(${rotF}deg) scale(${scale})`, opacity: 0.25 * (1 - diveT), filter: 'blur(6px)', borderRadius: 16, overflow: 'hidden', pointerEvents: 'none' }}><Crop file={file} r={c.r} /></div>
                ) : null}
                <div style={{ position: 'absolute', left: c.x, top: c.y, width: c.w, height: c.h, transform, transformOrigin: 'center center', boxShadow: shadow, borderRadius: radius, overflow: 'hidden' }}><Crop file={file} r={c.r} /></div>
              </div>
            );
          })}
        </div>
      </div>
      <Pill n={n} op={interpolate(frame, [66, 80], [0, 1], clamp)} y={interpolate(frame, [66, 80], [-14, 0], clamp)} />
      <AbsoluteFill style={{ background: '#000', opacity: interpolate(frame, [0, 6], [1, 0], clamp), pointerEvents: 'none' }} />
    </AbsoluteFill>
  );
};

export const CHIPS: R4[] = [
  [383, 733, 505, 768], [508, 733, 632, 768], [636, 733, 716, 768], [719, 733, 827, 768], [831, 733, 921, 768], [924, 733, 1025, 768],
  [383, 771, 491, 806], [494, 771, 642, 806],
];
export const CONCEPTS: R4[] = [[372, 56, 1136, 132], [372, 132, 1136, 318], [372, 318, 1136, 510], [372, 510, 1136, 702], [372, 702, 1136, 900]];
export const RESULT_CARDS: R4[] = [[376, 90, 754, 442], [754, 90, 1070, 442], [1070, 56, 1440, 442], [376, 442, 754, 796], [376, 796, 560, 852]];
