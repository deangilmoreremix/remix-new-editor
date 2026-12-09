import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BG, LIME, Pill, PX, S, Win } from './common';

// value-stagger-gradient (ui-entrance), ported from demos/ui-entrance/value-stagger-gradient/ValueStaggerGradient.tsx. FRESH protagonist.
// Kept (all tuned): staggerVal(i,N,a,b) value gradients; beat 1 = time stagger d=i*0.02, e=seg(t,0.06+d,0.28+d,outCubic), opacity=e, blur((1-e)*b0) with b0 = stagger(8->2),
// travel y0 = stagger(46->14), translate+scaleY(e) from the bottom; beat 2 = origin switched to the centre: distC=|i-C|/C, w=seg(t,0.56+distC*0.13,0.74+distC*0.13),
// pulse=sin(w*PI), amp=lerp(1-distC,0.06,0.42), scaleY(e*(1+pulse*amp)) + brightness(1+pulse*0.55) (same brightness for all); t = frame/150, still from t=0.87 to the end (>= 19 f).
// Changed: the 16 bars become 16 real vertical strips of the screenshot (cols), 12 horizontal bands (rows) or 8 real panels (items); design px (480 wide) x4 to 1920 px for travel,
// blur x2 (strips are 1080 px tall), pulse amplitude x0.25 (a 42% stretch of a full-height strip would smear the UI); the hue gradient 200->320 becomes lime 75 -> teal 170 on
// a 4 px cap line that rides each strip and fades out by t=0.78 so the chapter ends on the clean real screenshot; the code caption is dropped (no invented copy).
export type Item = { x: number; y: number; w: number; h: number; r?: number };
const sv = (i: number, n: number, a: number, b: number) => lerp(n <= 1 ? 0 : i / (n - 1), a, b);

export const cols = (n = 16, rev = false): Item[] => Array.from({ length: n }, (_, i) => ({ x: (rev ? n - 1 - i : i) * (1440 / n), y: 0, w: 1440 / n, h: 900 }));
export const rows = (n = 12): Item[] => Array.from({ length: n }, (_, i) => ({ x: 0, y: i * (900 / n), w: 1440, h: 900 / n }));

export const Vsg: React.FC<{ i: number; file: string; mode: 'cols' | 'rows' | 'items'; items: Item[]; base?: boolean; rev?: boolean }> = ({ i, file, mode, items, base }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 150);
  const N = items.length, C = (N - 1) / 2;
  const baseOp = base ? seg(t, 0.5, 0.62) : 0;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(60% 60% at 50% 55%, rgba(217,255,0,0.06), transparent)' }} />
      {base && <div style={{ position: 'absolute', left: PX, top: 0, opacity: baseOp }}><Win file={file} x={0} y={0} w={1440} h={900} k={S} /></div>}
      {items.map((it, n) => {
        const d = n * 0.02;
        const e = seg(t, 0.06 + d, 0.28 + d, E.outCubic);
        const y0 = sv(n, N, 46, 14) * 4, b0 = sv(n, N, 8, 2) * 2;
        const dist = Math.abs(n - C) / C;
        const w = seg(t, 0.56 + dist * 0.13, 0.74 + dist * 0.13);
        const pulse = Math.sin(w * Math.PI);
        const amp = lerp(1 - dist, 0.06, 0.42) * 0.25;
        const hue = sv(n, N, 75, 170);
        const cap = 1 - seg(t, 0.62, 0.78);
        const horiz = mode === 'rows';
        const tf = horiz ? `translateX(${-(1 - e) * y0}px) scaleY(${e * (1 + pulse * amp)})` : `translateY(${(1 - e) * y0}px) scaleY(${e * (1 + pulse * amp)})`;
        return (
          <div key={n} style={{ position: 'absolute', left: PX + it.x * S, top: it.y * S, width: it.w * S, height: it.h * S, transformOrigin: horiz ? '50% 50%' : '50% 100%', opacity: e, filter: `blur(${(1 - e) * b0}px) brightness(${1 + pulse * 0.55})`, transform: tf, zIndex: Math.round(10 - dist * 5) }}>
            <Win file={file} x={it.x} y={it.y} w={it.w} h={it.h} k={S} style={{ borderRadius: it.r ? it.r * S : 0 }} />
            {mode !== 'items' && (horiz
              ? <div style={{ position: 'absolute', left: 0, top: 0, width: 5, height: '100%', background: `hsl(${hue},95%,60%)`, boxShadow: `0 0 14px hsla(${hue},95%,60%,.8)`, opacity: cap }} />
              : <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: 5, background: `hsl(${hue},95%,60%)`, boxShadow: `0 0 14px hsla(${hue},95%,60%,.8)`, opacity: cap }} />)}
            {mode === 'items' && <div style={{ position: 'absolute', inset: 0, borderRadius: (it.r ?? 0) * S, boxShadow: `inset 0 0 0 3px hsla(${hue},95%,60%,${0.7 * cap})` }} />}
          </div>
        );
      })}
      <Pill i={i} from={Math.round(150 * 0.3)} />
    </AbsoluteFill>
  );
};
void LIME;

export const PRESET_ITEMS: Item[] = [
  { x: 150, y: 97, w: 415, h: 113, r: 14 }, { x: 578, y: 97, w: 416, h: 113, r: 14 },
  { x: 150, y: 223, w: 415, h: 137, r: 14 }, { x: 578, y: 223, w: 416, h: 137, r: 14 },
  { x: 150, y: 373, w: 415, h: 114, r: 14 }, { x: 578, y: 373, w: 416, h: 114, r: 14 },
  { x: 125, y: 533, w: 893, h: 113, r: 16 }, { x: 125, y: 671, w: 893, h: 172, r: 16 },
];
