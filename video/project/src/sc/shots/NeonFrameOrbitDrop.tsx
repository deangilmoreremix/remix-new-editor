// Port of demos/ui-entrance/neon-frame-orbit-drop/NeonFrameForerunOrbit.tsx (v5, card neon-frame-orbit-drop).
// Kept from the demo: trace 14f, orbit 0-128f (rotY +38 -> -26, rotX, rotZ, scale, perspective origin 30% -> 64%),
// drop window 10-118f with ONE shared LAND time (no staggering), FloatWrap soft shadows, rimGlow, bgLit, frameLine, easeFall.
// Changed: fake grey page -> real slices of the Video Studio texture (+ the real typing recording in the composer),
// ink/purple skin -> app dark + lime, frame box PH fitted to the real page aspect.
import React, { useId } from 'react';
import { AbsoluteFill, Easing, OffthreadVideo, Sequence, interpolate, interpolateColors, staticFile, useCurrentFrame } from 'remotion';
import { Slice } from '../Slice';
import { Rect } from '../masks';
import { beatF } from '../beat';

export const ORBIT_BEATS = 10; // ~148f: demo timeline (138f) + landed hold of ~20f
export const ORBIT_SFX_HINTS = [
  { at: 0, kind: 'whoosh', note: 'neon frame trace' },
  { at: 34, kind: 'riser', note: 'components lift off and fall together' },
  { at: 66, kind: 'impact', note: 'all slices land on the frame at once' },
];

const DEMO_END = 138; // frames of the demo timeline
const easeFall = Easing.bezier(0.5, 0.05, 0.6, 1);

// ---- page geometry: real Video Studio page cut into slices (page CSS px, origin of the stage = page (0, Y0)) ----
const PW = 1330;
const X1 = 1900; // page content width used
const Y0 = 56; // below the header bar
const Y1 = 903; // above the masked gallery band (y>=905)
const PAD = 18; // inner margin between frame line and slices
const S = (PW - 2 * PAD) / X1; // uniform scale page px -> frame px (~0.69)
const PH = Math.round((Y1 - Y0) * S + 2 * PAD); // ~620 (demo 900: the real page is a wider aspect)
const PL = 1000;
const FRAME_D = `M 0 ${PH / 2} L 0 0 L ${PW} 0 L ${PW} ${PH} L 0 ${PH} Z`;
const ZOOM = 1.26; // composition zoom so the real text stays readable (applied on top of the demo's 0.9-1.0 scale)

const LAND = 0.52;
const FALL = 0.3;
const liftOf = (t: number, H: number) => {
  const p = Math.min(1, Math.max(0, (t - (LAND - FALL)) / FALL));
  return (1 - easeFall(p)) * H;
};

const FloatWrap: React.FC<{ h: number; children: React.ReactNode; shadow?: React.ReactNode }> = ({ h, children, shadow }) => (
  <div style={{ position: 'relative', width: '100%', height: '100%' }}>
    {h > 1 && (
      <div style={{
        position: 'absolute', inset: 0,
        transform: `translate(${h * 0.26}px, ${h * 0.48}px) scale(${1 + h * 0.0012})`,
        filter: `blur(${2.5 + h * 0.09}px) brightness(0.32) saturate(0.4)`,
        opacity: Math.min(0.5, 0.2 + h * 0.006),
        pointerEvents: 'none',
      }}>{shadow ?? children}</div>
    )}
    <div style={{ transform: `translate(${-h * 0.36}px, ${-h * 0.82}px)`, width: '100%', height: '100%' }}>{children}</div>
  </div>
);

const Part: React.FC<{ r: Rect; H: number; t: number; children: React.ReactNode; shadow?: React.ReactNode }> = ({ r, H, t, children, shadow }) => {
  const wrap = (c: React.ReactNode) => (
    <div style={{ width: r.w, height: r.h, transform: `scale(${S})`, transformOrigin: '0 0' }}>{c}</div>
  );
  return (
    <div style={{ position: 'absolute', left: PAD + r.x * S, top: PAD + (r.y - Y0) * S, width: r.w * S, height: r.h * S }}>
      <FloatWrap h={liftOf(t, H * 1.7)} shadow={shadow ? wrap(shadow) : undefined}>{wrap(children)}</FloatWrap>
    </div>
  );
};

const sl = (r: Rect, radius = 0) => <Slice page="video" rect={r} radius={radius} />;
const RAIL: Rect = { x: 0, y: Y0, w: 70, h: Y1 - Y0 };
const BANNER: Rect = { x: 88, y: 76, w: 1812, h: 272 };
const COMPOSER: Rect = { x: 88, y: 356, w: 1812, h: 194 };
const STEPS: Rect[] = [
  { x: 88, y: 572, w: 904, h: 78 },
  { x: 996, y: 572, w: 904, h: 78 },
  { x: 88, y: 654, w: 904, h: 78 },
  { x: 996, y: 654, w: 904, h: 78 },
];
const HEAD: Rect = { x: 88, y: 778, w: 420, h: 54 };
const CHIPS: Rect = { x: 88, y: 842, w: 1812, h: Y1 - 842 };
// prompt row of the typing recording (page px, 1x): only the composer's top row, never anything else
const VID = { x: 112, y: 368, w: 1764, h: 92 };
const VID_START = 46; // video starts around the landing window; clip is seeked to just before the first keystroke
const VID_SEEK = 0.9; // s

const ComposerLive: React.FC = () => (
  <div style={{ position: 'relative', width: COMPOSER.w, height: COMPOSER.h }}>
    {sl(COMPOSER)}
    <Sequence from={VID_START} layout="none">
      <div style={{ position: 'absolute', left: VID.x - COMPOSER.x, top: VID.y - COMPOSER.y, width: VID.w, height: VID.h, overflow: 'hidden', background: '#0b0d10' }}>
        <OffthreadVideo
          src={staticFile('cap/s01-typing.mp4')}
          muted
          playbackRate={1.6}
          trimBefore={Math.round((VID_SEEK * 30) / 1.6)}
          style={{ position: 'absolute', left: -VID.x, top: -VID.y, width: 1920, height: 1080, maxWidth: 'none' }}
        />
      </div>
    </Sequence>
  </div>
);

const Page: React.FC<{ t: number }> = ({ t }) => (
  <div style={{ position: 'absolute', inset: 0 }}>
    <Part r={RAIL} H={84} t={t}>{sl(RAIL)}</Part>
    <Part r={BANNER} H={62} t={t}>{sl(BANNER, 26)}</Part>
    <Part r={COMPOSER} H={90} t={t} shadow={sl(COMPOSER, 26)}><ComposerLive /></Part>
    {STEPS.map((r, i) => (
      <Part key={i} r={r} H={[66, 76, 70, 80][i]} t={t}>{sl(r, 22)}</Part>
    ))}
    <Part r={HEAD} H={88} t={t}>{sl(HEAD)}</Part>
    <Part r={CHIPS} H={72} t={t}>{sl(CHIPS)}</Part>
  </div>
);

const mulberry32 = (a: number) => () => {
  let t = (a += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type BgFrame = { x: number; y: number; w: number; h: number; hue: string; phase: number; period: number; skew: number };
const rng = mulberry32(20260718);
const HUES = ['#d9ff00', '#f4ffb0', '#ffffff', '#c6ee00', '#e8ff66', '#ffffff', '#d9ff00'];
const BG_FRAMES: BgFrame[] = Array.from({ length: 18 }).map(() => ({
  x: rng() * 2000 - 120, y: rng() * 1100 - 60,
  w: 160 + rng() * 480, h: 70 + rng() * 220,
  hue: HUES[Math.floor(rng() * HUES.length)],
  phase: rng() * 90, period: 55 + rng() * 70,
  skew: -14 + rng() * 10,
}));

export const NeonFrameOrbitDrop: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  // timeline compression only if the slot is shorter than the demo's tuned 138f
  const frame = D < DEMO_END ? (f * DEMO_END) / D : f;
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  const trace = interpolate(frame, [0, 14], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0.1, 0.3, 1) });
  const lit = interpolate(frame, [8, 30], [0.25, 1], { ...clamp, easing: Easing.bezier(0.35, 0, 0.3, 1) });
  const frameLine = interpolate(frame, [96, 130], [1, 0.35], clamp);
  const rimGlow = interpolate(frame, [0, 20, 108, 138], [0.7, 1, 0.75, 0.5], clamp);
  const bgLit = interpolate(frame, [0, 30, 100, 136], [0.3, 1, 0.85, 0.1], clamp);
  const orbit = interpolate(frame, [0, 128], [0, 1], { ...clamp, easing: Easing.bezier(0.42, 0.05, 0.32, 1) });
  const rotY = 38 - 64 * orbit;
  const rotX = 6 - 2.5 * orbit;
  const rotZ = 3 - 7.5 * orbit;
  const scale = (0.9 + 0.1 * Math.sin(orbit * Math.PI) + 0.02 * orbit) * ZOOM;
  const pOrigin = 30 + 34 * orbit;
  const headP = trace * (PL / 2);
  const drop = interpolate(frame, [10, 118], [0, 1], clamp);
  // ground under the floating slices is a touch lighter so the soft shadows read, and melts into the page bg on landing
  const groundMix = 1 - Math.min(1, Math.max(0, (drop - (LAND - FALL)) / FALL));
  const ground = interpolateColors(groundMix, [0, 1], ['#05070b', '#0f131b']);

  return (
    <AbsoluteFill style={{ background: '#05070b', overflow: 'hidden' }}>
      <svg width={1920} height={1080} style={{ position: 'absolute' }}>
        <defs>
          <filter id={`obgblur-${uid}`} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation={7} />
          </filter>
        </defs>
        {BG_FRAMES.map((b, i) => {
          const breath = 0.5 + 0.5 * Math.sin(((frame + b.phase) / b.period) * Math.PI * 2);
          const op = bgLit * (0.12 + 0.3 * breath);
          return (
            <g key={i} transform={`translate(${b.x} ${b.y}) skewY(${b.skew * 0.4}) skewX(${b.skew})`}>
              <rect width={b.w} height={b.h} rx={4} fill="none" stroke={b.hue} strokeWidth={7} filter={`url(#obgblur-${uid})`} opacity={op * 0.8} />
              <rect width={b.w} height={b.h} rx={4} fill="none" stroke={b.hue} strokeWidth={2} opacity={op} />
            </g>
          );
        })}
      </svg>
      <div style={{ position: 'absolute', inset: 0, perspective: 1500, perspectiveOrigin: `${pOrigin}% 44%` }}>
        <div style={{
          position: 'absolute', left: (1920 - PW) / 2, top: (1080 - PH) / 2 - 10,
          width: PW, height: PH,
          transform: `scale(${scale}) rotateY(${rotY}deg) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`,
          transformStyle: 'preserve-3d',
        }}>
          <div style={{ position: 'absolute', inset: 0, opacity: trace > 0.4 ? 1 : 0, filter: `brightness(${Math.max(0.05, lit)})` }}>
            <div style={{ position: 'absolute', inset: 0, background: ground, borderRadius: 6 }} />
            <Page t={drop} />
            <div style={{ position: 'absolute', inset: 0, borderRadius: 6, background: 'linear-gradient(150deg, rgba(30,40,10,0.5), rgba(0,0,0,0.78))', opacity: 1 - lit, pointerEvents: 'none' }} />
          </div>
          <div style={{
            position: 'absolute', left: -10, top: -10, width: PW + 20, height: PH + 20,
            borderRadius: 12, opacity: rimGlow * Math.min(1, trace * 1.6),
            boxShadow: '-18px -8px 42px 6px rgba(217,255,0,0.36), 22px 24px 56px 12px rgba(244,255,176,0.26), 0 14px 80px 22px rgba(255,255,255,0.12)',
          }} />
          <svg width={PW + 80} height={PH + 80} viewBox={`-40 -40 ${PW + 80} ${PH + 80}`} style={{ position: 'absolute', left: -40, top: -40 }}>
            <defs>
              <linearGradient id={`omainfg-${uid}`} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={PW} y2={PH}>
                <stop offset="0%" stopColor="#d9ff00" />
                <stop offset="38%" stopColor="#f4ffb0" />
                <stop offset="72%" stopColor="#ffffff" />
                <stop offset="100%" stopColor="#d9ff00" />
              </linearGradient>
              <filter id={`ofblur-${uid}`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation={10} /></filter>
              <filter id={`ofblur2-${uid}`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation={3} /></filter>
            </defs>
            {[1, -1].map((dir) => (
              <g key={dir}>
                <path d={FRAME_D} pathLength={PL} fill="none" stroke={`url(#omainfg-${uid})`} strokeWidth={14} strokeLinecap="butt" filter={`url(#ofblur-${uid})`}
                  strokeDasharray={`${headP} ${PL}`} strokeDashoffset={dir === 1 ? 0 : -(PL - headP)} opacity={0.6 * rimGlow} />
                <path d={FRAME_D} pathLength={PL} fill="none" stroke={`url(#omainfg-${uid})`} strokeWidth={3.5} strokeLinecap="butt"
                  strokeDasharray={`${headP} ${PL}`} strokeDashoffset={dir === 1 ? 0 : -(PL - headP)} opacity={0.95 * frameLine} />
                {trace < 1 && (
                  <path d={FRAME_D} pathLength={PL} fill="none" stroke="#ffffff" strokeWidth={6} strokeLinecap="round" filter={`url(#ofblur2-${uid})`}
                    strokeDasharray={`8 ${PL}`} strokeDashoffset={dir === 1 ? -Math.max(0, headP - 8) : -(PL - headP)} opacity={0.95} />
                )}
              </g>
            ))}
          </svg>
        </div>
      </div>
    </AbsoluteFill>
  );
};
