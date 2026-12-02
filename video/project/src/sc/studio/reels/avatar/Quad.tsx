// quad-split-parallel-scenes ported from demos/rhythm/quad-split-parallel-scenes/QuadSplitParallelScenes.tsx (design grid 480x270, shown x4).
// Kept: hard 2x2 split, 63 f burst, no transitions inside it; TL slow inQuad push 1 -> 1.45 (origin 50% 78%) + six items popping outBack from 0.08 every 0.13 + typed reveal 0.02-0.95;
// TR typed reveal 0.06-0.9 + whip zoom 0.42-0.54 (inOutCubic, scale 2.1, sin-envelope blur peak 4 design px = 16 px, origin 46% 42%);
// BL three items outBack at 0.24 / 0.46 / 0.56; BR chain slide 0.12-0.3 -> cursor bezier 0.3-0.42 -> click 0.42-0.47 -> reveal 0.46-0.62 -> second bezier 0.62-0.74 -> click 0.74-0.79 -> card pop 0.8-0.88;
// caret blink 16 f vs 14 f (+5 phase). Stagger table untouched (adjacent events 3-6 f apart).
// Surface: every tile content is a real crop of the chapter's own screenshot. After the 63 f burst the four cells fly out to their quarters and become the whole screenshot (hold).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BG, BRAND, CL, Crop, IMG_X, IMG_Y, LIME, Pill, Shot, clamp01 } from './common';

export type R4 = [number, number, number, number];
export type QuadConf = {
  file: string; step: number;
  chips: R4[]; tlMain: R4; trMain: R4; words: R4[]; brPill: R4; brType: R4; brCard: R4;
};

const DEMO = 63;
const CELLS = ['#0b0e14', '#11151d', '#0e121a', '#151a24'];
const qBez = (a: number[], b: number[], c: number[], t: number): [number, number] => {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
};
const Caret: React.FC<{ on: boolean; h?: number }> = ({ on, h = 40 }) => <i style={{ display: 'block', width: 5, height: h, background: LIME, boxShadow: `0 0 12px ${LIME}`, opacity: on ? 1 : 0 }} />;

const TL: React.FC<{ c: QuadConf; t: number; fr: number }> = ({ c, t, fr }) => {
  const rv = seg(t, 0.02, 0.95);
  return (
    <div style={{ position: 'absolute', left: '10%', top: '22%', width: '80%', height: '60%', background: '#05070b', border: `3px solid ${LIME}66`, borderRadius: 32, boxShadow: '0 30px 90px rgba(0,0,0,.6)', transform: `scale(${lerp(E.inQuad(t), 1, 1.45)})`, transformOrigin: '50% 78%', padding: 28, boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-end', height: 40 }}>
        {c.chips.map((r, i) => {
          const k = seg(t, 0.08 + i * 0.13, 0.08 + i * 0.13 + 0.1, E.outBack);
          return <div key={i} style={{ transform: `scale(${k})`, transformOrigin: '50% 100%', opacity: Math.min(1, k * 2) }}><Crop file={c.file} r={r} scale={Math.min(1.3, 36 / r[3])} style={{ borderRadius: 8 }} /></div>;
        })}
      </div>
      <div style={{ marginTop: 28, display: 'flex', alignItems: 'center', gap: 4 }}>
        <Crop file={c.file} r={c.tlMain} scale={0.52} reveal={rv} style={{ borderRadius: 14 }} />
        <Caret on={fr % 16 < 8} h={44} />
      </div>
    </div>
  );
};

const TR: React.FC<{ c: QuadConf; t: number; fr: number }> = ({ c, t, fr }) => {
  const rv = seg(t, 0.06, 0.9);
  const zip = seg(t, 0.42, 0.54, E.inOutCubic);
  return (
    <div style={{ position: 'absolute', inset: 0, transform: `scale(${lerp(zip, 1, 2.1)})`, transformOrigin: '46% 42%', filter: `blur(${Math.sin(zip * Math.PI) * 16}px)` }}>
      <div style={{ position: 'absolute', left: '12%', top: '24%', width: '76%', background: '#05070b', border: `3px solid ${LIME}55`, borderRadius: 24, padding: '24px 36px 40px', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', gap: 14, marginBottom: 22 }}>{[LIME, '#fff', '#555'].map((cl) => <i key={cl} style={{ width: 20, height: 20, borderRadius: 10, background: cl }} />)}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <Crop file={c.file} r={c.trMain} scale={0.9} reveal={rv} />
          <div style={{ width: 22, height: 5, background: LIME, marginTop: 28, opacity: (fr + 5) % 14 < 7 ? 1 : 0 }} />
        </div>
      </div>
    </div>
  );
};

const BL: React.FC<{ c: QuadConf; t: number }> = ({ c, t }) => (
  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 28 }}>
    {c.words.map((r, i) => {
      const t0 = [0.24, 0.46, 0.56][i];
      const k = seg(t, t0, t0 + 0.1, E.outBack);
      return <div key={i} style={{ transform: `scale(${k}) translateY(${(1 - k) * 32}px)`, opacity: Math.min(1, k * 2), outline: `3px solid ${LIME}`, outlineOffset: 8, borderRadius: 12 }}><Crop file={c.file} r={r} scale={Math.min(1.5, 70 / r[3])} /></div>;
    })}
  </div>
);

const BR: React.FC<{ c: QuadConf; t: number }> = ({ c, t }) => {
  const slide = seg(t, 0.12, 0.3, E.outBack);
  const m1 = seg(t, 0.3, 0.42, E.inOutCubic);
  const m2 = seg(t, 0.62, 0.74, E.inOutCubic);
  const p = m2 > 0 ? qBez([44, 66], [66, 52], [82, 68], m2) : qBez([88, 30], [50, 40], [44, 66], m1);
  const c1 = seg(t, 0.42, 0.47);
  const c2 = seg(t, 0.74, 0.79);
  const rv = seg(t, 0.46, 0.62);
  const pop = seg(t, 0.8, 0.88, E.outBack);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', left: '12%', bottom: '46%', transform: `scale(${pop})`, transformOrigin: '20% 100%', boxShadow: `0 0 36px ${LIME}66`, borderRadius: 12 }}>
        <Crop file={c.file} r={c.brCard} scale={Math.min(1.5, 72 / c.brCard[3])} />
      </div>
      <div style={{ position: 'absolute', left: '8%', bottom: '26%', transform: `translateX(${(1 - slide) * 120}%)`, marginBottom: -pop * 16, borderRadius: 14, boxShadow: '0 16px 50px rgba(0,0,0,.5)' }}>
        <Crop file={c.file} r={c.brPill} scale={Math.min(1.5, 640 / c.brPill[2])} />
      </div>
      <div style={{ position: 'absolute', left: '12%', bottom: '14%', opacity: seg(t, 0.44, 0.47) }}>
        <Crop file={c.file} r={c.brType} scale={Math.min(1.5, 480 / c.brType[2])} reveal={rv} />
      </div>
      <div style={{ position: 'absolute', width: 34, height: 34, borderRadius: 17, background: '#fff', border: '6px solid #05070b', zIndex: 5, boxShadow: `0 4px 16px rgba(0,0,0,.5), 0 0 0 ${Math.sin(c1 * Math.PI) * 14}px ${LIME}66`, left: `${p[0]}%`, top: `${p[1]}%`, transform: `scale(${1 - Math.sin(c1 * Math.PI) * 0.3 - Math.sin(c2 * Math.PI) * 0.3})` }} />
    </div>
  );
};

export const QuadReel: React.FC<{ conf: QuadConf; D: number }> = ({ conf, D }) => {
  void D;
  const f = useCurrentFrame();
  const tb = Math.min(1, f / DEMO); // tuned burst clock
  const fr = Math.min(f, DEMO);
  const scenes = [<TL key={0} c={conf} t={tb} fr={fr} />, <TR key={1} c={conf} t={tb} fr={fr} />, <BL key={2} c={conf} t={tb} />, <BR key={3} c={conf} t={tb} />];
  const p = seg(f, 70, 100, E.inOutCubic);
  const mOp = 1 - seg(f, 66, 80);
  const fOp = seg(f, 66, 86);
  const g = (1 - p) * 4;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {scenes.map((s, i) => {
        const col = i % 2, row = i >> 1;
        const x0 = col * 960, y0 = row * 540, x1 = IMG_X + col * 720, y1 = IMG_Y + row * 450;
        const x = lerp(p, x0, x1), y = lerp(p, y0, y1), w = lerp(p, 960, 720), h = lerp(p, 540, 450);
        const sc = Math.max(w / 720, h / 450);
        return (
          <div key={i} style={{ position: 'absolute', left: x + g / 2, top: y + g / 2, width: w - g, height: h - g, overflow: 'hidden', background: CELLS[i], borderRadius: lerp(p, 0, 0) }}>
            <div style={{ position: 'absolute', inset: 0, opacity: mOp }}><div style={{ position: 'absolute', left: 0, top: 0, width: 960, height: 540, transform: `scale(${w / 960}, ${h / 540})`, transformOrigin: '0 0' }}>{s}</div></div>
            <div style={{ position: 'absolute', left: (w - 720 * sc) / 2, top: (h - 450 * sc) / 2, width: 720, height: 450, overflow: 'hidden', opacity: fOp, transform: `scale(${sc})`, transformOrigin: '0 0' }}>
              <Shot file={conf.file} style={{ position: 'absolute', left: -col * 720, top: -row * 450 }} />
            </div>
          </div>
        );
      })}
      <Pill step={conf.step} f={f} a={0} b={8} />
    </AbsoluteFill>
  );
};
void clamp01; void CL; void BRAND;
