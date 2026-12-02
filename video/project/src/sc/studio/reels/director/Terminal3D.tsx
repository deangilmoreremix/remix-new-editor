// terminal-3d ported from demos/camera/terminal-3d/Terminal3D.tsx. Kept exactly: three windows with 3D poses
// (x/y/z/ry = -300,-34,-110,24 / 96,62,90,-16 / 402,-74,-60,-32), camera = inverse transform
// translateZ(300-pull) rotateY(-ry) translate3d(-x,-y,-z), flights STEP [0.30,0.44] [0.64,0.78] inOutCubic, sin(pi)*210 pull-out bulge,
// focus falloff /420 (opacity .34-1, blur 0-2.2, brightness .7-1), typing starts after arrival (TYPE .05/.47/.81),
// cursor blink 40 Hz while typing / 26 Hz idle, output rows staggered .022 and .035 long, t = f/180 (tuned 180f timeline).
// Windows hold real crops of the Processing screenshot (960x563 css px at 1.0625x layout = ~1.6x on screen at the stations).
// "Typing" = the first band wipes in left->right behind a lime caret, "output rows" = four bands slide in from the left.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { GuideImg } from '../../StudioFilm';
import { BG, ID, LIME, Pill } from './common';

const K = 4; // design grid (480x270) -> 1920x1080
const DESIGN_D = 180;
type Vec = Record<string, number>;
const acc = (t: number, base: Vec, kfs: { at: number[]; to: Vec }[], keys: string[], ease: (x: number) => number) => {
  const out: Vec = {};
  for (const k of keys) out[k] = base[k];
  let prev = base;
  for (const kf of kfs) {
    const u = seg(t, kf.at[0], kf.at[1], ease);
    for (const k of keys) out[k] += u * (kf.to[k] - prev[k]);
    prev = kf.to;
  }
  return out;
};

const DATA = [
  { pose: { x: -300, y: -34, z: -110, ry: 24 }, crop: { file: 'processing-panel-and-cancel', x: 70, y: 235 } },
  { pose: { x: 96, y: 62, z: 90, ry: -16 }, crop: { file: 'processing-panel-and-cancel', x: 480, y: 335 } },
  { pose: { x: 402, y: -74, z: -60, ry: -32 }, crop: { file: 'processing-panel-and-cancel', x: 480, y: 235 } },
];
const STEP = [[0, 0.02], [0.30, 0.44], [0.64, 0.78]];
const TYPE = [0.05, 0.47, 0.81];
const PK = ['x', 'y', 'z', 'ry'];
const WW = 1020, WH = 598, ZOOM = 1.0625, BANDS = 5, BH = WH / BANDS;

export const Terminal3D: React.FC<{ step: number }> = ({ step }) => {
  const f = useCurrentFrame();
  const t = f / DESIGN_D;
  const v = acc(t, DATA[0].pose, [{ at: STEP[1], to: DATA[1].pose }, { at: STEP[2], to: DATA[2].pose }], PK, E.inOutCubic);
  let pull = 0;
  for (let i = 1; i < 3; i++) pull += Math.sin(seg(t, STEP[i][0], STEP[i][1]) * Math.PI) * 210;
  const fade = Math.min(1, f / 6);
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(120% 90% at 50% 0%, #12170a, ${BG} 70%)`, perspective: `${900 * K}px`, overflow: 'hidden', opacity: fade }}>
        <div style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d', transform: `translateZ(${(300 - pull) * K}px) rotateY(${-v.ry}deg) translate3d(${-v.x * K}px,${-v.y * K}px,${-v.z * K}px)` }}>
          {DATA.map((d, i) => {
            const p = d.pose;
            const focus = 1 - Math.min(1, Math.abs(v.x - p.x) / 420);
            const ty = seg(t, TYPE[i], TYPE[i] + 0.09);
            const caretOp = ty >= 1 ? (Math.floor(t * 26) % 2 ? 0.15 : 0.9) : (Math.floor(t * 40) % 2 ? 0.35 : 1);
            return (
              <div key={i} style={{ position: 'absolute', left: '50%', top: '50%', width: WW, height: WH, margin: `${-WH / 2}px 0 0 ${-WW / 2}px`, borderRadius: 36, background: '#080b10', overflow: 'hidden', boxShadow: `0 ${24 * K}px ${60 * K}px rgba(0,0,0,.7), 0 0 0 4px rgba(217,255,0,${0.25 + 0.4 * focus}), 0 0 ${80 * focus}px rgba(217,255,0,${0.22 * focus})`, transform: `translate3d(${p.x * K}px,${p.y * K}px,${p.z * K}px) rotateY(${p.ry}deg)`, opacity: 0.34 + focus * 0.66, filter: `blur(${(1 - focus) * 2.2 * K}px) brightness(${0.7 + focus * 0.3})` }}>
                {Array.from({ length: BANDS }, (_, b) => {
                  const ou = b === 0 ? 1 : seg(t, TYPE[i] + 0.10 + (b - 1) * 0.022, TYPE[i] + 0.145 + (b - 1) * 0.022, E.outCubic);
                  const wipe = b === 0 ? ty : 1;
                  return (
                    <div key={b} style={{ position: 'absolute', left: 0, top: b * BH, width: WW, height: BH, overflow: 'hidden', opacity: b === 0 ? 1 : ou, transform: b === 0 ? undefined : `translateX(${lerp(ou, -7 * K, 0)}px)`, clipPath: b === 0 ? `inset(0 ${(1 - wipe) * 100}% 0 0)` : undefined }}>
                      <GuideImg studio={ID} file={d.crop.file} style={{ position: 'absolute', left: -d.crop.x * ZOOM, top: -d.crop.y * ZOOM - b * BH, width: 1440 * ZOOM, height: 900 * ZOOM }} />
                    </div>
                  );
                })}
                {/* caret: lime block riding the wipe front, 40 Hz while "typing", 26 Hz when idle */}
                <div style={{ position: 'absolute', left: Math.min(WW - 18, ty * WW), top: 0, width: 18, height: BH, background: LIME, opacity: t >= TYPE[i] ? caretOp : 0, boxShadow: `0 0 24px ${LIME}` }} />
              </div>
            );
          })}
        </div>
      </div>
      <Pill step={step} f={f} a={0} b={8} />
    </AbsoluteFill>
  );
};
