// particle-celebrate-hits. Step 4 = A confetti-crossfire, step 5 = B counter-tick-sparks.
// A kept: card scale in f0-14 out-back(1.8), both guns fire on f16 (left bottom 60 deg / right bottom 120 deg, 50 pieces each, spread 55), closed-form ballistics with decay .9
// (speed 70-95 px/f because 18 px/f is imperceptible under decay), gravity 1.5, flip 8-15 deg/f + rotateX, grays + 1/3 accent, unmount when off-screen, ends fully still.
// B kept: ticks derived from one timeline, 2px-class sparks (6-10 per tick, tripled for visibility, as the card allows), up-speed 4-6 px/f, 12-18 f fall-out, last tick doubles
// the sparks and pops the control 1.1x. Changed: accent amber -> brand lime; B has no counter (we never show counts), so the ticks fire from the three tab controls in turn and the
// final tick (the highlighted Motion controls pill) pops.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ChapterPill, SHOT_L, SHOT_T, Shot, h } from './common';

const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const DECAY = 0.9, GRAV = 1.5, FIRE = 16;
const decaySum = (age: number) => (1 - Math.pow(DECAY, age)) / (1 - DECAY);
const rnd = (i: number, salt: number) => h(i * 12.9898 + salt * 78.233);
const grays = ['#9aa0a8', '#c9ced6', '#e8ebf0', '#6d737c'];
const makeGun = (deg: number, salt: number) => Array.from({ length: 50 }).map((_, i) => {
  const ang = ((deg + (rnd(i, salt) - 0.5) * 55) * Math.PI) / 180, speed = 70 + rnd(i, salt + 1) * 25;
  return { vx: Math.cos(ang) * speed, vy: -Math.sin(ang) * speed, w: 14 + rnd(i, salt + 2) * 12, hh: 8 + rnd(i, salt + 3) * 8, spin: 8 + rnd(i, salt + 4) * 7, phase: rnd(i, salt + 5) * 360, acc: rnd(i, salt + 6) < 1 / 3, shade: grays[Math.floor(rnd(i, salt + 7) * 4)] };
});
const LEFT = makeGun(60, 3), RIGHT = makeGun(120, 9);

export const Confetti: React.FC<{ file: string; n: number }> = ({ file, n }) => {
  const f = useCurrentFrame();
  const age = f - FIRE;
  const sc = interpolate(f, [0, 14], [0.6, 1], { ...CL, easing: Easing.out(Easing.back(1.8)) });
  const op = interpolate(f, [0, 8], [0, 1], CL);
  const gun = (g: typeof LEFT, o: { x: number; y: number }, key: string) => g.map((c, i) => {
    if (age <= 0) return null;
    const s = decaySum(age);
    const gd = (GRAV * (age - (DECAY - Math.pow(DECAY, age + 1)) / (1 - DECAY))) / (1 - DECAY);
    const x = o.x + c.vx * s, y = o.y + c.vy * s + gd;
    if (y > 1140 || x < -80 || x > 2000) return null;
    const rot = c.phase + c.spin * age;
    return <div key={key + i} style={{ position: 'absolute', left: x, top: y, width: c.w, height: c.hh, background: c.acc ? BRAND.lime : c.shade, borderRadius: 2, transform: `rotate(${rot}deg) rotateX(${rot * 2.3}deg)` }} />;
  });
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: SHOT_L, top: SHOT_T, borderRadius: 20, overflow: 'hidden', transform: `scale(${sc})`, opacity: op, boxShadow: `0 0 0 2px ${BRAND.lime}44, 0 20px 60px rgba(0,0,0,.5)` }}><Shot file={file} /></div>
      {gun(LEFT, { x: 140, y: 1040 }, 'L')}
      {gun(RIGHT, { x: 1780, y: 1040 }, 'R')}
      <ChapterPill n={n} at={8} />
    </div>
  );
};

// ---- B: tab-row close view. Window (100,380,1240,520) at k=1.5 placed at (30,150).
const WX = 100, WY = 380, WK = 1.5, WL = 20, WT = 150;
const px = (cx: number) => WL + (cx - WX) * WK;
const py = (cy: number) => WT + (cy - WY) * WK;
const TABS = [{ cx: 212, n: 8, f: 22 }, { cx: 513, n: 8, f: 50 }, { cx: 372, n: 24, f: 80 }]; // last = highlighted Motion controls pill
const TOP = 477.4 - 17;

export const Ticks: React.FC<{ file: string; n: number }> = ({ file, n }) => {
  const f = useCurrentFrame();
  const pop = f >= 80 && f < 90 ? 1 + 0.1 * Math.exp(-(f - 80) / 2.4) : 1;
  const sparks = TABS.flatMap((t, ti) => {
    const a = f - t.f;
    if (a < 0 || a > 18) return [];
    return Array.from({ length: t.n }).map((_, i) => {
      const life = 12 + Math.floor(rnd(i + ti * 31, 4) * 7);
      if (a >= life) return null;
      const ang = (-90 + (rnd(i + ti * 31, 1) - 0.5) * 90) * (Math.PI / 180);
      const sp = (4 + rnd(i + ti * 31, 2) * 2) * 1.9;
      const x = px(t.cx) + Math.cos(ang) * sp * a * 1.4;
      const y = py(TOP) + Math.sin(ang) * sp * a * 1.4 + 0.5 * 0.55 * a * a;
      return <div key={ti + '-' + i} style={{ position: 'absolute', left: x - 3, top: y - 3, width: 6, height: 6, borderRadius: 3, background: i % 3 ? BRAND.lime : '#fff', opacity: 1 - a / life, boxShadow: `0 0 10px ${BRAND.lime}` }} />;
    });
  });
  return (
    <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: WL, top: WT, borderRadius: 20, overflow: 'hidden', boxShadow: `0 0 0 2px ${BRAND.lime}44` }}><Shot file={file} x={WX} y={WY} w={1250} h={520} k={WK} /></div>
      {pop !== 1 && (
        <div style={{ position: 'absolute', left: px(276), top: py(450), transform: `scale(${pop})`, borderRadius: 16, overflow: 'hidden' }}><Shot file={file} x={276} y={450} w={194} h={56} k={WK} /></div>
      )}
      {sparks}
      <ChapterPill n={n} at={8} />
    </div>
  );
};
