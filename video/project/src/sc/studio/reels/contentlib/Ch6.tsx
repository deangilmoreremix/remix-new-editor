// CHAPTER 6 (Remove delete): panel-grid-moves A (grid-flash-mosaic), recap-wall form: the 3x3 cells hold the real screenshots of the whole process
// (every step page + three crops of this one), the CENTRE cell is this step's page and zooms to swallow the screen.
// Kept: hard conditional-mount entry on a 2f grid in shuffled order (zero fade), 3f 1.18->1 pop + 2f dark pulse, 3px lime cell outline (border-box),
// full-wall breath beat of 14f, centre cell 14f Easing.in(cubic) zoom until the outline is gone, outlines/neighbours fade as it lands, still >= 40f.
// Adapted: cells are 432x270 (page aspect) so the wall clears the step pill; zoom 4.0 lands exactly on the 1.2x page.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { beatF } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';
import { Page, Pill, Shot, ShotAt, Stage, View, FILES, LIME, cl, hh } from './common';

const CW = 432, CH = 270, GAP = 12;
const X0 = (1920 - (CW * 3 + GAP * 2)) / 2, Y0 = (1080 - (CH * 3 + GAP * 2)) / 2 - 6;
const FILL = beatF(2), STEP = 2;
const ORDER = Array.from({ length: 9 }, (_, k) => k).sort((a, b) => hh(a + 1) - hh(b + 1));
const RANK: number[] = []; ORDER.forEach((c, k) => (RANK[c] = k));
const LAST = FILL + 8 * STEP + 3, HOLD_END = LAST + 14, ZOOM_END = HOLD_END + 14, ZOOM = 4.0;
// cell contents: step page index, or a crop [x, y] of the final page at 0.6
const CELLS: (number | [number, number])[] = [0, 1, 2, 3, 5 - 0 /* centre replaced below */, 4, [90, 330], [100, 40], [600, 330]];
export const ch6Sfx = (): StudioSfx[] => [{ at: FILL, src: 'transition-snap', vol: 0.32 }, { at: ZOOM_END - 3, src: 'impact-cine-big', vol: 0.4, dur: 40 }, { at: beatF(8), src: 'click-camera', vol: 0.3 }];

export const Ch6: React.FC = () => {
  const f = useCurrentFrame();
  const b = beatF;
  const fin = FILES[5];
  let body: React.ReactNode;
  if (f < FILL) body = <Page file={fin} />;
  else if (f >= b(10)) body = <View file={fin} s={interpolate(f, [b(10), b(12)], [1.65, 1.8], cl)} cx={interpolate(f, [b(10), b(12)], [560, 820], cl)} cy={470} />;
  else if (f >= b(8)) body = <View file={fin} s={interpolate(f, [b(8), b(10)], [1.75, 1.9], cl)} cx={430} cy={470} />;
  else if (f >= ZOOM_END) body = <Page file={fin} />;
  else {
    const breath = f >= LAST && f < HOLD_END ? 1 + 0.008 * Math.sin((Math.PI * (f - LAST)) / 14) : 1;
    const zoom = interpolate(f, [HOLD_END, ZOOM_END], [1, ZOOM], { easing: Easing.in(Easing.cubic), ...cl });
    const gone = 1 - Math.min(1, Math.max(0, ((zoom - 1) / (ZOOM - 1) - 0.55) / 0.4));
    body = (
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${breath})`, transformOrigin: '960px 540px' }}>
        {Array.from({ length: 9 }).map((_, k) => {
          const start = FILL + RANK[k] * STEP;
          if (f < start) return null;
          const pop = interpolate(f, [start, start + 3], [1.18, 1], cl);
          const dark = interpolate(f, [start, start + 2], [0.45, 0], cl);
          const center = k === 4;
          const c = center ? 5 : CELLS[k];
          return (
            <div key={k} style={{ position: 'absolute', left: X0 + (k % 3) * (CW + GAP), top: Y0 + Math.floor(k / 3) * (CH + GAP), width: CW, height: CH, overflow: 'hidden', background: '#0b0f16', transform: `scale(${center ? pop * zoom : pop})`, transformOrigin: 'center', opacity: center ? 1 : gone, zIndex: center ? 10 : 1 }}>
              {typeof c === 'number' ? <Shot file={FILES[c]} s={CW / 1440} /> : <ShotAt file={fin} s={0.6} cx={c[0] + 360} cy={c[1] + 225} tx={CW / 2} ty={CH / 2} />}
              <div style={{ position: 'absolute', inset: 0, border: `3px solid ${LIME}`, boxSizing: 'border-box', opacity: gone }} />
              {dark > 0.001 && <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: dark }} />}
            </div>
          );
        })}
      </div>
    );
  }
  return <Stage>{body}<Pill i={5} /></Stage>;
};
