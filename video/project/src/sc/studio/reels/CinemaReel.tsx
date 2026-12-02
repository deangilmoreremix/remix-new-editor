// Cinema Studio reel. Recipes: dataviz-landscape-open (open), crash-zoom-punch (steps 2-3: bounce + impact variants),
// overhead-camera-moves (step 4: tilt-reveal, step 5: tabletop-drop), tension-camera-moves (step 6: pull-back-isolation),
// speed-ramp-freeze (result: speed ramp + freeze annotate on one rail), grain-dissolve (close).
// Surface: the real masked Cinema Studio screenshots (public/studio/cinema) + the two result clips. Skin: bg #05070b, lime #d9ff00.
import React, { useId } from 'react';
import { AbsoluteFill, Easing, Freeze, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../beat';
import { E, seg } from '../../Motion';
import { GuideImg, ResultClip, StepPill, StudioItem } from '../StudioFilm';
import { studioById } from '../data';

const ST = studioById('cinema');
const STEP = (i: number) => ST.steps[i];
const ID = 'cinema';
const LIME = BRAND.lime;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const BG = 'radial-gradient(1300px 760px at 50% 45%, #0b1019 0%, #06080d 60%, #05070b 100%)';

const Pill: React.FC<{ n: number }> = ({ n }) => {
  const f = useCurrentFrame();
  const p = seg(f, 4, 20, E.outCubic);
  return (
    <div style={{ position: 'absolute', left: 56, bottom: 52, opacity: p, transform: `translateY(${(1 - p) * 26}px)` }}>
      <StepPill n={n} label={STEP(n - 1).label} />
    </div>
  );
};

const frameStyle = (r = 18): React.CSSProperties => ({ borderRadius: r, overflow: 'hidden', boxShadow: `0 0 0 3px ${LIME}, 0 0 46px ${LIME}44, 0 30px 80px rgba(0,0,0,.6)` });

// ---------------------------------------------------------------- camera over one screenshot (CSS zoom = crisp)
// frames whose lower part still carries a count/watermark in the masked texture are shown cropped above it (css px)
const CLIP: Record<string, number> = { 'cinema-prompt-builder': 540 };
type Cam = { z: number; cx: number; cy: number; sx?: number; sy?: number };
const CamLayer: React.FC<{ file: string; cam: Cam }> = ({ file, cam }) => (
  <div style={{ position: 'absolute', left: 960 - cam.cx * cam.z + (cam.sx ?? 0), top: 540 - cam.cy * cam.z + (cam.sy ?? 0) }}>
    <div style={{ zoom: cam.z, ...frameStyle(18), height: CLIP[file] ?? 900 }}><GuideImg studio={ID} file={file} /></div>
  </div>
);
/** Camera view; ghost samples (shutter 200deg ~ 0.56f) average N sub-frame cameras: motion blur only on the fast punch. */
const CamView: React.FC<{ file: string; camAt: (f: number) => Cam; blur?: boolean }> = ({ file, camAt, blur }) => {
  const f = useCurrentFrame();
  if (!blur) return <CamLayer file={file} cam={camAt(f)} />;
  const N = 10;
  return <>{Array.from({ length: N }).map((_, i) => <div key={i} style={{ position: 'absolute', inset: 0, opacity: 1 / (i + 1) }}><CamLayer file={file} cam={camAt(f + (i / (N - 1) - 0.5) * 0.56)} /></div>)}</>;
};

// ---------------------------------------------------------------- 1. open: dataviz-landscape-open -> overview
const W = 1920, H = 1080, WORLD_W = 4200, LDUR = 165;
const outCubic = E.outCubic;
const growth = (f: number, s: number, d: number) => outCubic(Math.min(1, Math.max(0, (f - s) / d)));
type Pt = { x: number; y: number };
const trunkY = (x: number) => 480 + 55 * Math.sin((x - 300) / 1050);
const trunkSlope = (x: number) => (55 / 1050) * Math.cos((x - 300) / 1050);
const trunkPath = (() => { const p: string[] = []; for (let x = -300; x <= WORLD_W + 100; x += 50) p.push(`${x === -300 ? 'M' : 'L'} ${x} ${trunkY(x).toFixed(1)}`); return p.join(' '); })();
const cubicAt = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt => { const u = 1 - t; return { x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y }; };
type Trib = { p0: Pt; p1: Pt; p2: Pt; p3: Pt; opacity: number; gs: number; gd: number };
const makeTrib = (start: Pt, mergeX: number, opacity: number, gs: number, gd: number): Trib => {
  const end = { x: mergeX, y: trunkY(mergeX) }; const slope = trunkSlope(mergeX); const len = Math.hypot(1, slope);
  return { p0: start, p1: { x: start.x + (end.x - start.x) * 0.35, y: start.y + (end.y - start.y) * 0.12 }, p2: { x: end.x - 330 / len, y: end.y - (330 * slope) / len }, p3: end, opacity, gs, gd };
};
const MID: Trib[] = [
  makeTrib({ x: -380, y: 130 }, 1020, 0.62, 6, 32), makeTrib({ x: -260, y: 880 }, 1180, 0.55, 10, 32), makeTrib({ x: -60, y: 40 }, 1330, 0.7, 15, 32),
  makeTrib({ x: 60, y: 960 }, 1500, 0.5, 19, 32), makeTrib({ x: 320, y: 210 }, 1680, 0.6, 24, 32), makeTrib({ x: 420, y: 790 }, 1840, 0.55, 30, 32),
];
const tribPath = (t: Trib) => `M ${t.p0.x} ${t.p0.y} C ${t.p1.x} ${t.p1.y}, ${t.p2.x} ${t.p2.y}, ${t.p3.x} ${t.p3.y}`;
const FAR = [
  { p0: { x: -300, y: 260 }, p1: { x: 700, y: 250 }, p2: { x: 2400, y: 330 }, p3: { x: 3400, y: 490 }, gs: 12, gd: 36, op: 0.3 },
  { p0: { x: -200, y: 700 }, p1: { x: 800, y: 690 }, p2: { x: 2500, y: 610 }, p3: { x: 3450, y: 492 }, gs: 16, gd: 36, op: 0.26 },
  { p0: { x: -350, y: 400 }, p1: { x: 900, y: 390 }, p2: { x: 2600, y: 420 }, p3: { x: 3500, y: 493 }, gs: 22, gd: 36, op: 0.33 },
  { p0: { x: -250, y: 590 }, p1: { x: 850, y: 600 }, p2: { x: 2650, y: 560 }, p3: { x: 3520, y: 494 }, gs: 27, gd: 36, op: 0.24 },
];
const NEAR = [
  { d: 'M 130 1270 C 480 830, 880 360, 1290 -130', gs: 2, gd: 40, op: 0.22, w: 9 },
  { d: 'M 1480 1240 C 1830 800, 2180 330, 2540 -110', gs: 10, gd: 40, op: 0.18, w: 7 },
];
// labels are the studio's own step labels (tribs/appear timings are the demo's; last label f103 >= 15f before handoff)
const LABELS = [
  { trib: 0, t: 0.62, appear: 48, above: true }, { trib: 1, t: 0.58, appear: 56, above: false }, { trib: 2, t: 0.66, appear: 66, above: true },
  { trib: 3, t: 0.6, appear: 74, above: false }, { trib: 4, t: 0.68, appear: 84, above: true }, { trib: 5, t: 0.64, appear: 93, above: false }, { trib: 4, t: 0.86, appear: 103, above: true },
].map((l, i) => ({ ...l, text: `${i + 1}  ${ST.steps[i].label}` }));
const CONV = { x: 1850, y: trunkY(1850) };

const Landscape: React.FC = () => {
  const f = useCurrentFrame();
  const camX = f * 3.2;
  const zoom = interpolate(f, [0, LDUR - 1], [1, 1.06]);
  const trunkGrow = growth(f, 0, 38);
  const flowOffset = -f * 1.5;
  const flowIn = (e: number) => interpolate(f, [e, e + 20], [0, 1], clamp);
  const handoff = interpolate(f, [118, 160], [0, 0.4], clamp);
  const layer = (tx: number): React.CSSProperties => ({ position: 'absolute', left: 0, top: 0, width: WORLD_W, height: H, transform: `translateX(${tx}px)` });
  const dash = (g: number) => ({ pathLength: 1, strokeDasharray: 1, strokeDashoffset: 1 - g });
  return (
    <AbsoluteFill style={{ backgroundColor: BRAND.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: '50% 50%' }}>
        <AbsoluteFill style={{ background: 'radial-gradient(120% 90% at 62% 45%, #0b1017 0%, #06080c 55%, #05070b 100%)' }} />
        <div style={layer(-camX * 0.6)}>
          <svg width={WORLD_W} height={H} style={{ position: 'absolute' }}>
            {FAR.map((l, i) => {
              const g = growth(f, l.gs, l.gd);
              return (<g key={i}>
                <path d={`M ${l.p0.x} ${l.p0.y} C ${l.p1.x} ${l.p1.y}, ${l.p2.x} ${l.p2.y}, ${l.p3.x} ${l.p3.y}`} fill="none" stroke="#fff" strokeWidth={1.3} strokeLinecap="round" opacity={l.op} {...dash(g)} />
                {[0.28, 0.55, 0.82].map((t, j) => { const p = cubicAt(l.p0, l.p1, l.p2, l.p3, t); return <circle key={j} cx={p.x} cy={p.y} r={3} fill="#fff" opacity={t <= g ? l.op + 0.08 : 0} />; })}
              </g>);
            })}
          </svg>
        </div>
        <div style={layer(-camX)}>
          <svg width={WORLD_W} height={H} style={{ position: 'absolute' }}>
            <g style={{ filter: 'blur(3px)' }}>
              <path d={trunkPath} fill="none" stroke={LIME} strokeWidth={7} strokeLinecap="round" opacity={0.2} {...dash(trunkGrow)} />
              {MID.map((t, i) => <path key={i} d={tribPath(t)} fill="none" stroke="#fff" strokeWidth={5.5} strokeLinecap="round" opacity={t.opacity * 0.18} {...dash(growth(f, t.gs, t.gd))} />)}
            </g>
            <path d={trunkPath} fill="none" stroke={LIME} strokeWidth={2.8} strokeLinecap="round" opacity={0.85} {...dash(trunkGrow)} />
            {MID.map((t, i) => <path key={i} d={tribPath(t)} fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" opacity={t.opacity} {...dash(growth(f, t.gs, t.gd))} />)}
            <path d={trunkPath} fill="none" stroke={LIME} strokeWidth={2.8} strokeLinecap="round" opacity={0.3 * flowIn(38)} strokeDasharray="14 56" strokeDashoffset={flowOffset} />
            {MID.map((t, i) => <path key={`fl${i}`} d={tribPath(t)} fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" opacity={0.26 * flowIn(t.gs + t.gd)} strokeDasharray="14 56" strokeDashoffset={flowOffset} />)}
          </svg>
          {LABELS.map((l, i) => {
            const tr = MID[l.trib]; const base = cubicAt(tr.p0, tr.p1, tr.p2, tr.p3, l.t);
            const fade = interpolate(f, [l.appear, l.appear + 12], [0, 1], clamp);
            const drift = interpolate(f, [l.appear, LDUR - 1], [0, 6], clamp);
            const ah = cubicAt(tr.p0, tr.p1, tr.p2, tr.p3, Math.min(1, l.t + 0.02));
            const dl = Math.hypot(ah.x - base.x, ah.y - base.y) || 1;
            const px = base.x + ((ah.x - base.x) / dl) * drift, py = base.y + ((ah.y - base.y) / dl) * drift;
            return (<React.Fragment key={i}>
              <div style={{ position: 'absolute', left: px - 8, top: py - 8, width: 16, height: 16, background: LIME, opacity: fade * 0.95 }} />
              <span style={{ position: 'absolute', left: px + 16, top: py + (l.above ? -44 : 18), fontFamily: BRAND.font, fontWeight: 900, fontSize: 28, letterSpacing: 1, color: '#eef0f4', whiteSpace: 'nowrap', opacity: fade * 0.95 }}>{l.text}</span>
            </React.Fragment>);
          })}
          <div style={{ position: 'absolute', left: CONV.x - 420, top: CONV.y - 260, width: 840, height: 520, background: `radial-gradient(50% 50% at 50% 50%, ${LIME}99 0%, ${LIME}22 45%, ${LIME}00 72%)`, opacity: handoff, filter: 'blur(18px)' }} />
        </div>
        <div style={{ ...layer(-camX * 1.4), filter: 'blur(13px)' }}>
          <svg width={WORLD_W} height={H} style={{ position: 'absolute' }}>
            {NEAR.map((l, i) => <path key={i} d={l.d} fill="none" stroke="#fff" strokeWidth={l.w} strokeLinecap="round" opacity={l.op} {...dash(growth(f, l.gs, l.gd))} />)}
          </svg>
        </div>
        <AbsoluteFill style={{ background: 'radial-gradient(115% 95% at 50% 50%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.5) 100%)' }} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Open: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const out = interpolate(f, [120, 138], [1, 0], clamp); // landscape leaves (glow from the convergence point carries the eye)
  const flash = interpolate(f, [112, 128, 146], [0, 0.55, 0], clamp);
  const camAt = (ff: number): Cam => ({ z: interpolate(ff, [118, D], [0.96, 1.04]), cx: 720, cy: 450 });
  return (
    <AbsoluteFill style={{ background: BG }}>
      {f >= 112 ? <div style={{ opacity: interpolate(f, [118, 138], [0, 1], clamp) }}><CamView file={STEP(0).file} camAt={camAt} /></div> : null}
      <div style={{ position: 'absolute', inset: 0, opacity: out }}><Landscape /></div>
      <AbsoluteFill style={{ background: `radial-gradient(40% 40% at 90% 46%, ${LIME}, transparent 70%)`, opacity: flash }} />
      {f >= 118 ? <Pill n={1} /> : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 2/3. crash-zoom-punch
const crashCam = (mode: 'bounce' | 'impact', hit: number, target: Pt, base0: Pt) => (f: number): Cam => {
  const zPre = (ff: number) => interpolate(ff, [0, hit], [0.94, 1.0], clamp);
  const rs = hit - 6;
  const t0 = zPre(rs);
  const bez = Easing.bezier(0.55, 0, 0.7, 1);
  const z = mode === 'bounce'
    ? interpolate(f, [rs, hit, hit + 5], [t0, 2.0, 1.9], { ...clamp, easing: bez })
    : interpolate(f, [rs, hit], [t0, 1.9], { ...clamp, easing: bez });
  const base = f < rs ? zPre(f) : z;
  const cx = interpolate(f, [rs, hit], [base0.x, target.x], { ...clamp, easing: Easing.in(Easing.quad) });
  const cy = interpolate(f, [rs, hit], [base0.y, target.y], { ...clamp, easing: Easing.in(Easing.quad) });
  let sx = 0, sy = 0;
  if (mode === 'impact') { const s = f - hit; const env = s >= 0 ? 14 * Math.exp(-s / 1.8) : 0; sx = env * Math.sin(s * 3.3); sy = env * 0.7 * Math.sin(s * 4.1 + 0.9); }
  return { z: base, cx, cy, sx, sy };
};
const Crash: React.FC<{ n: number; mode: 'bounce' | 'impact'; hit: number; target: Pt; base?: Pt }> = ({ n, mode, hit, target, base = { x: 720, y: 450 } }) => {
  const f = useCurrentFrame();
  const camAt = crashCam(mode, hit, target, base);
  const blur = f >= hit - 7 && f <= (mode === 'bounce' ? hit + 1 : hit); // blur only wraps the punch; shake stays sharp
  return (<AbsoluteFill style={{ background: BG }}><CamView file={STEP(n - 1).file} camAt={camAt} blur={blur} /><Pill n={n} /></AbsoluteFill>);
};

// ---------------------------------------------------------------- 4. overhead A: tilt-reveal
const TiltReveal: React.FC<{ n: number; D: number }> = ({ n, D }) => {
  const f = useCurrentFrame();
  const HOLD = 25, MOVE = 43;
  const rotX = interpolate(f, [HOLD, HOLD + MOVE, HOLD + MOVE + 4, HOLD + MOVE + 8], [-80, 2.6, -0.9, 0], { easing: Easing.out(Easing.cubic), ...clamp });
  const p = interpolate(f, [HOLD, HOLD + MOVE], [0, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  const scale = interpolate(p, [0, 1], [3.2, 1]);
  const ty = interpolate(p, [0, 1], [200, 0]);
  const persp = interpolate(p, [0, 1], [600, 1200]);
  const perspY = interpolate(p, [0, 1], [5, 40]);
  // after the 69f of true stillness (f76+) a slow push settles onto the highlighted MOVEMENT control for legibility
  const q = interpolate(f, [104, D - 8], [0, 1], { easing: Easing.inOut(Easing.cubic), ...clamp });
  const S = 1.6, Px = 96 + 446 * 1.2, Py = 425 * 1.2;
  const s2 = 1 + (S - 1) * q;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, perspective: persp, perspectiveOrigin: `50% ${perspY}%` }}>
        <div style={{ width: 1920, height: 1080, transformOrigin: '50% 0%', transform: `translateY(${ty}px) scale(${scale}) rotateX(${rotX}deg)`, background: BRAND.bg }}>
          <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${q * (960 - Px * S)}px, ${q * (540 - Py * S)}px) scale(${s2})` }}>
            <div style={{ position: 'absolute', left: 96, top: 0, zoom: 1.2, ...frameStyle(14) }}><GuideImg studio={ID} file={STEP(n - 1).file} /></div>
          </div>
        </div>
      </div>
      <Pill n={n} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 5. overhead B: tabletop-drop
const CARD_W = 972, CARD_H = 607.5, PITCH = 1100;
const Tabletop: React.FC<{ n: number }> = ({ n }) => {
  const f0 = useCurrentFrame();
  const f = Math.max(0, f0 - 14); // 14f settle hold, then the demo timeline (pan 0-55, drop 55-85, all done f93)
  const PAN_END = 55, DROP_END = 85;
  const panX = interpolate(f, [0, PAN_END], [700, -650], { easing: Easing.inOut(Easing.cubic), ...clamp });
  const drop = interpolate(f, [PAN_END, DROP_END], [0, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  const rotX = interpolate(f, [PAN_END, DROP_END, DROP_END + 4, DROP_END + 8], [62, -1.8, 0.6, 0], { easing: Easing.out(Easing.cubic), ...clamp });
  const scale = interpolate(f, [PAN_END, DROP_END, DROP_END + 7], [1, 2.04, 2.0], { easing: Easing.out(Easing.cubic), ...clamp });
  const tx = f <= PAN_END ? panX : interpolate(drop, [0, 1], [panX, 0]);
  const Card: React.FC<{ x: number; file: string }> = ({ x, file }) => (
    <div style={{ position: 'absolute', left: x - CARD_W / 2, top: -CARD_H / 2, width: CARD_W, height: CARD_H, borderRadius: 14, overflow: 'hidden', boxShadow: `0 0 0 3px ${LIME}, 0 24px 60px rgba(0,0,0,.7)`, backfaceVisibility: 'hidden', transform: 'translateZ(4px)' }}>
      <GuideImg studio={ID} file={file} style={{ width: CARD_W, height: CARD_H }} />
    </div>
  );
  const grid = `repeating-linear-gradient(90deg, ${LIME}26 0px, ${LIME}26 2px, transparent 2px, transparent 160px), repeating-linear-gradient(0deg, ${LIME}26 0px, ${LIME}26 2px, transparent 2px, transparent 160px)`;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, perspective: 1600, perspectiveOrigin: '50% 42%' }}>
        <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, transformStyle: 'preserve-3d', transform: `translateX(${tx}px) rotateX(${rotX}deg) scale(${scale})` }}>
          <div style={{ position: 'absolute', left: -2800, top: -760, width: 5600, height: 1520, background: '#080b11', backgroundImage: grid, backfaceVisibility: 'hidden' }} />
          <Card x={-PITCH} file={STEP(n - 2).file} />
          <Card x={0} file={STEP(n - 1).file} />
          <Card x={PITCH} file={STEP(n).file} />
        </div>
      </div>
      <Pill n={n} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 6. tension D: pull-back-isolation (siblings = the other real step screenshots)
const SIB_FILES = [0, 2, 3, 4, 6].map((i) => ST.steps[i].file);
const SIB_POS = [{ dx: -1560, dy: -980 }, { dx: 1560, dy: -980 }, { dx: -1560, dy: 40 }, { dx: 1560, dy: 40 }, { dx: 0, dy: 980 }].map((s) => ({ ...s, dist: Math.hypot(s.dx, s.dy) }));
const RANK = SIB_POS.map((_, i) => i).sort((a, b) => SIB_POS[a].dist - SIB_POS[b].dist);
const FADE_START = RANK.reduce<number[]>((acc, idx, r) => { acc[idx] = 30 + r * 8; return acc; }, []);
const PullBack: React.FC<{ n: number }> = ({ n }) => {
  const f = useCurrentFrame();
  const scale = interpolate(f, [0, 110], [2.2, 0.62], { easing: Easing.out(Easing.cubic), ...clamp });
  const bgT = interpolate(f, [60, 110], [0, 1], { easing: Easing.inOut(Easing.quad), ...clamp });
  const glow = interpolate(f, [60, 100], [0, 0.55], clamp);
  const c = (a: number, b: number) => Math.round(a + (b - a) * bgT);
  return (
    <AbsoluteFill style={{ background: `rgb(${c(34, 5)},${c(40, 7)},${c(50, 11)})`, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${scale})`, transformOrigin: '960px 540px' }}>
        {SIB_POS.map((s, i) => {
          const t0 = FADE_START[i];
          const op = interpolate(f, [t0, t0 + 16], [1, 0], { easing: Easing.out(Easing.quad), ...clamp });
          const br = interpolate(f, [t0, t0 + 16], [1, 0.3], clamp);
          return (<div key={i} style={{ position: 'absolute', left: 960 + s.dx - 720, top: 540 + s.dy - 450, width: 1440, height: 900, opacity: op, filter: `brightness(${br})`, borderRadius: 18, overflow: 'hidden' }}><GuideImg studio={ID} file={SIB_FILES[i]} /></div>);
        })}
        <div style={{ position: 'absolute', left: 960 - 720, top: 540 - 450, width: 1440, height: 900, borderRadius: 18, boxShadow: `0 0 0 3px ${LIME}, 0 0 90px rgba(217,255,0,${glow}), 0 0 200px rgba(217,255,0,${glow * 0.5})` }}>
          <div style={{ borderRadius: 18, overflow: 'hidden' }}><GuideImg studio={ID} file={STEP(n - 1).file} /></div>
        </div>
      </div>
      <Pill n={n} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 7. result: speed-ramp-freeze on one rail
const RW = 780, RH = 400, GAP = 80;
type RailCard = { kind: 'crop'; v: 'A' | 'B' } | { kind: 'clip'; name: string; start: number; which: 'A' | 'B' } | { kind: 'full' };
const RAIL: RailCard[] = [
  { kind: 'crop', v: 'A' }, { kind: 'crop', v: 'B' }, { kind: 'crop', v: 'A' }, { kind: 'clip', name: ST.results[0], start: 8, which: 'A' },
  { kind: 'crop', v: 'B' }, { kind: 'crop', v: 'A' }, { kind: 'clip', name: ST.results[1], start: 90, which: 'B' }, { kind: 'crop', v: 'B' }, { kind: 'full' },
];
const widths = RAIL.map((c) => (c.kind === 'full' ? 1152 : c.kind === 'clip' ? 711 : c.v === 'B' ? 1100 : RW));
const heights = RAIL.map((c) => (c.kind === 'full' ? 720 : c.kind === 'clip' ? 400 : c.v === 'B' ? 300 : RH));
const centers: number[] = []; { let x = 0; widths.forEach((w, i) => { centers.push(x + w / 2); x += w + GAP; }); }
const K3 = 3, K6 = 6, K8 = 8;
const SLOW = 112;
const CAM_KEYS = [0, 40, 85, 125, 175, 221]; // fast 0-40, slow window 40-85 (ratio >= 10x), fast 85-125, freeze 125-175, thaw 175-221 (lands, still 15f)
const CAM_VALS = [centers[0], centers[K3] - SLOW, centers[K3] + SLOW, centers[K6], centers[K6], centers[K8] + 230];
const camX = (f: number) => (f < 175 ? interpolate(f, CAM_KEYS.slice(0, 5), CAM_VALS.slice(0, 5), clamp) : interpolate(f, [175, 221], [CAM_VALS[4], CAM_VALS[5]], { ...clamp, easing: Easing.bezier(0.4, 0, 0.2, 1) }));
const teB = (f: number) => (f < 125 ? f : f < 175 ? 125 : 125 + (f - 175)); // source clock: freeze holds clip B

const Crop: React.FC<{ v: 'A' | 'B'; w: number; h: number }> = ({ v, w, h }) => {
  const s = v === 'A' ? 1.0 : 0.82, ox = v === 'A' ? 70 : 190, oy = v === 'A' ? 50 : 330;
  return (<div style={{ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 18 }}>
    <div style={{ position: 'absolute', left: -ox * s, top: -oy * s }}><div style={{ zoom: s }}><GuideImg studio={ID} file={STEP(6).file} /></div></div>
  </div>);
};

const Result: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const rough = `rough-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const hb = `hb-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const cam = camX(f);
  const speed = Math.abs(camX(f + 0.5) - camX(f - 0.5));
  const sd = Math.min(16, speed * 0.22); // blur follows the speed switch: fast = streaked, slow window and freeze = bare
  const ff = Math.min(f, 221);
  const chips = seg(f, 203, 221, E.outCubic);
  const markDraw = interpolate(f, [130, 138], [0, 1], clamp);
  const arrowDraw = interpolate(f, [138, 144], [0, 1], clamp);
  const markFade = interpolate(f, [171, 179], [1, 0], clamp);
  const sxB = 960 + centers[K6] - cam;
  const C = 2300;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <svg width={0} height={0} style={{ position: 'absolute' }}><defs><filter id={hb} x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation={`${sd} 0`} /></filter></defs></svg>
      <div style={{ position: 'absolute', inset: 0, filter: sd > 0.4 ? `url(#${hb})` : undefined }}>
        {RAIL.map((c, k) => {
          const x = 960 + centers[k] - cam - widths[k] / 2;
          if (x > 1980 || x + widths[k] < -60) return null;
          const target = c.kind !== 'crop';
          const dim = c.kind === 'full' ? 1 : 1 - seg(f, 200, 214, E.outCubic);
          if (dim <= 0) return null;
          return (
            <div key={k} style={{ position: 'absolute', left: x, top: 540 - heights[k] / 2 - (c.kind === 'full' ? 0 : 0), width: widths[k], height: heights[k], opacity: dim, borderRadius: 18, overflow: 'hidden', boxShadow: target ? `0 0 0 3px ${LIME}, 0 0 50px ${LIME}44` : '0 0 0 2px rgba(217,255,0,.25), 0 10px 30px rgba(0,0,0,.5)' }}>
              {c.kind === 'crop' ? <Crop v={c.v} w={widths[k]} h={heights[k]} /> : null}
              {c.kind === 'full' ? <div style={{ zoom: 0.8 }}><GuideImg studio={ID} file={STEP(6).file} /></div> : null}
              {c.kind === 'clip' ? (
                <Sequence from={c.start} layout="none"><Freeze frame={Math.min(148, Math.max(0, (c.which === 'B' ? teB(f) : f) - c.start))}><ResultClip name={c.name} style={{ position: 'absolute', inset: 0, width: widths[k], height: heights[k] }} /></Freeze></Sequence>
              ) : null}
            </div>
          );
        })}
      </div>
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: markFade }}>
        <defs><filter id={rough}><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves={2} seed={7} result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale={7} /></filter></defs>
        <ellipse cx={sxB} cy={540} rx={470} ry={290} fill="none" stroke={LIME} strokeWidth={9} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - markDraw)} transform={`rotate(-5 ${sxB} 540)`} filter={`url(#${rough})`} />
        <path d={`M ${sxB + 640} 190 Q ${sxB + 520} 250 ${sxB + 440} 330`} fill="none" stroke={LIME} strokeWidth={9} strokeLinecap="round" strokeDasharray={420} strokeDashoffset={420 * (1 - arrowDraw)} filter={`url(#${rough})`} />
      </svg>
      {chips > 0 ? ([0, 1] as const).map((i) => (
        <div key={i} style={{ position: 'absolute', left: 1360, top: 170 + i * 380, width: 480, height: 270, opacity: chips, transform: `translateY(${(1 - chips) * 30}px) scale(${0.92 + 0.08 * chips})`, borderRadius: 18, overflow: 'hidden', boxShadow: `0 0 0 3px ${LIME}, 0 0 50px ${LIME}55` }}>
          <Sequence from={i === 0 ? 190 : 0} layout="none"><Freeze frame={Math.min(148, i === 0 ? Math.max(0, f - 190) : Math.max(0, teB(ff) - 90))}><ResultClip name={ST.results[i]} style={{ position: 'absolute', inset: 0, width: 480, height: 270 }} /></Freeze></Sequence>
        </div>
      )) : null}
      <Pill n={7} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- close: grain-dissolve (demo 60f timeline kept, clean hold before, still hold after)
const BX = 80, BY = 148, BW = 480, BH = 62;
const HATCH: number[] = []; for (let x = BX - BH; x < BX + BW; x += 34) HATCH.push(x);
const Handle: React.FC<{ x: number; y: number }> = ({ x, y }) => (<g transform={`translate(${x - 5},${y - 5})`} fill="#cfd2d8"><rect width={5} height={5} /><rect x={5} y={5} width={5} height={5} /></g>);
const Corner: React.FC<{ x: number; y: number; sx: number; sy: number }> = ({ x, y, sx, sy }) => (<><path d={`M${x + 14 * sx} ${y}H${x}V${y + 14 * sy}`} fill="none" stroke="#3a3a40" strokeWidth={1.5} /><circle cx={x + 34 * sx} cy={y + 28 * sy} r={1.6} fill="#8b8d94" /></>);
const GRAIN_START = 40, GRAIN_DUR = 60;
const Close: React.FC = () => {
  const f = useCurrentFrame();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const t = Math.min(1, Math.max(0, (f - GRAIN_START) / (GRAIN_DUR - 1)));
  const burst = seg(t, 0.13, 0.28, E.outCubic), cond = seg(t, 0.60, 0.71, E.inOutCubic), lock = seg(t, 0.68, 0.90, E.outCubic), settle = seg(t, 0.88, 1, E.outCubic);
  const glow = burst * 0.3 + cond * 0.7 - settle * 0.45;
  const intro = seg(f, 0, 14, E.outCubic);
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <svg viewBox="0 0 640 360" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        <defs>
          <filter id={`gd${uid}`} x="-40%" y="-150%" width="180%" height="400%">
            <feTurbulence type="fractalNoise" baseFrequency={0.9 + burst * 0.4} numOctaves={2} seed={Math.floor(t * 46)} result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale={burst * 52 * (1 - lock)} xChannelSelector="R" yChannelSelector="G" result="d" />
            <feGaussianBlur in="d" stdDeviation={burst * 1.1 * (1 - lock)} />
          </filter>
          <clipPath id={`gc${uid}`}><rect x={BX} y={BY} width={BW} height={BH} /></clipPath>
        </defs>
        <g opacity={intro}>
          <Corner x={88} y={96} sx={1} sy={1} /><Corner x={552} y={96} sx={-1} sy={1} /><Corner x={88} y={264} sx={1} sy={-1} /><Corner x={552} y={264} sx={-1} sy={-1} />
          <line x1={52} y1={180} x2={76} y2={180} stroke="#4a4a50" strokeWidth={1.5} strokeDasharray="4 3" /><line x1={564} y1={180} x2={588} y2={180} stroke="#4a4a50" strokeWidth={1.5} strokeDasharray="4 3" />
        </g>
        <text x={320} y={130} textAnchor="middle" opacity={intro * (1 - burst)} style={{ fill: LIME, font: "900 16px Inter,system-ui,sans-serif", letterSpacing: '5px' }}>{ST.name.toUpperCase()}</text>
        <g opacity={burst * (1 - seg(t, 0.55, 0.64))}>
          <g clipPath={`url(#gc${uid})`}>{HATCH.map((x) => <line key={x} x1={x} y1={BY + BH} x2={x + BH} y2={BY} stroke="#2c2c31" strokeWidth={1} />)}</g>
          <rect x={BX} y={BY} width={BW} height={BH} fill="none" stroke="#55565c" strokeWidth={1} />
          <Handle x={BX} y={BY} /><Handle x={BX + BW} y={BY} /><Handle x={BX} y={BY + BH} /><Handle x={BX + BW} y={BY + BH} />
        </g>
        <g style={{ filter: `url(#gd${uid}) drop-shadow(0 0 ${4 + glow * 20}px rgba(217,255,0,${Math.max(0, glow) * 0.9}))` }}>
          <text x={320} y={190} textAnchor="middle" opacity={intro * (1 - cond)} style={{ fill: '#eceef2', font: "800 29px Inter,system-ui,sans-serif", letterSpacing: '1px' }}>Every creative tool, one place.</text>
          <text x={320} y={197} textAnchor="middle" opacity={cond} style={{ fill: LIME, font: "900 52px Inter,system-ui,sans-serif", letterSpacing: '2px' }}>smartvid.app</text>
        </g>
      </svg>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- items
const sfx = (at: number, src: string, vol: number, dur?: number) => ({ at, src, vol, dur });
export const CINEMA_ITEMS: StudioItem[] = [
  { id: 'open', beats: 14, render: (D) => <Open D={D} />, sfx: [sfx(0, 'riser-cine', 0.5, 120), sfx(118, 'transition-soft', 0.5)] },
  { id: 'step2-build-prompt', beats: 11, render: () => <Crash n={2} mode="bounce" hit={88} target={{ x: 505, y: 380 }} base={{ x: 720, y: 270 }} />, sfx: [sfx(86, 'impact-cine-big', 0.55), sfx(0, 'swoosh-quick', 0.35)] },
  { id: 'step3-camera-lens', beats: 11, render: () => <Crash n={3} mode="impact" hit={74} target={{ x: 720, y: 484 }} />, sfx: [sfx(72, 'hit-weak', 0.6)] },
  { id: 'step4-camera-movement', beats: 11, render: (D) => <TiltReveal n={4} D={D} />, sfx: [sfx(24, 'sweep-short', 0.45)] },
  { id: 'step5-film-look', beats: 11, render: () => <Tabletop n={5} />, sfx: [sfx(14, 'swoosh-quick', 0.4), sfx(68, 'air-woosh-quick', 0.45)] },
  { id: 'step6-start-end-frame', beats: 11, render: () => <PullBack n={6} />, sfx: [sfx(28, 'riser-cine', 0.35, 70)] },
  { id: 'step7-result', beats: 16, render: (D) => <Result D={D} />, sfx: [sfx(0, 'sweep-fast', 0.4), sfx(125, 'click-camera', 0.5), sfx(203, 'sparkle', 0.4)] },
  { id: 'close', beats: 10, render: () => <Close />, sfx: [sfx(76, 'hit-weak', 0.45), sfx(46, 'sparkle-touch', 0.3)] },
];
export const CINEMA_BEATS = CINEMA_ITEMS.reduce((a, i) => a + i.beats, 0);
