// Process chapters of the Image to Video reel.
// element-body-moves (fresh): A axial-stretch (x and y axes) + B contact-shadow-lift on real crops.
// overhead-camera-moves (reused, new form): tabletop-drop over a mirrored pan of three crops of one page (A tilt-reveal on a re-composed crop sheet).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { Crop, FILE, LIME, BG, Pill, R, Rect, clamp } from './common';

// ------------------------------------------------------------------ desk surface (gives the contact shadows something to fall on)
const Desk: React.FC<{ top: number; bottom: number }> = ({ top, bottom }) => (
  <div style={{ position: 'absolute', left: 48, right: 48, top, bottom, borderRadius: 44, background: 'linear-gradient(180deg,#1a2130 0%,#131925 100%)', boxShadow: `0 0 0 2px ${LIME}22, inset 0 2px 0 rgba(255,255,255,.05)` }} />
);

// ------------------------------------------------------------------ A: axial-stretch (demo AxialStretch.tsx, params kept: FLIGHT 36, STAGGER, VEL 2..140 px/f, stretch 2.2 / 0.72, landing squash 8f)
const FLIGHT = 36, SQUASH = 8, VEL_MIN = 2, VEL_REF = 140, STRETCH = 1.2, SQUISH = 0.28;
const flightEase = Easing.inOut(Easing.poly(4));
type Item = { w: number; h: number; x: number; y: number; node: React.ReactNode };
const AxialFly: React.FC<{ items: Item[]; axis: 'x' | 'y'; first?: number; stagger: number; from?: number; slots?: boolean; sfx?: boolean }> = ({ items, axis, first = 10, stagger, from, slots = true }) => {
  const f = useCurrentFrame();
  const start0 = from ?? (axis === 'x' ? 1980 : 1180);
  return (
    <>
      {slots && items.map((it, i) => <div key={'s' + i} style={{ position: 'absolute', left: it.x, top: it.y, width: it.w, height: it.h, border: `2px dashed ${LIME}55`, borderRadius: 16, boxSizing: 'border-box' }} />)}
      {items.map((it, i) => {
        const st = first + i * stagger;
        const tgt = axis === 'x' ? it.x : it.y;
        const pos = (ff: number) => interpolate(ff, [st, st + FLIGHT], [start0, tgt], { easing: flightEase, ...clamp });
        const p = pos(f);
        const v = Math.abs(p - pos(f - 1)); // position differential, never the easing progress
        const s = Math.min(Math.max((v - VEL_MIN) / (VEL_REF - VEL_MIN), 0), 1);
        const land = st + FLIGHT;
        const sqA = interpolate(f, [land, land + SQUASH / 2, land + SQUASH], [1, 0.85, 1], { easing: Easing.out(Easing.cubic), ...clamp });
        const sqB = interpolate(f, [land, land + SQUASH / 2, land + SQUASH], [1, 1.1, 1], { easing: Easing.out(Easing.cubic), ...clamp });
        const along = (1 + STRETCH * s) * sqA, across = (1 - SQUISH * s) * sqB;
        const vis = f >= st - 1 ? 1 : 0;
        const style: React.CSSProperties = axis === 'x'
          ? { left: 0, top: it.y, transform: `translateX(${p}px) scaleX(${along}) scaleY(${across})`, transformOrigin: '100% 50%' }
          : { left: it.x, top: 0, transform: `translateY(${p}px) scaleY(${along}) scaleX(${across})`, transformOrigin: '50% 100%' };
        return <div key={i} style={{ position: 'absolute', width: it.w, height: it.h, opacity: vis, ...style }}>{it.node}</div>;
      })}
    </>
  );
};

// ------------------------------------------------------------------ B: contact-shadow-lift (demo ContactShadowLift.tsx, params kept: -28px, 1.08, 10f out-cubic up, hover to 28, in-cubic down to 36, 0.99 pinch, 43f)
const outCubic = Easing.out(Easing.cubic), inCubic = Easing.in(Easing.cubic);
export const liftMotion = (t: number) => {
  const y = interpolate(t, [0, 10], [0, -28], { easing: outCubic, ...clamp }) + interpolate(t, [28, 36], [0, 28], { easing: inCubic, ...clamp });
  let s: number;
  if (t < 28) s = interpolate(t, [0, 10], [1, 1.08], { easing: outCubic, ...clamp });
  else if (t < 38) s = interpolate(t, [28, 36], [1.08, 0.99], { easing: inCubic, ...clamp });
  else s = interpolate(t, [38, 43], [0.99, 1], { easing: outCubic, ...clamp });
  const lift = interpolate(t, [0, 10], [0, 1], { easing: outCubic, ...clamp }) - interpolate(t, [28, 36], [0, 1], { easing: inCubic, ...clamp });
  return { y, s, lift };
};
const Shadow: React.FC<{ left: number; bottom: number; w: number; lift: number }> = ({ left, bottom, w, lift }) => {
  const sw = w * 0.88, sh = 50;
  return <div style={{ position: 'absolute', left: left + (w - sw) / 2, top: bottom - sh / 2 - 4, width: sw, height: sh, borderRadius: '50%', background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.5) 42%, rgba(0,0,0,0) 72%)', transform: `scale(${1 + 0.72 * lift})`, opacity: 0.55 - 0.37 * lift }} />;
};
type LiftItem = { file: string; r: Rect; z: number; x: number; bottom: number; start: number | null; rim?: boolean };

// ------------------------------------------------------------------ chapters
const Shell: React.FC<{ n: number; children: React.ReactNode }> = ({ n, children }) => <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>{children}<Pill n={n} /></AbsoluteFill>;

/** step 1 (overview): three feature cards stretch in from the right edge */
export const FeatureFly: React.FC = () => {
  const W = 388, H = 218, GAP = 56, L0 = (1920 - (3 * W + 2 * GAP)) / 2, Y = 380;
  const rs = [R.card1, R.card3, R.card4];
  return (
    <Shell n={1}>
      <AxialFly axis="x" stagger={12} items={rs.map((r, i) => ({ w: W, h: H, x: L0 + i * (W + GAP), y: Y, node: <Crop file={FILE(1)} r={[r[0], r[1], 227.6, 128]} z={1.705} /> }))} />
    </Shell>
  );
};

/** step 1 (overview), second chapter: overhead tabletop-drop over three crops of the page; pan mirrored (-700 -> +650), dark lime-grid floor */
export const Tabletop: React.FC = () => {
  const f0 = useCurrentFrame();
  const f = Math.max(0, f0 - 10);
  const CARD_W = 996, CARD_H = 560, PITCH = 1136, PAN_END = 55, DROP_END = 85;
  const panX = interpolate(f, [0, PAN_END], [-700, 650], { easing: Easing.inOut(Easing.cubic), ...clamp });
  const drop = interpolate(f, [PAN_END, DROP_END], [0, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  const rotX = interpolate(f, [PAN_END, DROP_END, DROP_END + 4, DROP_END + 8], [62, -1.8, 0.6, 0], { easing: Easing.out(Easing.cubic), ...clamp });
  const scale = interpolate(f, [PAN_END, DROP_END, DROP_END + 7], [1, 2.04, 2.0], { easing: Easing.out(Easing.cubic), ...clamp });
  const tx = f <= PAN_END ? panX : interpolate(drop, [0, 1], [panX, 0]);
  const grid = `repeating-linear-gradient(90deg, ${LIME}1f 0px, ${LIME}1f 2px, transparent 2px, transparent 160px), repeating-linear-gradient(0deg, ${LIME}1f 0px, ${LIME}1f 2px, transparent 2px, transparent 160px)`;
  const Card: React.FC<{ x: number; x0: number }> = ({ x, x0 }) => (
    <div style={{ position: 'absolute', left: x - CARD_W / 2, top: -CARD_H / 2, width: CARD_W, height: CARD_H, borderRadius: 14, overflow: 'hidden', boxShadow: `0 0 0 3px ${LIME}, 0 24px 60px rgba(0,0,0,.7)`, backfaceVisibility: 'hidden', transform: 'translateZ(4px)' }}>
      <Crop file={FILE(1)} r={[x0, 36, 1008, 567]} z={CARD_W / 1008} round={0} rim={false} />
    </div>
  );
  return (
    <Shell n={1}>
      <div style={{ position: 'absolute', inset: 0, perspective: 1600, perspectiveOrigin: '50% 42%' }}>
        <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, transformStyle: 'preserve-3d', transform: `translateX(${tx}px) rotateX(${rotX}deg) scale(${scale})` }}>
          <div style={{ position: 'absolute', left: -2800, top: -760, width: 5600, height: 1520, background: '#080b11', backgroundImage: grid, backfaceVisibility: 'hidden' }} />
          <Card x={-PITCH} x0={0} />
          <Card x={0} x0={240} />
          <Card x={PITCH} x0={432} />
        </div>
      </div>
    </Shell>
  );
};

const LiftScene: React.FC<{ n: number; items: LiftItem[]; deskTop: number; deskBottom: number }> = ({ n, items, deskTop, deskBottom }) => {
  const f = useCurrentFrame();
  return (
    <Shell n={n}>
      <Desk top={deskTop} bottom={deskBottom} />
      {items.map((it, i) => {
        const w = it.r[2] * it.z, h = it.r[3] * it.z;
        const m = it.start === null ? { y: 0, s: 1, lift: 0 } : liftMotion(f - it.start);
        return (
          <React.Fragment key={i}>
            <Shadow left={it.x} bottom={it.bottom} w={w} lift={m.lift} />
            <div style={{ position: 'absolute', left: it.x, top: it.bottom - h, transform: `translateY(${m.y}px) scale(${m.s})`, transformOrigin: '50% 100%' }}>
              <Crop file={FILE(n)} r={it.r} z={it.z} rim={it.rim ?? true} />
            </div>
          </React.Fragment>
        );
      })}
    </Shell>
  );
};

/** step 2: three real crops stand on a desk; the heading, then the highlighted control, are lifted off it one at a time */
export const ControlLift: React.FC = () => {
  const items: LiftItem[] = [
    { file: '', r: [265, 320, 400, 80], z: 1.4, x: 108, bottom: 650, start: 2 },
    { file: '', r: [955, 318, 285, 84], z: 1.85, x: 108 + 560 + 60, bottom: 650, start: 46 },
    { file: '', r: [533, 80, 276, 176], z: 1.8, x: 108 + 560 + 60 + 527 + 60, bottom: 650, start: null },
  ];
  return <LiftScene n={2} items={items} deskTop={290} deskBottom={330} />;
};

/** step 2, second chapter: two wide strips fly up from below (vertical axis: scaleY stretch, origin bottom edge) */
export const StripFly: React.FC = () => {
  const a: Rect = [252, 80, 1012, 176], b: Rect = [242, 304, 1022, 276];
  const wa = a[2] * 1.6, ha = a[3] * 1.6, wb = b[2] * 1.5, hb = b[3] * 1.5;
  return (
    <Shell n={2}>
      <AxialFly axis="y" stagger={12} items={[
        { w: wa, h: ha, x: (1920 - wa) / 2, y: 70, node: <Crop file={FILE(2)} r={a} z={1.6} /> },
        { w: wb, h: hb, x: (1920 - wb) / 2, y: 70 + ha + 40, node: <Crop file={FILE(2)} r={b} z={1.5} /> },
      ]} />
    </Shell>
  );
};

/** step 3: tilt-reveal (A) of a re-composed sheet that holds the highlighted Example Animations panel */
export const PanelTilt: React.FC = () => {
  const f = useCurrentFrame();
  const HOLD = 25, MOVE = 43;
  const rotX = interpolate(f, [HOLD, HOLD + MOVE, HOLD + MOVE + 4, HOLD + MOVE + 8], [-80, 2.6, -0.9, 0], { easing: Easing.out(Easing.cubic), ...clamp });
  const p = interpolate(f, [HOLD, HOLD + MOVE], [0, 1], { easing: Easing.out(Easing.cubic), ...clamp });
  const scale = interpolate(p, [0, 1], [3.2, 1]);
  const ty = interpolate(p, [0, 1], [200, 0]);
  const persp = interpolate(p, [0, 1], [600, 1200]);
  const perspY = interpolate(p, [0, 1], [5, 40]);
  return (
    <Shell n={3}>
      <div style={{ position: 'absolute', inset: 0, perspective: persp, perspectiveOrigin: `50% ${perspY}%` }}>
        <div style={{ width: 1920, height: 1080, transformOrigin: '50% 0%', transform: `translateY(${ty}px) scale(${scale}) rotateX(${rotX}deg)`, display: 'grid', placeItems: 'center', paddingBottom: 60, boxSizing: 'border-box' }}>
          <Crop file={FILE(3)} r={[232, 272, 1044, 412]} z={1.7} round={22} />
        </div>
      </div>
    </Shell>
  );
};

/** step 3, second chapter: the five prompt cards stretch in (A), then one is named and lifted off the desk (B) */
export const PromptCards: React.FC = () => {
  const f = useCurrentFrame();
  const Z = 1.7, W = 307 * Z, H = 115 * Z, GAP = 40;
  const rects: Rect[] = [[276, 392, 307, 115], [600, 392, 307, 115], [924, 392, 307, 115], [276, 524, 307, 115], [600, 524, 307, 115]];
  const L1 = (1920 - (3 * W + 2 * GAP)) / 2, L2 = (1920 - (2 * W + GAP)) / 2;
  const pos = [[L1, 250], [L1 + W + GAP, 250], [L1 + 2 * (W + GAP), 250], [L2, 250 + H + GAP], [L2 + W + GAP, 250 + H + GAP]];
  const STAGGER = 8, FIRST = 10, LIFT_AT = 90, LIFTED = 1;
  const m = liftMotion(f - LIFT_AT);
  const [lx, ly] = pos[LIFTED];
  const landed = f >= FIRST + LIFTED * STAGGER + FLIGHT + SQUASH;
  return (
    <Shell n={3}>
      <Desk top={190} bottom={190} />
      {landed && <Shadow left={lx} bottom={ly + H} w={W} lift={m.lift} />}
      <AxialFly axis="x" stagger={STAGGER} slots={false} items={rects.map((r, i) => ({
        w: W, h: H, x: pos[i][0], y: pos[i][1],
        node: <div style={i === LIFTED && landed ? { transform: `translateY(${m.y}px) scale(${m.s})`, transformOrigin: '50% 100%' } : undefined}><Crop file={FILE(3)} r={r} z={Z} round={16} /></div>,
      }))} />
    </Shell>
  );
};

/** step 4: header strip, then the lime-framed card row, each lifted off the desk in turn */
export const RowLift: React.FC = () => {
  const items: LiftItem[] = [
    { file: '', r: [268, 325, 972, 70], z: 1.7, x: (1920 - 972 * 1.7) / 2, bottom: 311 + 119, start: 2 },
    { file: '', r: [268, 396, 972, 164], z: 1.7, x: (1920 - 972 * 1.7) / 2, bottom: 311 + 119 + 60 + 279, start: 46 },
  ];
  return <LiftScene n={4} items={items} deskTop={250} deskBottom={200} />;
};

/** step 4, second chapter: the whole highlighted screenshot stretches in as one card */
export const WholeFly: React.FC = () => {
  const Z = 1.15, W = 1440 * Z, H = 900 * Z;
  return (
    <Shell n={4}>
      <AxialFly axis="x" first={8} stagger={0} slots={false} items={[{ w: W, h: H, x: (1920 - W) / 2, y: (1080 - H) / 2 - 10, node: <Crop file={FILE(4)} r={[0, 0, 1440, 900]} z={Z} round={20} /> }]} />
    </Shell>
  );
};
