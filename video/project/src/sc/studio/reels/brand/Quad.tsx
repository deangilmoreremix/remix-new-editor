// quad-split-parallel-scenes ported from demos/rhythm/quad-split-parallel-scenes/QuadSplitParallelScenes.tsx.
// Kept: 63 f burst on a hard 2x2 split (no transitions), TL slow inQuad push 1 -> 1.45 (origin 50% 78%) + six items outBack from .08 every .13 + typed reveal .02-.95;
// TR typed reveal .06-.9 + whip zoom .42-.54 (inOutCubic, 2.1x, sin-envelope blur peak 16 px, origin 46% 42%); BL three items outBack .24/.46/.56; BR chain slide .12-.3 -> bezier .3-.42 -> click .42-.47
// -> reveal .46-.62 -> bezier .62-.74 -> click .74-.79 -> card pop .8-.88; carets 16 f vs 14 f (+5). Stagger table untouched.
// Changed (vs the first reels): the real screenshot shows first (30 f, hard cut on beat 2), then the burst runs in four inset rounded panels (gaps, lime rim) on a 1920x960 band, the quad is HELD
// in its finished state (no fly-out to the whole image), the step pill sits centred below the band. Tiles are real crops of this chapter's screenshot.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BG, Crop, Framed, LIME, Pill, type R4 } from './common';

export type QuadConf = {
  file: string; step: number;
  chips: R4[]; cs: number; tlMain: R4; tlS: number; trMain: R4; trS: number;
  words: R4[]; ws: number; brPill: R4; brPs: number; brType: R4; brTs: number; brCard: R4; brCs: number;
};
export const BURST = 63;
const CUT = 30;
const CELLS = ['#0b0e14', '#11151d', '#0e121a', '#151a24'];
const qBez = (a: number[], b: number[], c: number[], t: number): [number, number] => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]; };
const Caret: React.FC<{ on: boolean; h?: number }> = ({ on, h = 36 }) => <i style={{ display: 'block', width: 5, height: h, background: LIME, boxShadow: `0 0 12px ${LIME}`, opacity: on ? 1 : 0 }} />;

const TL: React.FC<{ c: QuadConf; t: number; fr: number }> = ({ c, t, fr }) => (
  <div style={{ position: 'absolute', left: 200, top: 110, width: 560, height: 250, background: '#05070b', border: `3px solid ${LIME}66`, borderRadius: 28, boxShadow: '0 30px 90px rgba(0,0,0,.6)', transform: `scale(${lerp(E.inQuad(t), 1, 1.45)})`, transformOrigin: '50% 78%', padding: 22, boxSizing: 'border-box' }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
      {c.chips.map((r, i) => {
        const k = seg(t, 0.08 + i * 0.13, 0.08 + i * 0.13 + 0.1, E.outBack);
        return <div key={i} style={{ transform: `scale(${k})`, transformOrigin: '50% 100%', opacity: Math.min(1, k * 2) }}><Crop file={c.file} r={r} scale={c.cs} style={{ borderRadius: 8 }} /></div>;
      })}
    </div>
    <div style={{ position: 'absolute', left: 22, bottom: 22, display: 'flex', alignItems: 'center', gap: 4 }}>
      <Crop file={c.file} r={c.tlMain} scale={c.tlS} reveal={seg(t, 0.02, 0.95)} style={{ borderRadius: 12 }} />
      <Caret on={fr % 16 < 8} h={34} />
    </div>
  </div>
);

const TR: React.FC<{ c: QuadConf; t: number; fr: number }> = ({ c, t, fr }) => {
  const zip = seg(t, 0.42, 0.54, E.inOutCubic);
  return (
    <div style={{ position: 'absolute', inset: 0, transform: `scale(${lerp(zip, 1, 2.1)})`, transformOrigin: '46% 42%', filter: `blur(${Math.sin(zip * Math.PI) * 16}px)` }}>
      <div style={{ position: 'absolute', left: '46%', top: '42%', transform: 'translate(-50%,-50%)', background: '#05070b', border: `3px solid ${LIME}55`, borderRadius: 18, padding: '16px 22px 20px' }}>
        <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>{[LIME, '#fff', '#555'].map((cl) => <i key={cl} style={{ width: 12, height: 12, borderRadius: 6, background: cl }} />)}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <Crop file={c.file} r={c.trMain} scale={c.trS} reveal={seg(t, 0.06, 0.9)} />
          <div style={{ width: 14, height: 4, background: LIME, marginTop: 20, opacity: (fr + 5) % 14 < 7 ? 1 : 0 }} />
        </div>
      </div>
    </div>
  );
};

const BL: React.FC<{ c: QuadConf; t: number }> = ({ c, t }) => (
  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22 }}>
    {c.words.map((r, i) => {
      const t0 = [0.24, 0.46, 0.56][i];
      const k = seg(t, t0, t0 + 0.1, E.outBack);
      return <div key={i} style={{ transform: `scale(${k}) translateY(${(1 - k) * 32}px)`, opacity: Math.min(1, k * 2), outline: `3px solid ${LIME}`, outlineOffset: 8, borderRadius: 12 }}><Crop file={c.file} r={r} scale={c.ws} /></div>;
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
  const pop = seg(t, 0.8, 0.88, E.outBack);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', left: '12%', top: '12%', transform: `scale(${pop})`, transformOrigin: '20% 100%', boxShadow: `0 0 36px ${LIME}66`, borderRadius: 12 }}>
        <Crop file={c.file} r={c.brCard} scale={c.brCs} />
      </div>
      <div style={{ position: 'absolute', left: '8%', top: '40%', transform: `translateX(${(1 - slide) * 120}%)`, borderRadius: 14, boxShadow: '0 16px 50px rgba(0,0,0,.5)' }}>
        <Crop file={c.file} r={c.brPill} scale={c.brPs} />
      </div>
      <div style={{ position: 'absolute', left: '12%', top: '70%', opacity: seg(t, 0.44, 0.47) }}>
        <Crop file={c.file} r={c.brType} scale={c.brTs} reveal={seg(t, 0.46, 0.62)} />
      </div>
      <div style={{ position: 'absolute', width: 30, height: 30, borderRadius: 15, background: '#fff', border: '6px solid #05070b', zIndex: 5, boxShadow: `0 4px 16px rgba(0,0,0,.5), 0 0 0 ${Math.sin(c1 * Math.PI) * 14}px ${LIME}66`, left: `${p[0]}%`, top: `${p[1]}%`, transform: `scale(${1 - Math.sin(c1 * Math.PI) * 0.3 - Math.sin(c2 * Math.PI) * 0.3})` }} />
    </div>
  );
};

export const QuadReel: React.FC<{ conf: QuadConf; D: number }> = ({ conf, D }) => {
  void D;
  const f = useCurrentFrame();
  if (f < CUT) {
    const k = seg(f, 0, 10, E.outCubic);
    return (
      <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
        <Framed file={conf.file} style={{ transform: `scale(${lerp(k, 1.04, 1)})` }} />
        <Pill step={conf.step} f={f} a={0} b={8} />
      </AbsoluteFill>
    );
  }
  const lf = f - CUT;
  const tb = Math.min(1, lf / BURST);
  const fr = Math.min(lf, BURST);
  const scenes = [<TL key={0} c={conf} t={tb} fr={fr} />, <TR key={1} c={conf} t={tb} fr={fr} />, <BL key={2} c={conf} t={tb} />, <BR key={3} c={conf} t={tb} />];
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {scenes.map((s, i) => (
        <div key={i} style={{ position: 'absolute', left: (i % 2) * 960 + 14, top: (i >> 1) * 480 + 14, width: 932, height: 452, overflow: 'hidden', background: CELLS[i], borderRadius: 26, boxShadow: `inset 0 0 0 2px ${LIME}40` }}>
          <div style={{ position: 'absolute', left: -14, top: -14, width: 960, height: 480 }}>{s}</div>
        </div>
      ))}
      <Pill step={conf.step} f={lf} a={0} b={8} center top={982} />
    </AbsoluteFill>
  );
};

export const Q6: QuadConf = {
  file: 'asset-editor', step: 5,
  chips: [[4, 85, 60, 48], [4, 140, 60, 48], [4, 197, 60, 48], [4, 252, 60, 48], [4, 351, 60, 48], [4, 637, 60, 52]], cs: 1.0,
  tlMain: [79, 64, 400, 34], tlS: 1.25, trMain: [616, 486, 277, 62], trS: 0.9,
  words: [[673, 490, 162, 26], [616, 524, 277, 22], [685, 559, 137, 31]], ws: 1.5,
  brPill: [616, 524, 277, 22], brPs: 1.4, brType: [673, 490, 162, 26], brTs: 1.4, brCard: [685, 559, 137, 31], brCs: 1.4,
};
export const Q7: QuadConf = {
  file: 'campaign-studio', step: 6,
  chips: [[387, 261, 360, 53], [760, 261, 361, 53], [387, 328, 360, 53], [760, 328, 361, 53], [387, 393, 360, 53], [760, 393, 361, 53]], cs: 0.66,
  tlMain: [387, 463, 735, 43], tlS: 0.65, trMain: [387, 151, 247, 60], trS: 0.9,
  words: [[387, 261, 200, 53], [387, 328, 200, 53], [387, 393, 200, 53]], ws: 1.2,
  brPill: [387, 463, 735, 43], brPs: 0.55, brType: [387, 151, 247, 33], brTs: 1.2, brCard: [760, 393, 220, 53], brCs: 0.9,
};
export const Q8: QuadConf = {
  file: 'recent-brands', step: 7,
  chips: [[322, 636, 279, 70], [614, 636, 279, 70], [906, 636, 279, 70], [322, 718, 279, 70], [614, 718, 279, 70], [906, 718, 279, 70]], cs: 0.6,
  tlMain: [322, 606, 300, 22], tlS: 1.3, trMain: [301, 603, 905, 190], trS: 0.34,
  words: [[322, 636, 279, 70], [614, 636, 279, 70], [906, 636, 279, 70]], ws: 0.95,
  brPill: [322, 718, 279, 70], brPs: 1.3, brType: [614, 718, 279, 70], brTs: 0.95, brCard: [906, 718, 279, 70], brCs: 0.9,
};
