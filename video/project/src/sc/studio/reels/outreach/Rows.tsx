// row-embed ported from demos/ui-entrance/row-embed/RowEmbed.tsx (1920x1080 stage).
// Kept (tuned): row cue = base + i*9, 12 f flight with Easing.bezier(.3,0,.25,1), perspective(900px) translateY(-120*air) rotateX(16deg*air), scale 1.06 -> .995 then 4 f out-quad press to 1,
// appear 3 f, shadow tied to air, empty-slot patch under the flyer (gone 2 f after landing), 2 px accent seam at the bottom edge spreading from the centre in 5 f (out cubic), fading by 8 f with a 6 px glow,
// camera moves steadily while the rows rain. Flyers are crops of the real screenshot (never redrawn).
// Variant (differs from the Workbench reel): two rain waves per chapter with the camera swinging between two panels (horizontal pan + zoom, not one downward pan), rows swing in alternately from left and right
// (translateX +-90*air on top of the tuned fall), seam lime and clipped to the row's rounded corners, patch colours sampled per row from the same frame.
import React from 'react';
import { AbsoluteFill, Easing, interpolate } from 'remotion';
import { BG, CL, Pill, Shot } from './common';

export type Row = { x: number; y: number; w: number; h: number; c: string; wave: 0 | 1 };
export type Cam = { f: number; cx: number; cy: number; z: number };
export type RowsConf = { file: string; step: number; rows: Row[]; cam: Cam[]; baseA: number; baseB: number };

const FLY = Easing.bezier(0.3, 0, 0.25, 1);
const camAt = (keys: Cam[], f: number) => {
  const fr = keys.map((k) => k.f);
  const e = Easing.inOut(Easing.cubic);
  const p = (k: 'cx' | 'cy' | 'z') => interpolate(f, fr, keys.map((q) => q[k]), { ...CL, easing: e });
  return { cx: p('cx'), cy: p('cy'), z: p('z') };
};

export const RowsReel: React.FC<{ conf: RowsConf; f: number }> = ({ conf, f }) => {
  const { cx, cy, z } = camAt(conf.cam, f);
  const idx = [0, 0];
  const items = conf.rows.map((r) => { const i = idx[r.wave]++; const cue = (r.wave === 0 ? conf.baseA : conf.baseB) + i * 9; return { r, i, cue, land: cue + 12 }; });
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1440, height: 900, transformOrigin: '0 0', transform: `translate(${960 - cx * z}px,${540 - cy * z}px) scale(${z})` }}>
        <Shot file={conf.file} />
        {items.map(({ r, i, cue, land }, k) => {
          const patchO = interpolate(f, [cue - 1, land, land + 2], [0, 1, 0], CL); // slot is empty from the first flight frame until landing
          const patchOn = f >= cue && f < land + 2 ? 1 : 0;
          let flyer: React.ReactNode = null;
          if (f >= cue && f < cue + 16) {
            const p = interpolate(f, [cue, cue + 12], [0, 1], { ...CL, easing: FLY });
            const appear = interpolate(f, [cue, cue + 3], [0, 1], CL);
            const scale = f < land ? 1.06 - 0.065 * p : interpolate(f, [land, land + 4], [0.995, 1], { ...CL, easing: Easing.out(Easing.quad) });
            const air = 1 - p;
            const side = (k % 2 === 0 ? -1 : 1) * 90 * air;
            flyer = (
              <div style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: 10, overflow: 'hidden', opacity: appear, zIndex: 3,
                transform: `perspective(900px) translateX(${side}px) translateY(${-120 * air}px) rotateX(${16 * air}deg) scale(${scale})`,
                boxShadow: `0 ${30 * air}px ${60 * air}px rgba(0,0,0,${0.55 * air}), 0 0 ${24 * air}px rgba(217,255,0,${0.3 * air})` }}>
                <Shot file={conf.file} style={{ position: 'absolute', left: -r.x, top: -r.y }} />
              </div>
            );
          }
          let seam: React.ReactNode = null;
          if (f >= land && f < land + 8) {
            const spread = interpolate(f, [land, land + 5], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
            const so = interpolate(f, [land, land + 2, land + 8], [1, 1, 0], CL);
            const sw = r.w * spread;
            seam = <div style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: 10, overflow: 'hidden', zIndex: 4, pointerEvents: 'none' }}>
              <div style={{ position: 'absolute', left: (r.w - sw) / 2, top: r.h - 2, width: sw, height: 2, background: '#d9ff00', boxShadow: '0 0 6px rgba(217,255,0,0.8)', opacity: so }} />
            </div>;
          }
          void patchO;
          return (
            <React.Fragment key={k}>
              {patchOn ? <div style={{ position: 'absolute', left: r.x - 8, top: r.y - 3, width: r.w + 16, height: r.h + 6, background: r.c, zIndex: 1 }} /> : null}
              {/* before the cue the slot is still the page: rows are baked into the texture, so hide them until the cue */}
              {f < cue ? <div style={{ position: 'absolute', left: r.x - 8, top: r.y - 3, width: r.w + 16, height: r.h + 6, background: r.c, zIndex: 1 }} /> : null}
              {flyer}{seam}
            </React.Fragment>
          );
        })}
      </div>
      <Pill step={conf.step} f={f} a={0} b={8} />
    </AbsoluteFill>
  );
};
