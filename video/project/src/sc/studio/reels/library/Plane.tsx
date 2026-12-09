// paper-plane-messenger (transition/camera), 2.5D. Window A = this chapter's step screenshot, window B = the next step screenshot.
// Kept from the demo: the world-space camera `screen = 960 + (world - cam) * zoom * depth`; cam centre A -> follows the plane -> B;
// zoom base -> far -> take-over with zBase == zTake at TAKEOVER[0] (no jump); plane = cubic bezier (A control -> high arc -> low arc ->
// B door), yaw = atan2 of bez(t) vs bez(t+0.012); fly eased Easing.bezier(.45,.05,.25,1) over 70f; mid-flight scale x1.7 (0.25..0.75) and
// 1.1 on landing; plane pop-in Easing.back(1.6); 16 props in depth layers 0.45 / 0.75 / 1.3 (far blur 3, near blur 8, sine float, seeded);
// takeover fades props + plane; click pulse at f12; timeline 150f: click 12, zoom-out 16-42, fly 34-104, takeover 112-146.
// Changed: our windows are 1440x900 screenshots (demo 760x500), so world distances and prop sizes are x1.9 and the zoom triple is
// 1.2 (page fills the frame, as every settled state) -> 0.48 (same A:far ratio as the demo 1.55 -> 0.62) -> 1.2 (B fills the frame).
// The "send button pulse" becomes a lime ripple at the plane's take-off point (no UI is redrawn). Dark skin, lime/white fold faces.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { rand } from '../../../Motion';
import { BG, LIME, Pill, Shot, clamp01, stepOf } from './common';

const K = 1.9;
const WIN_W = 1440, WIN_H = 900;
const CLICK = 12, ZOOM_OUT = [16, 42] as const, FLY = [34, 104] as const, TAKEOVER = [112, 146] as const;
const Z_NEAR = 1.2, Z_FAR = 0.48;

export type PlaneCfg = {
  a: number; b: number; // step indices of window A and B
  from: [number, number]; // take-off point on A, css px of the screenshot (the highlighted control)
  startCenter?: [number, number]; startZoom?: number; // camera start (default: A centred, zoom 1.2)
  endCenter?: [number, number]; endZoom?: number; // takeover end on B (default: B centred, zoom 1.2)
  pillBAt?: number | null; // frame the next step's pill appears (default 128); null = no B pill (last chapter keeps its own)
};

const AX = 0, AY = 0, BX = 2680 * K, BY = 40 * K;
type Prop = { x: number; y: number; size: number; ring: boolean; depth: number; drift: number };
const PROPS: Prop[] = (() => {
  const out: Prop[] = [];
  const depths = [0.45, 0.75, 1.3];
  for (let i = 0; i < 16; i++) {
    const depth = depths[i % 3];
    const r = (n: number) => rand(i * 7.13 + n * 3.7 + 42);
    out.push({
      x: (-20 + r(1) * 2800 - 0) * K, y: (-710 + r(2) * 1350) * K,
      size: (depth < 0.6 ? 60 + r(3) * 70 : depth < 1 ? 110 + r(3) * 100 : 220 + r(3) * 160) * K,
      ring: r(4) > 0.45, depth, drift: r(5) * Math.PI * 2,
    });
  }
  return out;
})();

const Plane: React.FC<{ x: number; y: number; angle: number; scale: number; opacity: number }> = ({ x, y, angle, scale, opacity }) => {
  const PK = 1.5;
  return (
    <svg width={180 * PK} height={110 * PK} viewBox="0 0 180 110" style={{ position: 'absolute', left: x - 90 * PK, top: y - 55 * PK, transform: `rotate(${angle}deg) scale(${scale})`, overflow: 'visible', opacity, filter: `drop-shadow(0 0 18px ${LIME}88)` }}>
      <polygon points="176,30 6,4 62,66" fill="#ffffff" stroke="#8f9a52" strokeWidth={3} />
      <polygon points="176,30 62,66 78,102" fill="#a9c400" stroke="#6f7f1c" strokeWidth={3} />
      <polygon points="176,30 6,4 50,44" fill={LIME} stroke="#8f9a52" strokeWidth={2} />
    </svg>
  );
};

export const Plane2D: React.FC<{ cfg: PlaneCfg; pillA?: boolean }> = ({ cfg }) => {
  const f = useCurrentFrame();
  const sc = cfg.startCenter ?? [WIN_W / 2, WIN_H / 2];
  const z0 = cfg.startZoom ?? Z_NEAR;
  const ec = cfg.endCenter ?? [WIN_W / 2, WIN_H / 2];
  const zEnd = cfg.endZoom ?? Z_NEAR;
  const SX = AX - WIN_W / 2 + sc[0], SY = AY - WIN_H / 2 + sc[1];
  const EX = BX - WIN_W / 2 + ec[0], EY = BY - WIN_H / 2 + ec[1];
  const P0 = { x: AX - WIN_W / 2 + cfg.from[0], y: AY - WIN_H / 2 + cfg.from[1] };
  const P1 = { x: (1250 - 520) * K, y: (-80 - 560) * K };
  const P2 = { x: (2500 - 520) * K, y: (300 - 560) * K };
  const P3 = { x: BX - WIN_W / 2 - 190, y: BY + 38 };
  const bez = (t: number) => {
    const u = 1 - t;
    return {
      x: u * u * u * P0.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * P3.x,
      y: u * u * u * P0.y + 3 * u * u * t * P1.y + 3 * u * t * t * P2.y + t * t * t * P3.y,
    };
  };
  const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  const tFly = interpolate(f, [FLY[0], FLY[1]], [0, 1], { ...cl, easing: Easing.bezier(0.45, 0.05, 0.25, 1) });
  const pos = bez(tFly), posN = bez(Math.min(tFly + 0.012, 1));
  const angle = Math.atan2(posN.y - pos.y, posN.x - pos.x) * (180 / Math.PI);

  const zoomOutP = interpolate(f, [ZOOM_OUT[0], ZOOM_OUT[1]], [0, 1], { ...cl, easing: Easing.inOut(Easing.cubic) });
  const takeP = interpolate(f, [TAKEOVER[0], TAKEOVER[1]], [0, 1], { ...cl, easing: Easing.inOut(Easing.cubic) });
  const followW = interpolate(f, [ZOOM_OUT[0], ZOOM_OUT[1]], [0, 1], cl);
  let cx = SX + (pos.x - SX) * followW;
  let cy = SY + (Math.max(pos.y, AY - 410 * K) - SY) * followW;
  cx = cx * (1 - takeP) + EX * takeP;
  cy = cy * (1 - takeP) + EY * takeP;
  const zBase = z0 + (Z_FAR - z0) * zoomOutP;
  const zTake = Z_FAR + (zEnd - Z_FAR) * takeP;
  const z = f < TAKEOVER[0] ? zBase : zTake;
  const camX = (wx: number, d: number) => 960 + (wx - cx) * z * d;
  const camY = (wy: number, d: number) => 540 + (wy - cy) * z * d;

  const ripple = clamp01((f - CLICK) / 14);
  const planeVisible = f >= FLY[0] - 2;
  const boost = interpolate(tFly, [0, 0.25, 0.75, 1], [1, 1.7, 1.7, 1.1], cl);
  const planeScale = interpolate(f, [FLY[0] - 2, FLY[0] + 8], [0.3, 1], { ...cl, easing: Easing.out(Easing.back(1.6)) }) * boost;
  const planeOpacity = interpolate(takeP, [0, 0.35], [1, 0], cl);

  const prop = (p: Prop, near: boolean) => {
    const wob = Math.sin(f * (near ? 0.04 : 0.035) + p.drift) * (near ? 20 : 14);
    const x = camX(p.x, p.depth) + wob;
    const y = camY(p.y, p.depth) + Math.cos(f * (near ? 0.033 : 0.03) + p.drift) * (near ? 16 : 10);
    const s = p.size * z * p.depth;
    const fade = near ? 1 - clamp01((takeP - 0.2) / 0.5) : 1 - clamp01((takeP - 0.3) / 0.6);
    const op = (near ? 0.5 : p.depth < 0.6 ? 0.5 : 0.75) * fade;
    return (
      <div key={`${near}${p.x}`} style={{
        position: 'absolute', left: x - s / 2, top: y - s / 2, width: s, height: s, opacity: op, boxSizing: 'border-box',
        borderRadius: p.ring ? '50%' : near ? 22 : 14,
        background: p.ring ? 'transparent' : near ? 'rgba(217,255,0,0.10)' : '#10151d',
        border: p.ring ? `${Math.max(s * (near ? 0.12 : 0.13), near ? 6 : 4)}px solid ${near ? 'rgba(217,255,0,0.28)' : p.depth < 0.6 ? '#1c2533' : 'rgba(217,255,0,0.18)'}` : 'none',
        filter: near ? 'blur(8px)' : p.depth < 0.6 ? 'blur(3px)' : 'none',
      }} />
    );
  };

  const winStyle: React.CSSProperties = { position: 'absolute', width: WIN_W, height: WIN_H, borderRadius: 26, overflow: 'hidden', boxShadow: `0 0 0 3px rgba(217,255,0,0.35), 0 0 120px rgba(217,255,0,0.12), 0 60px 160px rgba(0,0,0,0.6)` };
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 50%, #0a0e15 0%, ${BG} 75%)`, overflow: 'hidden' }}>
      {PROPS.filter((p) => p.depth < 1).map((p) => prop(p, false))}
      <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${960 - cx * z}px, ${540 - cy * z}px) scale(${z})` }}>
        <div style={{ ...winStyle, left: AX - WIN_W / 2, top: AY - WIN_H / 2 }}><Shot file={stepOf(cfg.a).file} /></div>
        <div style={{ ...winStyle, left: BX - WIN_W / 2, top: BY - WIN_H / 2 }}><Shot file={stepOf(cfg.b).file} /></div>
        {f >= CLICK && f < CLICK + 16 ? <div style={{ position: 'absolute', left: P0.x - 120 * ripple - 20, top: P0.y - 120 * ripple - 20, width: 240 * ripple + 40, height: 240 * ripple + 40, borderRadius: '50%', border: `6px solid ${LIME}`, opacity: (1 - ripple) * 0.9, boxSizing: 'border-box' }} /> : null}
        {planeVisible && planeOpacity > 0.01 && <Plane x={pos.x} y={pos.y} angle={angle} scale={planeScale} opacity={planeOpacity} />}
      </div>
      {PROPS.filter((p) => p.depth >= 1).map((p) => prop(p, true))}
      <Pill i={cfg.a} fadeOut={[16, 30]} />
      {cfg.pillBAt === null ? null : <PillB i={cfg.b} at={cfg.pillBAt ?? 128} />}
    </AbsoluteFill>
  );
};

const PillB: React.FC<{ i: number; at: number }> = ({ i, at }) => {
  const f = useCurrentFrame();
  if (f < at) return null;
  return <Pill i={i} from={at - 4} />;
};

export const PLANE_FRAMES = { CLICK, FLY, TAKEOVER };
