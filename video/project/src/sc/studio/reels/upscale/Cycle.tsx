// cycle-glass-node-morph (result, clip 1). Kept (tuned, 257f): f0-61 scene hold, f62-94 subject shrinks 332x134 -> 154x62 (here 120x50 + 40 low so it clears the nodes) (design units) inOutCubic as the SAME element, f66-90 135deg hard-edge
// diagonal wipe (stop -40% -> 140%) revealing the mechanism field, f66-110 disk .3->1 outCubic, f84-90 title, f124/129/134 three labels with the 7-frame flash (on-off-off-on-dim-on-dim-lock) then drift
// to place, f127-176 two arcs draw (dash offset) with arrowheads riding the curve, f176-198 one continuous camera (monotone Hermite through .61/.659/.935/1, shared velocity, no hold),
// f184/192/200 glass nodes rise 86px (+outBack) every 8f taking the labels over, f208/213/217 three diagnostic markers, f222+ still.
// Changed: surface/skin. Design coords 480x270 are drawn x4 in 1920 px. The context scene is the real result screenshot (dimmed); the "subject" is the real result clip 1 (rounded, lime outline)
// instead of the grey vehicle; mechanism field is near-black with lime arcs/markers; labels are step labels "Method picker" / "Scale factor" / "Upscale image" (copy allowed) in place of SENSE/MODEL/ACT,
// title = studio name; glass nodes = dark lime-tinted glass with backdrop blur + lime inner highlight. Shot 18 beats (266f): the final hold becomes 43f (demo 34f).
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { E, lerp } from '../../../Motion';
import { ResultClip } from '../../StudioFilm';
import { NAME, ResultPill, STEPS, Shot, RESULTS } from './common';

const seg = (f: number, a: number, b: number, e: (t: number) => number = E.linear) => e(Math.min(1, Math.max(0, (f - a) / Math.max(1, b - a))));
const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const smoothCamera = (frame: number, values: readonly number[]) => {
  const frames = [176, 180, 190, 198] as const;
  if (frame <= frames[0]) return values[0];
  if (frame >= frames[3]) return values[3];
  const widths = frames.slice(1).map((v, i) => v - frames[i]);
  const sec = widths.map((w, i) => (values[i + 1] - values[i]) / w);
  const tan = [sec[0]];
  for (let i = 1; i < 3; i++) {
    const b = sec[i - 1], a = sec[i];
    if (b * a <= 0) { tan.push(0); continue; }
    const w1 = 2 * widths[i] + widths[i - 1], w2 = widths[i] + 2 * widths[i - 1];
    tan.push((w1 + w2) / (w1 / b + w2 / a));
  }
  tan.push(sec[2]);
  const s = frame <= frames[1] ? 0 : frame <= frames[2] ? 1 : 2;
  const w = widths[s], t = (frame - frames[s]) / w, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * values[s] + (t3 - 2 * t2 + t) * w * tan[s] + (-2 * t3 + 3 * t2) * values[s + 1] + (t3 - t2) * w * tan[s + 1];
};
const quad = (a: readonly [number, number], c: readonly [number, number], b: readonly [number, number], t: number) => {
  const u = 1 - t;
  return { x: u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], y: u * u * a[1] + 2 * u * t * c[1] + t * t * b[1], angle: (Math.atan2(2 * (u * (c[1] - a[1]) + t * (b[1] - c[1])), 2 * (u * (c[0] - a[0]) + t * (b[0] - c[0]))) * 180) / Math.PI };
};
const labelOpacity = (f: number, start: number) => { const l = f - start; if (l < 0) return 0; if (l === 0 || l === 3) return 1; if (l === 1 || l === 2) return 0; if (l === 4 || l === 6) return 0.42; return 1; };

const X = 4; // design -> 1920 px
const GlassNode: React.FC<{ f: number; start: number; end: number; left: number; top: number; label: string }> = ({ f, start, end, left, top, label }) => {
  const k = seg(f, start, end, E.outBack);
  const op = seg(f, start, start + 2, E.outQuad);
  return (
    <div style={{ position: 'absolute', left: left * X, top: top * X, width: 64 * X, height: 64 * X, borderRadius: '50%', background: 'rgba(30,38,18,.78)', border: `2px solid ${BRAND.lime}99`, boxShadow: `0 40px 96px rgba(0,0,0,.5), inset 0 4px 24px rgba(217,255,0,.28), 0 0 40px ${BRAND.lime}33`, backdropFilter: 'blur(14px)', opacity: op, transform: `translate(-50%, ${lerp(k, 86 * X, -32 * X)}px) scale(${lerp(k, 0.82, 1)})`, display: 'grid', placeItems: 'center', textAlign: 'center', color: '#fff', fontFamily: BRAND.font, fontSize: 30, lineHeight: 1.1, fontWeight: 900, padding: 28, boxSizing: 'border-box' }}>{label}</div>
  );
};
const Marker: React.FC<{ f: number; start: number; end: number; left: number; top: number; rotate: number }> = ({ f, start, end, left, top, rotate }) => {
  const k = seg(f, start, end, E.outBack);
  return <div style={{ position: 'absolute', left: left * X, top: top * X, width: 0, height: 0, borderLeft: '16px solid transparent', borderRight: '16px solid transparent', borderTop: `28px solid ${BRAND.lime}`, opacity: Math.min(1, k * 2), transform: `translateY(${lerp(k, -48, 0)}px) rotate(${lerp(k, rotate - 22, rotate)}deg) scale(${lerp(k, 0.72, 1)})` }} />;
};

const LABELS = [
  { label: STEPS[2].label, left: 147, top: 92, start: 124 },
  { label: STEPS[3].label, left: 240, top: 63, start: 129 },
  { label: STEPS[4].label, left: 333, top: 92, start: 134 },
];

export const Cycle: React.FC = () => {
  const f = useCurrentFrame();
  const wipe = seg(f, 66, 90, E.inOutCubic), veh = seg(f, 62, 94, E.inOutCubic), disk = seg(f, 66, 110, E.outCubic), title = seg(f, 84, 90, E.outCubic), arrows = seg(f, 127, 176, E.inOutCubic);
  const camS = smoothCamera(f, [0.61, 0.659, 0.935, 1]);
  const camX = smoothCamera(f, [6, 5.5, 1, 0]) * X, camY = smoothCamera(f, [-51, -44, -9, 0]) * X;
  const top = quad([68, 98], [185, 4], [302, 98], arrows), bot = quad([302, 100], [185, 190], [68, 100], arrows);
  const stop = interpolate(wipe, [0, 1], [-40, 140]);
  const subjW = interpolate(veh, [0, 1], [332 * X, 120 * X]), subjH = interpolate(veh, [0, 1], [134 * X, 50 * X]);
  const A = 1200;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', isolation: 'isolate' }}>
        {/* context scene: the real result screenshot, dimmed; wiped away by the field */}
        <div style={{ position: 'absolute', inset: 0, zIndex: 0, background: '#05070b' }}>
          <div style={{ position: 'absolute', left: 96, top: 0, filter: 'brightness(0.4)' }}><Shot file={STEPS[5].file} k={1.2} /></div>
        </div>
        <div style={{ position: 'absolute', inset: 0, zIndex: 1, background: `linear-gradient(135deg, #0c1118 0%, #0c1118 ${stop}%, transparent ${stop + 0.2}%)` }} />
        <div style={{ position: 'absolute', left: 960, top: 143 * X, width: 218 * X, height: 218 * X, borderRadius: '50%', background: 'radial-gradient(circle at 50% 40%, #1c2430, #121820)', opacity: disk, transform: `translate(-50%,-50%) scale(${lerp(disk, 0.3, 1)})`, zIndex: 2 }} />
        <div style={{ position: 'absolute', left: 960, top: 112 * X, width: 140 * X, height: 14 * X, display: 'grid', placeItems: 'center', color: '#fff', fontFamily: BRAND.font, fontWeight: 900, fontSize: 36, letterSpacing: 2, opacity: title * (1 - seg(f, 176, 192, E.outQuad)), transform: `translate(-50%, ${lerp(title, 32, 0)}px)`, zIndex: 4 }}>{NAME}</div>
        {/* subject: real result clip 1, same element throughout */}
        <div style={{ position: 'absolute', left: 960, top: 154 * X, width: subjW, height: subjH, transform: `translate(-50%,-50%) translateY(${interpolate(veh, [0, 1], [25 * X, 40 * X])}px)`, zIndex: 7, borderRadius: interpolate(veh, [0, 1], [28, 18]), overflow: 'hidden', border: `4px solid ${BRAND.lime}`, boxShadow: `0 0 36px ${BRAND.lime}66, 0 30px 80px rgba(0,0,0,.6)` }}>
          <ResultClip name={RESULTS[0]} style={{ width: '100%', height: '100%' }} />
        </div>
        <div style={{ position: 'absolute', left: 960, top: 151 * X, width: 370 * X, height: 226 * X, transform: `translate(-50%,-50%) translate(${camX}px,${camY}px) scale(${camS})`, transformOrigin: '50% 50%', zIndex: 6 }}>
          <svg viewBox={`0 0 ${370 * X} ${226 * X}`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
            <path d={`M${68 * X} ${98 * X} Q${185 * X} ${4 * X} ${302 * X} ${98 * X}`} fill="none" stroke={BRAND.lime} strokeWidth={5} strokeDasharray={A} strokeDashoffset={A * (1 - arrows)} />
            <path d={`M${302 * X} ${100 * X} Q${185 * X} ${190 * X} ${68 * X} ${100 * X}`} fill="none" stroke={BRAND.lime} strokeWidth={5} strokeDasharray={A} strokeDashoffset={A * (1 - arrows)} />
            {[top, bot].map((p, i) => <path key={i} d="M-36 -20 L0 0 L-36 20" fill="none" stroke={BRAND.lime} strokeWidth={5} opacity={seg(arrows, 0.02, 0.08, E.outQuad)} transform={`translate(${p.x * X} ${p.y * X}) rotate(${p.angle})`} />)}
          </svg>
          {LABELS.map((it, i) => {
            const drift = seg(f, it.start, 160, E.outCubic);
            const nodeTarget = seg(f, 176, 198, E.inOutCubic);
            const take = seg(f, 184 + i * 8, 192 + i * 8, E.outCubic);
            return <div key={i} style={{ position: 'absolute', left: (it.left - 55 + (i - 1) * lerp(drift, 8, 0)) * X, top: it.top * X, width: 110 * X, textAlign: 'center', color: '#fff', fontFamily: BRAND.font, fontWeight: 900, fontSize: 40, opacity: labelOpacity(f, it.start) * (1 - take), transform: `translateY(${lerp(nodeTarget, 0, -16)}px)` }}>{it.label}</div>;
          })}
          <GlassNode f={f} start={184} end={192} left={92} top={98} label={LABELS[0].label} />
          <GlassNode f={f} start={192} end={200} left={185} top={69} label={LABELS[1].label} />
          <GlassNode f={f} start={200} end={208} left={278} top={98} label={LABELS[2].label} />
          <Marker f={f} start={208} end={214} left={48} top={119} rotate={-90} />
          <Marker f={f} start={213} end={218} left={181} top={30} rotate={0} />
          <Marker f={f} start={217} end={222} left={314} top={119} rotate={90} />
        </div>
      </div>
      <ResultPill />
    </AbsoluteFill>
  );
};

/** Result chapter part 2: the second real result clip over the dimmed result screenshot (plain, no new recipe: slow push + cross-fade in). */
export const Clip2: React.FC = () => {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 10], [0, 1], CL);
  const z = interpolate(f, [0, 104], [1, 1.05], CL);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 96, top: 0, filter: 'brightness(0.3)' }}><Shot file={STEPS[5].file} k={1.2} /></div>
      <div style={{ position: 'absolute', left: 960, top: 540, width: 1344, height: 756, transform: `translate(-50%,-50%) scale(${z})`, opacity: o, borderRadius: 26, overflow: 'hidden', border: `4px solid ${BRAND.lime}`, boxShadow: `0 0 50px ${BRAND.lime}55, 0 40px 120px rgba(0,0,0,.7)` }}>
        <ResultClip name={RESULTS[1]} style={{ width: '100%', height: '100%' }} />
      </div>
      <ResultPill at={4} />
    </AbsoluteFill>
  );
};
