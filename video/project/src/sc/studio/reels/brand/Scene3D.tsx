// basic-3d-scene ported from demos/camera/basic-3d-scene/Basic3DScene.tsx (design 480x270, here world x4.5 for 1440x900 cards at 1920x1080, perspective 1000 -> 2400).
// Kept: camera = inverse of the station pose (scale(1/s) rotateZ(-rz) rotateY(-ry) rotateX(-rx) translate3d(-x,-y,-z), reversed order), chained lerps from the current camera to the next station,
// inOutCubic flights (~1.3 s, >= 0.16 of the 6 s demo), each station adds a new transform dimension (ry -40 / rz 90 / rx+ry), the rz 90 station once, final OVERVIEW pull-back (s 3.4),
// focus = 1 - min(1, |af - i|) with opacity .28 floor + blur up to 3.5 px (x1.0 here), overview lights every card (max(1-d, over)).
// Changed: surface = the four real step screenshots as cards (no title text, no demo card), the flight chain is spread over four chapters (steps 2-5): every chapter renders the same global clock
// (offset = chapter start), so the cuts land on parked camera frames; the film starts from OVERVIEW and flies in. Seeded star dust adds parallax.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { BG, LIME, Pill, Shot, mulberry32 } from './common';

type Pose = { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number };
const POSES: Pose[] = [
  { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1 },
  { x: 2100, y: -250, z: -700, rx: 0, ry: -40, rz: 0, s: 1 },
  { x: 900, y: 1300, z: -1500, rx: 0, ry: 0, rz: 90, s: 1 },
  { x: -1900, y: 500, z: -1000, rx: 18, ry: 35, rz: 0, s: 1 },
];
const OV: Pose = { x: 80, y: 420, z: -600, rx: 0, ry: 0, rz: 0, s: 3.6 };
const FILES = ['analyze-website-to-brand-dna', 'brand-dna-editor', 'brand-tools-grid', 'photo-studio'];
// [start, length] of each flight on the global clock; chapter cuts at 0 / 133 / 266 / 398 are parked frames except the arrival flights that start exactly at the cut
const FLIGHTS: [number, number][] = [[0, 38], [133, 40], [266, 42], [398, 42], [500, 42]];
export const SCENE_CUTS = [0, 133, 266, 398];

const rng = mulberry32(77);
const STARS = Array.from({ length: 70 }, () => ({ x: (rng() - 0.5) * 7000, y: (rng() - 0.5) * 5000, z: -2400 + rng() * 2600, s: 3 + rng() * 5, o: 0.25 + rng() * 0.45 }));

export const Scene3D: React.FC<{ k: number; off: number }> = ({ k, off }) => {
  const fl = useCurrentFrame();
  const g = fl + off;
  const stations = [OV, ...POSES, OV];
  const cam = { ...stations[0] };
  const prog = FLIGHTS.map(([s, l]) => seg(g, s, s + l, E.inOutCubic));
  prog.forEach((p, i) => {
    const n = stations[i + 1];
    (Object.keys(cam) as (keyof Pose)[]).forEach((key) => { cam[key] = lerp(p, cam[key], n[key]); });
  });
  const af = prog[1] + prog[2] + prog[3];
  const over = Math.max(1 - prog[0], prog[4]);
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 40%, #0d131c 0%, ${BG} 72%)`, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, perspective: 2400 }}>
        <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, transformStyle: 'preserve-3d', transform: `scale(${1 / cam.s}) rotateZ(${-cam.rz}deg) rotateY(${-cam.ry}deg) rotateX(${-cam.rx}deg) translate3d(${-cam.x}px,${-cam.y}px,${-cam.z}px)` }}>
          {STARS.map((s, i) => <div key={i} style={{ position: 'absolute', left: 0, top: 0, width: s.s, height: s.s, borderRadius: '50%', background: i % 5 === 0 ? LIME : '#fff', opacity: s.o, transform: `translate3d(${s.x}px,${s.y}px,${s.z}px)` }} />)}
          {POSES.map((p, i) => {
            const d = Math.min(1, Math.abs(af - i));
            const focus = Math.max(1 - d, over);
            const blur = (1 - focus) * 3.5;
            return (
              <div key={i} style={{ position: 'absolute', left: -720, top: -450, width: 1440, height: 900, borderRadius: 22, overflow: 'hidden', transform: `translate3d(${p.x}px,${p.y}px,${p.z}px) rotateX(${p.rx}deg) rotateY(${p.ry}deg) rotateZ(${p.rz}deg)`, opacity: 0.28 + focus * 0.72, filter: blur > 0.05 ? `blur(${blur}px)` : undefined, boxShadow: `0 0 0 3px ${LIME}55, 0 0 60px ${LIME}22, 0 40px 120px rgba(0,0,0,.7)` }}>
                <Shot file={FILES[i]} />
              </div>
            );
          })}
        </div>
      </div>
      <Pill step={k + 1} f={fl} a={k === 0 ? 40 : 22} b={k === 0 ? 50 : 32} />
    </AbsoluteFill>
  );
};
