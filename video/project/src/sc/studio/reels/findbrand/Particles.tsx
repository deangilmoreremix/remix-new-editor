// particle-celebrate-hits. Step 2 = form B counter-tick-sparks; step 3 = form A confetti-crossfire. Closed-form ballistics, seeded sin-hash, unmounted when dead.
// B kept: ticks from one fixed timeline (24/50/76), sparks launch up 9-13 px/f with gravity .9, 18f life, 5.5px; the final tick doubles the sparks and pops 1.05x
// (demo 1.1x on a number; here the whole real crop pops since we cannot scale one baked-in control). Changed: there is no counter (never show counts), so the ticks
// leave the three real controls of the highlighted card (URL field, FIND button, local-business pill), lime + white sparks.
// A kept: guns fire together on f16 (+2f offset for the second gun), 50 pieces per gun, spread 55 deg, decay .9, gravity 1.5, flip 8-15 deg/f + rotateX, 1/3 accent;
// initial speed 70-95 px/f (card: 18 px/f is imperceptible under decay). Changed: guns sit at the lower side edges aiming 40/140 deg, plate is a real crop of the
// lower form panel (not a KPI card), white pieces instead of grays on this dark skin.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Backdrop, CL, ChapterPill, F_BIZ, F_URL, Shot, Stage, h } from './common';

const rnd = (i: number, salt: number) => h(i * 12.9898 + salt * 78.233);

// ---------- B ----------
const TICKS = [{ f: 24, cx: 430, big: false }, { f: 50, cx: 859, big: false }, { f: 76, cx: 223, big: true }];
const CROP = { x: 47, y: 236, w: 918, h: 330, k: 1.5 };
const CL0 = 960 - (CROP.w * CROP.k) / 2, CT0 = 300;
export const Ticks: React.FC = () => {
  const f = useCurrentFrame();
  const pop = 1 + 0.05 * interpolate(f, [76, 81, 92], [0, 1, 0], { ...CL, easing: Easing.out(Easing.quad) });
  const tops = [369, 369, 418];
  return (
    <Stage bg={<Backdrop t={0.05 + f / 520} op={0.95} />}>
      <div style={{ position: 'absolute', left: CL0, top: CT0, transform: `scale(${pop})`, transformOrigin: '50% 50%', borderRadius: 20, overflow: 'hidden', boxShadow: `0 0 0 2px ${BRAND.lime}66, 0 20px 60px rgba(0,0,0,.5)` }}>
        <Shot file={F_URL} {...CROP} />
      </div>
      {TICKS.map((t, ti) => {
        const age = f - t.f;
        if (age <= 0 || age >= 18) return null;
        const n = t.big ? 20 : 6 + Math.floor(rnd(ti, 21) * 5);
        const ox = CL0 + (t.cx - CROP.x) * CROP.k, oy = CT0 + (tops[ti] - CROP.y) * CROP.k;
        const spread = t.big ? 560 : 380;
        return Array.from({ length: n }).map((_, i) => {
          const s = ti * 31 + i;
          const vy = -(9 + rnd(s, 2) * 4), vx = (rnd(s, 3) - 0.5) * (t.big ? 13 : 9);
          const x = ox + (rnd(s, 4) - 0.5) * spread * (t.big ? 0.5 : 0.55) + vx * age, y = oy + vy * age + 0.45 * 0.9 * age * age * 2;
          const life = 1 - age / 18, size = (t.big ? 7 : 5.5) * (0.4 + 0.6 * life), c = rnd(s, 9) < 0.6 ? BRAND.lime : '#ffffff';
          return <div key={`${ti}-${i}`} style={{ position: 'absolute', left: x, top: y, width: size, height: size, borderRadius: size, background: c, opacity: life, boxShadow: `0 0 ${6 * life}px ${c}` }} />;
        });
      })}
      <ChapterPill n={2} at={4} />
    </Stage>
  );
};

// ---------- A ----------
const DECAY = 0.9, GRAV = 1.5, FIRE = 16;
const dsum = (age: number) => (1 - Math.pow(DECAY, age)) / (1 - DECAY);
const gun = (deg: number, salt: number) => Array.from({ length: 50 }).map((_, i) => {
  const ang = ((deg + (rnd(i, salt) - 0.5) * 55) * Math.PI) / 180, speed = 70 + rnd(i, salt + 1) * 25;
  return { vx: Math.cos(ang) * speed, vy: -Math.sin(ang) * speed, w: 14 + rnd(i, salt + 2) * 12, hh: 8 + rnd(i, salt + 3) * 8, spin: 8 + rnd(i, salt + 4) * 7, ph: rnd(i, salt + 5) * 360, acc: rnd(i, salt + 6) < 1 / 3, sh: ['#ffffff', '#e6e9ee', '#bfc5ce', '#f4f6f8'][Math.floor(rnd(i, salt + 7) * 4)] };
});
const GL = gun(40, 5), GR = gun(140, 11);
const CROP2 = { x: 50, y: 520, w: 915, h: 300 };
export const Confetti: React.FC = () => {
  const f = useCurrentFrame();
  const k = 1.5 + 0.06 * interpolate(f, [0, 177], [0, 1], CL);
  const sc = interpolate(f, [0, 14], [0.6, 1], { ...CL, easing: Easing.out(Easing.back(1.8)) }), op = interpolate(f, [0, 8], [0, 1], CL);
  const fire = (g: typeof GL, ox: number, oy: number, delay: number, key: string) => g.map((c, i) => {
    const age = f - FIRE - delay;
    if (age <= 0) return null;
    const s = dsum(age), gd = (GRAV * (age - (DECAY - Math.pow(DECAY, age + 1)) / (1 - DECAY))) / (1 - DECAY);
    const x = ox + c.vx * s, y = oy + c.vy * s + gd;
    if (y > 1140 || x < -80 || x > 2000) return null;
    const rot = c.ph + c.spin * age;
    return <div key={key + i} style={{ position: 'absolute', left: x, top: y, width: c.w, height: c.hh, background: c.acc ? BRAND.lime : c.sh, borderRadius: 2, transform: `rotate(${rot}deg) rotateX(${rot * 2.3}deg)` }} />;
  });
  return (
    <Stage bg={<Backdrop t={0.34 + f / 520} op={0.95} />}>
      <div style={{ position: 'absolute', left: 960 - (CROP2.w * k) / 2, top: 540 - (CROP2.h * k) / 2, transform: `scale(${sc})`, opacity: op, borderRadius: 20, overflow: 'hidden', boxShadow: `0 0 0 2px ${BRAND.lime}66, 0 20px 60px rgba(0,0,0,.5)` }}>
        <Shot file={F_BIZ} {...CROP2} k={k} />
      </div>
      {fire(GL, 60, 1000, 0, 'L')}{fire(GR, 1860, 1000, 2, 'R')}
      <ChapterPill n={3} at={4} />
    </Stage>
  );
};
