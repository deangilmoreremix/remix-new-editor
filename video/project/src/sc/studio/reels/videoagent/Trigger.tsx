import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { At, BG, CL, CleanRender, Crop, F, LIME, PX, PageGroup, Pill, S, STUDIO_ID, cam } from './common';
import { GuideImg } from '../../StudioFilm';

const clamp = (x: number) => Math.min(1, Math.max(0, x));

// ---------- step 3: input-trigger A, cursor-performance punch-in (demo kept) ----------
// bezier glide with a wrist overshoot (t -> 1.05 at f24, back to 1 by f30), hover lift f30-34 (+5%), click f40 (press 0.94 then back),
// punch-in 1 -> 1.4 f40-52 (out-cubic, origin pinned on the click point, cursor in the same layer), hold to f72, ease back f72-90 (inOut-cubic),
// ripple 60 -> 380px out-cubic 22f with a separate linear 26f fade, unmounted at f66; true still afterwards.
const A = { cursorInEnd: 30, click: 40, punchEnd: 52, holdEnd: 72, backEnd: 90 };
const BTN = { x: 1069, y: 649 }; // attach button centre in screenshot px
const CLICK = { x: PX + S * BTN.x, y: S * BTN.y };
const P0 = { x: 180, y: 1000 }, P1 = { x: 820, y: 1075 }, P2 = { x: 1600, y: 1000 }, P3 = CLICK;
const bez = (t: number) => { const u = 1 - t; return { x: u * u * u * P0.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * P3.x, y: u * u * u * P0.y + 3 * u * u * t * P1.y + 3 * u * t * t * P2.y + t * t * t * P3.y }; };
const Cursor: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <svg width={48} height={48} viewBox="0 0 28 28" style={{ position: 'absolute', left: x - 3.4, top: y - 1.7, filter: 'drop-shadow(0 4px 7px rgba(0,0,0,0.6))' }}>
    <path d="M2 1 L2 23 L8 17.5 L11.5 25 L15.5 23.2 L12 15.8 L20 15 Z" fill="#ffffff" stroke="#05070b" strokeWidth={1.6} strokeLinejoin="round" />
  </svg>
);

export const CursorAttach: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const t = f < 24 ? interpolate(f, [0, 24], [0, 1.05], { ...CL, easing: Easing.out(Easing.cubic) }) : interpolate(f, [24, A.cursorInEnd], [1.05, 1], { ...CL, easing: Easing.inOut(Easing.quad) });
  const cur = bez(t);
  const dip = interpolate(f, [A.click, A.click + 2, A.click + 6], [0, 3, 0], CL);
  const lift = interpolate(f, [A.cursorInEnd, A.cursorInEnd + 4], [0, 1], CL);
  const press = interpolate(f, [A.click, A.click + 2, A.click + 6], [1, 0.94, 1], CL);
  const zoom = f < A.holdEnd ? interpolate(f, [A.click, A.punchEnd], [1, 1.4], { ...CL, easing: Easing.out(Easing.cubic) }) : interpolate(f, [A.holdEnd, A.backEnd], [1.4, 1], { ...CL, easing: Easing.inOut(Easing.cubic) });
  const rippleAlive = f >= A.click && f < A.click + 26;
  const rd = interpolate(f, [A.click, A.click + 22], [60, 380], { ...CL, easing: Easing.out(Easing.cubic) });
  const ro = interpolate(f, [A.click, A.click + 26], [0.9, 0], CL);
  const rb = interpolate(f, [A.click, A.click + 22], [9, 3], { ...CL, easing: Easing.out(Easing.cubic) });
  const c = cam(720, 450, 1);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${zoom})`, transformOrigin: `${CLICK.x}px ${CLICK.y}px` }}>
        <PageGroup {...c}>
          <GuideImg studio={STUDIO_ID} file={F.overview} style={{ position: 'absolute', left: 0, top: 0 }} />
          {/* the attach control: lights up (ring from the guide frame), +5% on hover, 0.94 on press */}
          <div style={{ position: 'absolute', left: 1040, top: 620, width: 58, height: 58, opacity: lift, transform: `scale(${(1 + 0.05 * lift) * press})`, transformOrigin: 'center', mixBlendMode: 'lighten' }}>
            <At file={F.attach} x={1040} y={620} w={58} h={58} style={{ left: 0, top: 0 }} inner={{ left: -1040, top: -620 }} />
          </div>
        </PageGroup>
        {rippleAlive && <div style={{ position: 'absolute', left: CLICK.x - rd / 2, top: CLICK.y - rd / 2, width: rd, height: rd, borderRadius: '50%', border: `${rb}px solid ${LIME}`, opacity: ro }} />}
        <Cursor x={cur.x} y={cur.y + dip} />
      </div>
      <Pill i={i} vis={1 - clamp((zoom - 1) * 40)} />
    </AbsoluteFill>
  );
};
export const cursorSfx = () => [{ at: 4, src: 'air-woosh-quick', vol: 0.2 }, { at: A.click, src: 'click-camera', vol: 0.6 }, { at: A.click, src: 'sparkle-touch', vol: 0.25 }];

// ---------- step 6: input-trigger C, keycap-smash-cut (demo kept) ----------
// breathing key (one full 25f sine, +-5px) -> f25-28 press (3f: sinks 14px, base thickness 12 -> 3 px, face darkens 0.9) + lime ring
// (out-cubic spread 90 -> 640, separate linear fade) -> six pieces rush the lens f28-58 (ease-in all the way, scale 1.5 -> 3, speed-gated blur,
// second pass shorter), background eases in 1 -> 1.3 with a 1.5deg roll -> f58 one-frame hard cut to the still full page, dead still after.
const C = { press: 25, pressEnd: 28, ringGrowEnd: 46, ringFadeEnd: 52, cut: 58 };
const Keycap: React.FC<{ thick: number; bright: number }> = ({ thick, bright }) => (
  <div style={{ width: 560, height: 210, borderRadius: 36, background: 'linear-gradient(165deg, #2b303b 0%, #191c24 55%, #11141b 100%)', border: '2px solid #3a404d', boxSizing: 'border-box', boxShadow: [`0 ${thick}px 0 #4c5e00`, `0 ${thick + 4}px 2px #2a3300`, `0 ${thick * 2 + 10}px ${thick * 2 + 14}px rgba(0,0,0,0.55)`, 'inset 0 3px 0 rgba(255,255,255,0.14)', 'inset 0 -6px 10px rgba(0,0,0,0.25)'].join(', '), filter: `brightness(${bright})`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <Crop file={F.render} x={578} y={793} w={222} h={62} scale={1.85} style={{ borderRadius: 14, mixBlendMode: 'lighten' }} />
  </div>
);
type Fly = { from: [number, number]; to: [number, number]; rot: [number, number]; w: number; file: string; panel?: boolean };
const FLIES: Fly[] = [
  { from: [-1400, -140], to: [1400, 80], rot: [-6, 5], w: 440, file: F.overview },
  { from: [1400, 200], to: [-1400, -120], rot: [7, -4], w: 400, file: F.describe },
  { from: [-260, -900], to: [180, 900], rot: [-3, 8], w: 460, file: F.attach },
  { from: [-1300, 820], to: [1300, -760], rot: [5, -7], w: 420, file: F.settings },
  { from: [1350, -800], to: [-1350, 840], rot: [-8, 4], w: 480, file: F.tune },
  { from: [1500, 700], to: [-1500, -600], rot: [4, -6], w: 700, file: F.saved, panel: true },
];
const passWindow = (i: number, k: number): [number, number] => { const s = C.pressEnd + i * 3 + k * 16; return [s, s + (k === 0 ? 15 : 11)]; };
const FlyItem: React.FC<{ fly: Fly; i: number }> = ({ fly, i }) => {
  const f = useCurrentFrame();
  let act: [number, number] | null = null;
  for (let k = 0; k < 2; k++) { const [s, e] = passWindow(i, k); if (f >= s && f < e) { act = [s, e]; break; } }
  if (!act) return null;
  const p = interpolate(f, [act[0], act[1]], [0, 1], { ...CL, easing: Easing.in(Easing.quad) });
  const x = fly.from[0] + (fly.to[0] - fly.from[0]) * p, y = fly.from[1] + (fly.to[1] - fly.from[1]) * p;
  const rot = fly.rot[0] + (fly.rot[1] - fly.rot[0]) * p;
  const h = fly.w * 0.625;
  return (
    <div style={{ position: 'absolute', left: 960 - fly.w / 2, top: 540 - h / 2, transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${1.5 + 1.5 * p})`, filter: `blur(${1 + 4 * p}px)`, borderRadius: 16, overflow: 'hidden', boxShadow: `0 0 0 2px ${LIME}, 0 12px 40px rgba(0,0,0,0.5)` }}>
      <GuideImg studio={STUDIO_ID} file={fly.file} style={{ width: fly.w, height: h }} />
    </div>
  );
};

export const KeycapRender: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  if (f >= C.cut) {
    const fade = interpolate(f, [C.cut + 2, C.cut + 10], [0, 1], CL);
    return (
      <AbsoluteFill style={{ background: BG }}>
        <GuideImg studio={STUDIO_ID} file={F.render} style={{ position: 'absolute', left: PX, top: 0, width: 1728, height: 1080 }} />
        <Pill i={i} from={C.cut + 2} vis={fade > 0 ? 1 : 0} />
      </AbsoluteFill>
    );
  }
  const breathY = f < C.press ? -5 * Math.sin((2 * Math.PI * f) / C.press) : 0;
  const pressY = interpolate(f, [C.press, C.pressEnd], [0, 14], CL);
  const thick = interpolate(f, [C.press, C.pressEnd], [12, 3], CL);
  const bright = interpolate(f, [C.press, C.pressEnd], [1, 0.9], CL);
  const ringOn = f >= C.press && f < C.ringFadeEnd;
  const ringD = interpolate(f, [C.press, C.ringGrowEnd], [90, 640], { ...CL, easing: Easing.out(Easing.cubic) });
  const ringA = interpolate(f, [C.press, C.ringFadeEnd], [0.9, 0], CL);
  const ringB = interpolate(f, [C.press, C.ringGrowEnd], [14, 3], { ...CL, easing: Easing.out(Easing.cubic) });
  const bgScale = interpolate(f, [C.pressEnd, C.cut], [1, 1.3], { ...CL, easing: Easing.in(Easing.quad) });
  const bgRot = interpolate(f, [C.pressEnd, C.cut], [0, 1.5], { ...CL, easing: Easing.in(Easing.quad) });
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${bgScale}) rotate(${bgRot}deg)`, transformOrigin: '50% 50%', background: BG }}>
        <div style={{ position: 'absolute', left: 360, top: 190, width: 1200, height: 700, background: 'radial-gradient(ellipse at center, rgba(217,255,0,0.07) 0%, rgba(0,0,0,0) 65%)' }} />
        {ringOn && <div style={{ position: 'absolute', left: 960 - ringD / 2, top: 540 + 90 + pressY - ringD / 2, width: ringD, height: ringD, borderRadius: '50%', border: `${ringB}px solid ${LIME}`, opacity: ringA, boxSizing: 'border-box' }} />}
        <div style={{ position: 'absolute', left: 960 - 280, top: 540 - 105, transform: `translateY(${breathY + pressY}px)` }}><Keycap thick={thick} bright={bright} /></div>
      </div>
      {f >= C.pressEnd && FLIES.map((fl, k) => <FlyItem key={k} fly={fl} i={k} />)}
      <Pill i={i} vis={f < C.press ? 1 : 0} />
    </AbsoluteFill>
  );
};
export const keycapSfx = () => [{ at: C.press, src: 'click-camera', vol: 0.6 }, { at: C.pressEnd, src: 'sweep-fast', vol: 0.3, dur: 30 }, { at: C.cut, src: 'impact-cine-big', vol: 0.4, dur: 40 }];
