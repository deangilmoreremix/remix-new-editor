// deck-deal-flyin (ui-entrance) ported from demos/ui-entrance/deck-deal-flyin/DeckDealFlyin.tsx.
// Kept (all tuned, frames of the demo): orbit close-up 0-34 on a physical pile (STACK_STEP 3 px, deterministic jitter ((k*7)%9-4)*2 / ((k*5)%7-3)*2, protZ ((k*11)%7)-3),
// dark brushed-metal table (4 layers, fades 34-56), ANTICIPATION 28-36 (pile down 48 px, top card pulled back 30 px, easeOut), deal cue_k = 36 + 4k - 0.0792 k(k-1) (hard acceleration),
// single-card flight 8 f bezier(.3,0,.2,1) with z arc +90 and scale peak 1.06, settle 4 f bezier(.3,0,.25,1.15), press .996 -> 1 over 2 f, landed = identity transform,
// shadow collapses 2-4 f after the card body (drag hierarchy), 5% lagging blur(6px) ghost opacity .25(1-t), camera pulls back 34-62 / 62-98, then stands still (rest > 0.5 s).
// Changed: the cards are the 24 tiles (6x4) of the real step screenshot, so the landed board IS the real screenshot (corner radius 16 -> 0 on landing so seams close);
// the demo's tall scrolling page becomes a single screen (camera pull-back + tilt-out replaces the chase scroll); orbit zoom 1.95/1.85 -> 1.5/1.45 (keeps the tile texture sharp).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg } from '../../StudioFilm';
import { ID, OX, clamp, stepFile, stepLabel, Pill } from './common';

const COLS = 6, ROWS = 4, N = COLS * ROWS, TW = 1728 / COLS, TH = 1080 / ROWS; // 288 x 270 page px
const STACK_STEP = 3, DEAL_START = 36, HOVER_H = 40;
const SETTLE_EASE = Easing.bezier(0.3, 0, 0.25, 1.15);
const DIVE_EASE = Easing.bezier(0.3, 0, 0.2, 1);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Key = { frame: number; cx: number; cy: number; zoom: number; rotX: number; rotY: number; rotZ: number; persp: number };

export const Deck: React.FC<{ n: number; colMajor?: boolean; pile?: { x: number; y: number } }> = ({ n, colMajor = false, pile = { x: 1560, y: 30 } }) => {
  const frame = useCurrentFrame();
  const file = stepFile(n);
  const PILE_CX = pile.x + TW / 2, PILE_CY = pile.y + TH / 2;
  const KEYS: Key[] = [
    { frame: 0, cx: PILE_CX - 30, cy: PILE_CY + 60, zoom: 1.5, rotX: 46, rotY: -30, rotZ: 9, persp: 1100 },
    { frame: 34, cx: PILE_CX + 30, cy: PILE_CY + 40, zoom: 1.45, rotX: 42, rotY: 26, rotZ: -7, persp: 1100 },
    { frame: 62, cx: 960, cy: 540, zoom: 0.95, rotX: 26, rotY: 0, rotZ: 2, persp: 1300 },
    { frame: 98, cx: 960, cy: 540, zoom: 1, rotX: 0, rotY: 0, rotZ: 0, persp: 1300 },
  ];
  let a = KEYS[0], b = KEYS[KEYS.length - 1];
  for (let i = 0; i < KEYS.length - 1; i++) if (frame >= KEYS[i].frame && frame <= KEYS[i + 1].frame) { a = KEYS[i]; b = KEYS[i + 1]; break; }
  const ct = a.frame === b.frame ? 1 : interpolate(frame, [a.frame, b.frame], [0, 1], { ...clamp, easing: Easing.bezier(0.33, 0, 0.15, 1) });
  const cam = { cx: lerp(a.cx, b.cx, ct), cy: lerp(a.cy, b.cy, ct), zoom: lerp(a.zoom, b.zoom, ct), rotX: lerp(a.rotX, b.rotX, ct), rotY: lerp(a.rotY, b.rotY, ct), rotZ: lerp(a.rotZ, b.rotZ, ct), persp: lerp(a.persp, b.persp, ct) };

  const antT = interpolate(frame, [28, 36], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });

  const tiles = Array.from({ length: N }, (_, k) => {
    const id = colMajor ? { c: Math.floor(k / ROWS), r: k % ROWS } : { c: k % COLS, r: Math.floor(k / COLS) };
    return {
      k, c: id.c, r: id.r, x: OX + id.c * TW, y: id.r * TH,
      cue: DEAL_START + 4 * k - 0.0792 * k * (k - 1),
      px: pile.x + (((k * 7) % 9) - 4) * 2, py: pile.y + (((k * 5) % 7) - 3) * 2,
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
              `radial-gradient(1300px 900px at ${3000 + PILE_CX}px ${3000 + PILE_CY}px, rgba(217,255,0,0.14), rgba(255,190,120,0.05) 40%, transparent 68%)`,
              'repeating-linear-gradient(100deg, rgba(255,255,255,0.028) 0px, rgba(255,255,255,0.028) 1px, transparent 2px, transparent 7px)',
              'repeating-linear-gradient(100deg, rgba(0,0,0,0.16) 0px, rgba(0,0,0,0.16) 2px, transparent 4px, transparent 13px)',
              'linear-gradient(115deg, #2a2d33 0%, #383c44 28%, #22242a 55%, #33363e 78%, #1d1f24 100%)'].join(', ') }} />
          ) : null}
          {tiles.map((t) => {
            const { cue } = t;
            const diveT = interpolate(frame, [cue, cue + 8], [0, 1], { ...clamp, easing: DIVE_EASE });
            const settleT = interpolate(frame, [cue + 8, cue + 12], [0, 1], { ...clamp, easing: SETTLE_EASE });
            const dx = (t.px - t.x) * (1 - diveT), dy = (t.py - t.y) * (1 - diveT);
            const rotF = t.protZ * (1 - diveT);
            const arc = Math.sin(diveT * Math.PI) * 90;
            const zDive = interpolate(diveT, [0, 1], [t.pz, HOVER_H]) + arc;
            const z = frame < cue ? t.pz : zDive * (1 - settleT);
            const dealScale = 1 + Math.sin(diveT * Math.PI) * 0.06;
            const press = interpolate(frame, [cue + 10, cue + 11, cue + 12], [1, 0.996, 1], clamp);
            const scale = dealScale * press;
            const landed = frame >= cue + 12;
            const inPile = frame < cue;
            const antDy = inPile ? 48 * antT : 0;
            const antPull = t.k === 0 && inPile ? 30 * antT : 0;
            const transform = landed ? 'translate3d(0px,0px,0px)' : inPile ? `translate3d(${t.px - t.x - antPull}px, ${t.py - t.y + antDy}px, ${t.pz}px) rotateZ(${t.protZ}deg)` : `translate3d(${dx}px, ${dy}px, ${z}px) rotateZ(${rotF}deg) scale(${scale})`;
            // shadow lags the card body by ~3 f (drag hierarchy)
            const lagT = interpolate(frame, [cue + 11, cue + 15], [0, 1], { ...clamp });
            const shadow = landed && lagT >= 1 ? 'none' : inPile ? '0 1px 3px rgba(0,0,0,.5)' : `0 ${36 - 34 * lagT}px ${70 - 66 * lagT}px rgba(0,0,0,${0.55 - 0.5 * lagT})`;
            const radius = landed ? 0 : lerp(16, 0, settleT);
            const showGhost = diveT > 0.02 && diveT < 0.98;
            const tileImg = <GuideImg studio={ID} file={file} style={{ position: 'absolute', left: -t.c * TW, top: -t.r * TH, width: 1728, height: 1080, maxWidth: 'none' }} />;
            return (
              <div key={t.k} style={{ transformStyle: 'preserve-3d' }}>
                {showGhost ? (
                  <div style={{ position: 'absolute', left: t.x, top: t.y, width: TW, height: TH, transform: `translate3d(${dx + (t.px - t.x) * 0.05}px, ${dy + (t.py - t.y) * 0.05}px, ${z}px) rotateZ(${rotF}deg) scale(${scale})`, opacity: 0.25 * (1 - diveT), filter: 'blur(6px)', borderRadius: 16, overflow: 'hidden', pointerEvents: 'none' }}>{tileImg}</div>
                ) : null}
                <div style={{ position: 'absolute', left: t.x, top: t.y, width: TW, height: TH, transform, transformOrigin: 'center center', boxShadow: shadow, borderRadius: radius, overflow: 'hidden' }}>{tileImg}</div>
              </div>
            );
          })}
        </div>
      </div>
      <Pill n={n} label={stepLabel(n)} op={interpolate(frame, [66, 80], [0, 1], clamp)} y={interpolate(frame, [66, 80], [-14, 0], clamp)} />
      <AbsoluteFill style={{ background: '#000', opacity: interpolate(frame, [0, 6], [1, 0], clamp), pointerEvents: 'none' }} />
    </AbsoluteFill>
  );
};
