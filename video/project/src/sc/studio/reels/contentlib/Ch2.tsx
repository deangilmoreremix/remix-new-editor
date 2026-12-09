// CHAPTER 2 (Browse stock media): panel-grid-moves B (flip-grid-reflow) fed with six real toolbar crops (the filter chips),
// then shot-transitions B (dark tunnel) into the next screenshot. Kept from B: coordinate tables pre-written, 30f beat hold, 1.5f stagger,
// 16f inOut cubic flight, scale 1 -> 1.28 with 1.02 overshoot, 3f settle, 6f brightness 0.78 pulse mounted only inside its window.
// Kept from tunnel: push-out 10f, dark 32-50 (gradient + dust, never dead black), incoming 0.6 scale + 12px blur -> 1 over 10f, same direction.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { beatF } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';
import { LIME, Page, Pill, ShotAt, Stage, cl, ioc, oc } from './common';

const CW = 264, CH = 148;
const CHIPS = [239, 422, 507, 595, 680, 757]; // chip centres (css x) at y 297: Browse, Saved, Images, Videos, Audio, PDFs
const ROW: [number, number][] = CHIPS.map((_, k) => [96 + CW / 2 + k * (CW + 24), 330]);
const GC = [592, 960, 1328], GR = [430, 650];
const GRID: [number, number][] = [[GC[0], GR[0]], [GC[0], GR[1]], [GC[1], GR[0]], [GC[1], GR[1]], [GC[2], GR[0]], [GC[2], GR[1]]];
const BEAT = beatF(4), STAGGER = 1.5, MOVE = 16, SETTLE = 3, SC = 1.28, OVER = 1.02;
const PULSE = BEAT + 28;

export const ch2Sfx = (D: number): StudioSfx[] => [{ at: beatF(2), src: 'transition-snap', vol: 0.25 }, { at: BEAT, src: 'swoosh-quick', vol: 0.3 }, { at: PULSE + 3, src: 'hit-weak', vol: 0.35 }, { at: D - 27, src: 'sweep-fast', vol: 0.3 }];

export const Ch2: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const b = beatF;
  const R = f - (D - 53); // tunnel clock (demo frames: push 26-36, dark 32-50, incoming 42-52)
  if (R >= 26) {
    const push = interpolate(R, [26, 36], [0, -1920], { ...cl, easing: Easing.bezier(0.45, 0, 0.2, 1) });
    const tun = interpolate(R, [32, 40, 42, 50], [0, 1, 1, 0], { ...cl, easing: Easing.bezier(0.4, 0, 0.6, 1) });
    const bIn = interpolate(R, [42, 52], [0, 1], { ...cl, easing: Easing.bezier(0.3, 0, 0.2, 1) });
    return (
      <Stage bg="#0d0d10">
        {R < 42 && <div style={{ position: 'absolute', inset: 0, transform: `translateX(${push}px)` }}><Stage><Page file="browse-stock-media" /><Pill i={1} /></Stage></div>}
        {R >= 32 && R < 50 && (
          <div style={{ position: 'absolute', inset: 0, opacity: tun }}>
            <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(900px 500px at 50% 45%, rgba(40,46,30,0.9), rgba(10,12,10,1) 70%)' }} />
            {[0, 1, 2, 3].map((i) => <div key={i} style={{ position: 'absolute', left: 780 + i * 320 - R * (6 + (i % 3) * 4), top: 300 + ((i * 137) % 480), width: 2, height: 2, borderRadius: '50%', background: 'rgba(217,255,0,0.35)' }} />)}
          </div>
        )}
        {R >= 42 && (
          <div style={{ position: 'absolute', inset: 0, transform: `translateX(${(1 - bIn) * 960}px) scale(${0.6 + 0.4 * bIn})`, filter: `blur(${(1 - bIn) * 12}px)`, transformOrigin: '50% 45%' }}>
            <Stage><Page file="preview" /></Stage>
          </div>
        )}
      </Stage>
    );
  }
  if (f < b(2) || f >= b(8)) return <Stage><Page file="browse-stock-media" /><Pill i={1} /></Stage>;
  const pulsing = f >= PULSE && f <= PULSE + 6;
  const bright = pulsing ? interpolate(f, [PULSE, PULSE + 3, PULSE + 6], [1, 0.78, 1], cl) : 1;
  return (
    <Stage>
      <div style={{ position: 'absolute', inset: 0, opacity: 0.2 }}><Page file="browse-stock-media" /></div>
      <div style={{ position: 'absolute', inset: 0, ...(pulsing ? { filter: `brightness(${bright})` } : {}) }}>
        {CHIPS.map((cx, k) => {
          const t0 = BEAT + k * STAGGER;
          const [x0, y0] = ROW[k], [x1, y1] = GRID[k];
          const e = { ...cl, easing: ioc };
          const x = interpolate(f, [t0, t0 + MOVE], [x0, x1], e), y = interpolate(f, [t0, t0 + MOVE], [y0, y1], e);
          const s = f < t0 + MOVE ? interpolate(f, [t0, t0 + MOVE], [1, SC * OVER], e) : interpolate(f, [t0 + MOVE, t0 + MOVE + SETTLE], [SC * OVER, SC], { ...cl, easing: oc });
          return (
            <div key={k} style={{ position: 'absolute', left: x - CW / 2, top: y - CH / 2, width: CW, height: CH, transform: `scale(${s})`, zIndex: k, borderRadius: 10, overflow: 'hidden', boxShadow: `0 0 0 2px ${LIME}, 0 0 18px ${LIME}44`, background: '#030303' }}>
              <ShotAt file="browse-stock-media" s={1.65} cx={cx} cy={297} tx={CW / 2} ty={CH / 2} />
            </div>
          );
        })}
      </div>
      <Pill i={1} />
    </Stage>
  );
};
