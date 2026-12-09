// Open (countdown-arc-scatter), result (cycle-glass-node-morph) and close (ui-strip-away-outro) of the Image to Video reel.
import React from 'react';
import { AbsoluteFill, Easing, Loop as RLoop, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { BRAND } from '../../../beat';
import { E, lerp, seg } from '../../../Motion';
import { Crop, FILE, LIME, ST, BG, clamp } from './common';

const FONT = BRAND.font;
const Loop: React.FC<{ name: string; style?: React.CSSProperties }> = ({ name, style }) => (
  <RLoop durationInFrames={148}><OffthreadVideo src={staticFile(`results/${name}.mp4`)} muted style={{ objectFit: 'cover', width: '100%', height: '100%', ...style }} /></RLoop>
);

// =============================================================== OPEN: countdown-arc-scatter (demo CountdownArcScatter.tsx, 33f stretched x2 as the card advises; all windows scaled by one ratio)
const NUMS = [60, 45, 32, 21, 12, 6, 1]; // i=6 is the hero digit (angle 0 at the arc top); the two reserved slots after it stay empty
const R0 = 150, SP = 24, TARGET = { x: -148, y: -30 };
const WORDS = [
  { text: 'Image', mr: 11, win: [0.54, 0.68] }, { text: 'to', mr: 11, win: [0.62, 0.78] }, { text: 'Video', mr: 0, win: [0.7, 0.9] },
];
const NUM_FONT: React.CSSProperties = { color: '#fff', fontWeight: 800, fontSize: 40, letterSpacing: '-0.5px', whiteSpace: 'nowrap', fontFamily: FONT };
const mix = (k: number, a: number, b: number) => Math.round(lerp(k, a, b));
export const CountdownOpen: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, Math.max(0, (f - 4) / 66));
  const rot = lerp(seg(t, 0, 0.52, E.outCubic), 96, 0);
  const hand = seg(t, 0.52, 0.7, E.inOutCubic);
  const out = seg(t, 0.5, 0.7, E.inQuad);
  const bl = seg(t, 0.84, 0.98);
  const rise = seg(f, 56, 76, E.outCubic);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {/* the real hero banner of the studio, dimmed, sits under the dial */}
      <div style={{ position: 'absolute', left: (1920 - 590 * 1.9) / 2, top: 690, opacity: 0.5 * rise, transform: `translateY(${(1 - rise) * 30}px)` }}>
        <Crop file={FILE(1)} r={[533, 80, 590, 176]} z={1.9} round={22} />
      </div>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 480, height: 270, zoom: 4 }}>
        <div style={{ position: 'absolute', left: '50%', top: '58%', width: 0, height: 0 }}>
          {NUMS.map((n, i) => {
            const hero = i === 6;
            const pa = (i - 6) * SP + rot;
            const rad = (pa * Math.PI) / 180;
            let x = Math.sin(rad) * R0, y = -Math.cos(rad) * R0, rSelf = pa;
            let op = Math.max(0, Math.min(1, (70 - Math.abs(pa)) / 22));
            if (hero) { x = lerp(hand, x, TARGET.x); y = lerp(hand, y, TARGET.y); rSelf *= 1 - hand; } else op *= 1 - out;
            return <div key={i} style={{ position: 'absolute', left: 0, top: 0, ...NUM_FONT, opacity: op, transform: `translate(-50%,-50%) translate(${x}px,${y}px) rotate(${rSelf}deg)`, filter: hero ? undefined : `blur(${out * 3}px)` }}>{n}</div>;
          })}
          <div style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, transform: `rotate(${rot * 0.35}deg)` }}>
            <div style={{ position: 'absolute', left: -1.5, top: -101, width: 3, height: 26, borderRadius: 2, background: '#fff', opacity: 1 - out }} />
          </div>
          <div style={{ position: 'absolute', left: -124, top: -30, transform: 'translateY(-50%)', ...NUM_FONT }}>
            {WORDS.map(({ text, mr, win }, k) => {
              const p = seg(t, win[0], win[1], E.outCubic);
              return <span key={k} style={{ display: 'inline-block', marginRight: mr || undefined, opacity: p, filter: `blur(${(1 - p) * 6}px)`, color: k === 2 ? `rgb(${mix(bl, 255, 217)},255,${mix(bl, 255, 0)})` : undefined }}>{text}</span>;
            })}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// =============================================================== RESULT: cycle-glass-node-morph (demo CycleGlassNodeMorph.tsx; frames kept 1:1, final hold 29f instead of 34f)
const fs = (frame: number, a: number, b: number, ease: (t: number) => number = E.linear) => ease(Math.min(1, Math.max(0, (frame - a) / Math.max(1, b - a))));
const smoothCamera = (frame: number, values: readonly number[]) => {
  const frames = [176, 180, 190, 198] as const;
  if (frame <= frames[0]) return values[0];
  if (frame >= frames[3]) return values[3];
  const widths = frames.slice(1).map((v, i) => v - frames[i]);
  const secants = widths.map((w, i) => (values[i + 1] - values[i]) / w);
  const tangents = [secants[0]];
  for (let i = 1; i < values.length - 1; i++) {
    const b = secants[i - 1], a = secants[i];
    if (b * a <= 0) { tangents.push(0); continue; }
    const w1 = 2 * widths[i] + widths[i - 1], w2 = widths[i] + 2 * widths[i - 1];
    tangents.push((w1 + w2) / (w1 / b + w2 / a));
  }
  tangents.push(secants[secants.length - 1]);
  const s = frame <= frames[1] ? 0 : frame <= frames[2] ? 1 : 2;
  const w = widths[s], t = (frame - frames[s]) / w, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * values[s] + (t3 - 2 * t2 + t) * w * tangents[s] + (-2 * t3 + 3 * t2) * values[s + 1] + (t3 - t2) * w * tangents[s + 1];
};
const quad = (from: readonly [number, number], c: readonly [number, number], to: readonly [number, number], t: number) => {
  const o = 1 - t;
  return { x: o * o * from[0] + 2 * o * t * c[0] + t * t * to[0], y: o * o * from[1] + 2 * o * t * c[1] + t * t * to[1], angle: (Math.atan2(2 * (o * (c[1] - from[1]) + t * (to[1] - c[1])), 2 * (o * (c[0] - from[0]) + t * (to[0] - c[0]))) * 180) / Math.PI };
};
const labelOp = (frame: number, start: number) => { const l = frame - start; if (l < 0) return 0; if (l === 0 || l === 3) return 1; if (l === 1 || l === 2) return 0; if (l === 4 || l === 6) return 0.42; return 1; };

const NODE_CROPS = [
  { n: 2, r: [967, 300, 135, 135] as [number, number, number, number] },
  { n: 3, r: [276, 392, 135, 135] as [number, number, number, number] },
  { n: 4, r: [275, 418, 135, 135] as [number, number, number, number] },
];
const GlassNode: React.FC<{ frame: number; start: number; end: number; left: number; top: number; k: number }> = ({ frame, start, end, left, top, k }) => {
  const e = fs(frame, start, end, E.outBack), op = fs(frame, start, start + 2, E.outQuad);
  const c = NODE_CROPS[k];
  return (
    <div style={{ position: 'absolute', left, top, width: 64, height: 64, borderRadius: '50%', border: `0.5px solid ${LIME}`, boxShadow: `0 10px 24px rgba(0,0,0,.5), 0 0 10px ${LIME}55, inset 0 1px 6px rgba(255,255,255,.28)`, overflow: 'hidden', opacity: op, transform: `translate(-50%, ${lerp(e, 86, -32)}px) scale(${lerp(e, 0.82, 1)})`, background: '#0a0e15' }}>
      <div style={{ zoom: 64 / 135 / 4 * 4 / 1, position: 'absolute', inset: 0 }}>
        <div style={{ position: 'absolute', left: 0, top: 0 }}><Crop file={FILE(c.n)} r={c.r} z={1} round={0} rim={false} /></div>
      </div>
      <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'linear-gradient(160deg, rgba(255,255,255,.22) 0%, rgba(255,255,255,0) 45%)' }} />
    </div>
  );
};
const Marker: React.FC<{ frame: number; start: number; end: number; left: number; top: number; rotate: number }> = ({ frame, start, end, left, top, rotate }) => {
  const k = fs(frame, start, end, E.outBack);
  return <div style={{ position: 'absolute', left, top, width: 0, height: 0, borderLeft: '4px solid transparent', borderRight: '4px solid transparent', borderTop: `7px solid ${LIME}`, opacity: Math.min(1, k * 2), transform: `translateY(${lerp(k, -12, 0)}px) rotate(${lerp(k, rotate - 22, rotate)}deg) scale(${lerp(k, 0.72, 1)})` }} />;
};

export const CycleResult: React.FC = () => {
  const frame = useCurrentFrame();
  const wipe = fs(frame, 66, 90, E.inOutCubic), vehicle = fs(frame, 62, 94, E.inOutCubic), disk = fs(frame, 66, 110, E.outCubic), title = fs(frame, 84, 90, E.outCubic), arrows = fs(frame, 127, 176, E.inOutCubic);
  const camScale = smoothCamera(frame, [0.61, 0.659, 0.935, 1]), camX = smoothCamera(frame, [6, 5.5, 1, 0]), camY = smoothCamera(frame, [-51, -44, -9, 0]);
  const topA = quad([68, 98], [185, 4], [302, 98], arrows), botA = quad([302, 100], [185, 190], [68, 100], arrows);
  const stop = interpolate(wipe, [0, 1], [-40, 140]);
  const labels = [
    { label: ST.steps[1].label, left: 147, top: 92, start: 124 },
    { label: ST.steps[2].label, left: 240, top: 63, start: 129 },
    { label: ST.steps[3].label, left: 333, top: 92, start: 134 },
  ];
  const subW = interpolate(vehicle, [0, 1], [296, 104]), subH = subW * 9 / 16;
  const subY = interpolate(vehicle, [0, 1], [150, 150]);
  const mask = `linear-gradient(135deg, #000 ${stop}%, transparent ${stop + 0.2}%)`;
  const edge = `linear-gradient(135deg, transparent ${stop - 0.5}%, ${LIME} ${stop - 0.5}%, ${LIME} ${stop + 0.4}%, transparent ${stop + 0.4}%)`;
  return (
    <AbsoluteFill style={{ background: '#05070b', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 480, height: 270, zoom: 4, overflow: 'hidden', isolation: 'isolate', fontFamily: FONT }}>
        {/* new world: the final result screenshot, dimmed, revealed by the diagonal wipe */}
        <div style={{ position: 'absolute', inset: 0, background: '#0a0f18', WebkitMaskImage: mask, maskImage: mask }}>
          <div style={{ position: 'absolute', left: 0, top: 0, width: 480, height: 270, opacity: 0.26, WebkitMaskImage: 'linear-gradient(to bottom,#000 50%,transparent 78%)', maskImage: 'linear-gradient(to bottom,#000 50%,transparent 78%)' }}>
            <div style={{ zoom: 480 / 1440 }}><Crop file={FILE(4)} r={[0, 0, 1440, 900]} z={1} round={0} rim={false} style={{ width: 1440, height: 900 }} /></div>
          </div>
        </div>
        <div style={{ position: 'absolute', inset: 0, background: edge, opacity: wipe > 0 && wipe < 1 ? 0.9 : 0 }} />
        {/* context bar = real hero strip of the result page */}
        <div style={{ position: 'absolute', left: 36, right: 36, top: 13, height: 47, borderRadius: 4, overflow: 'hidden', opacity: 1 - wipe, boxShadow: `0 0 0 0.5px ${LIME}` }}>
          <div style={{ zoom: 408 / 1012, position: 'absolute', left: 0, top: 0 }}><Crop file={FILE(4)} r={[252, 100, 1012, 116]} z={1} round={0} rim={false} /></div>
        </div>
        {/* disk plays the second result clip */}
        <div style={{ position: 'absolute', left: 240, top: 143, width: 218, height: 218, borderRadius: '50%', overflow: 'hidden', opacity: disk * 0.8, boxShadow: `0 0 0 0.6px ${LIME}88, 0 0 18px ${LIME}22`, transform: `translate(-50%,-50%) scale(${lerp(disk, 0.3, 1)})`, zIndex: 2 }}>
          <Loop name={ST.results[1]} style={{ opacity: 0.55 }} />
        </div>
        <div style={{ position: 'absolute', left: 240, top: 112, width: 118, height: 14, background: LIME, borderRadius: 7, opacity: title * (1 - fs(frame, 176, 192, E.outQuad)), transform: `translate(-50%, ${lerp(title, 8, 0)}px)`, display: 'grid', placeItems: 'center', color: '#05070b', fontSize: 8.5, fontWeight: 900, letterSpacing: 0.8, zIndex: 4 }}>Result</div>
        {/* the subject: the first result clip, one DOM node from start to end */}
        <div style={{ position: 'absolute', left: 240, top: subY, width: subW, height: subH, transform: 'translate(-50%,-50%)', borderRadius: lerp(vehicle, 6, 3), overflow: 'hidden', boxShadow: `0 0 0 0.8px ${LIME}, 0 6px 24px rgba(0,0,0,.6)`, zIndex: 7 }}>
          <Loop name={ST.results[0]} />
        </div>
        <div style={{ position: 'absolute', left: 240, top: 151, width: 370, height: 226, transform: `translate(-50%,-50%) translate(${camX}px,${camY}px) scale(${camScale})`, transformOrigin: '50% 50%', zIndex: 6 }}>
          <svg viewBox="0 0 370 226" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
            <path d="M68 98 Q185 4 302 98" fill="none" stroke={LIME} strokeWidth="1.3" strokeDasharray="300" strokeDashoffset={300 * (1 - arrows)} />
            <path d="M302 100 Q185 190 68 100" fill="none" stroke={LIME} strokeWidth="1.3" strokeDasharray="300" strokeDashoffset={300 * (1 - arrows)} />
            {[topA, botA].map((a, i) => <path key={i} d="M-9 -5 L0 0 L-9 5" fill="none" stroke={LIME} strokeWidth="1.3" opacity={fs(arrows, 0.02, 0.08, E.outQuad)} transform={`translate(${a.x} ${a.y}) rotate(${a.angle})`} />)}
          </svg>
          {labels.map((it, i) => {
            const drift = fs(frame, it.start, 160, E.outCubic);
            const nodeT = fs(frame, 176, 198, E.inOutCubic), take = fs(frame, 184 + i * 8, 192 + i * 8, E.outCubic);
            const x = it.left - 55 + (i - 1) * lerp(drift, 8, 0);
            return (
              <React.Fragment key={i}>
                <div style={{ position: 'absolute', left: x - 7, top: it.top, width: 124, textAlign: 'center', color: '#fff', fontSize: 8, fontWeight: 900, whiteSpace: 'nowrap', opacity: labelOp(frame, it.start) * (1 - take), transform: `translateY(${lerp(nodeT, 0, -4)}px)` }}>{it.label}</div>
                <div style={{ position: 'absolute', left: x - 7, top: it.top + 44, width: 124, textAlign: 'center', color: '#fff', fontSize: 8, fontWeight: 900, whiteSpace: 'nowrap', opacity: take, textShadow: '0 1px 4px #000' }}>{it.label}</div>
              </React.Fragment>
            );
          })}
          <GlassNode frame={frame} start={184} end={192} left={92} top={98} k={0} />
          <GlassNode frame={frame} start={192} end={200} left={185} top={69} k={1} />
          <GlassNode frame={frame} start={200} end={208} left={278} top={98} k={2} />
          <Marker frame={frame} start={208} end={214} left={48} top={119} rotate={-90} />
          <Marker frame={frame} start={213} end={218} left={181} top={30} rotate={0} />
          <Marker frame={frame} start={217} end={222} left={314} top={119} rotate={90} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

// =============================================================== CLOSE: ui-strip-away-outro (demo UiStripAwayOutro.tsx; CLICK moved 34 -> 28 so the wordmark holds >= 40f in 9 beats)
const CLICK = 28, STRIP_DUR = 14;
const ST_ = { sidebar: CLICK + 4, models: CLICK + 8, bars: CLICK + 12, hero: CLICK + 16, panel: CLICK + 20, shell: CLICK + 24 };
const BTN_FADE = CLICK + 52, LOGO_IN = CLICK + 62;
const strip = (f: number, start: number, dx: number, dy: number): React.CSSProperties => {
  const p = interpolate(f, [start, start + STRIP_DUR], [0, 1], { easing: Easing.in(Easing.quad), ...clamp });
  return { opacity: 1 - p, transform: `translate(${dx * p}px, ${dy * p}px)` };
};
const Z = 1.2, OX = (1920 - 1440 * Z) / 2;
const Block: React.FC<{ r: [number, number, number, number]; st: React.CSSProperties; patch?: [number, number, number, number, string] }> = ({ r, st, patch }) => (
  <div style={{ position: 'absolute', left: OX + r[0] * Z, top: r[1] * Z, ...st }}>
    <div style={{ position: 'relative' }}>
      <Crop file={FILE(1)} r={r} z={Z} round={0} rim={false} />
      {patch && <div style={{ position: 'absolute', left: (patch[0] - r[0]) * Z, top: (patch[1] - r[1]) * Z, width: patch[2] * Z, height: patch[3] * Z, background: patch[4] }} />}
    </div>
  </div>
);
export const StripClose: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sidebar = strip(f, ST_.sidebar, -140, 0), models = strip(f, ST_.models, 0, 60), barL = strip(f, ST_.bars, -80, -60), barR = strip(f, ST_.bars, 80, -60);
  const hero = strip(f, ST_.hero, 0, -70), panel = strip(f, ST_.panel, -70, 40);
  const press = spring({ frame: f - CLICK, fps, config: { damping: 12, stiffness: 220 } });
  const pressScale = f < CLICK ? 1 : 1 - 0.12 * Math.sin(Math.min(1, press) * Math.PI);
  const btnOp = interpolate(f, [BTN_FADE, BTN_FADE + 12], [1, 0], clamp);
  const mig = interpolate(f, [ST_.shell, ST_.shell + 18], [0, 1], { easing: Easing.inOut(Easing.cubic), ...clamp });
  const bw = 178 * Z, bh = 70 * Z; // lime-highlighted real control (crop of the step-2 screenshot)
  const bx0 = OX + 945 * Z, by0 = 326 * Z;
  const cx = lerp(mig, bx0 + bw / 2, 960), cy = lerp(mig, by0 + bh / 2, 540), sc = 1 + 0.5 * mig;
  const logoP = spring({ frame: f - LOGO_IN, fps, config: { damping: 14, stiffness: 90 } });
  const curX = interpolate(f, [4, CLICK - 2], [820, bx0 + bw / 2 + 30], { easing: Easing.inOut(Easing.quad), ...clamp });
  const curY = interpolate(f, [4, CLICK - 2], [700, by0 + bh / 2 + 20], { easing: Easing.inOut(Easing.quad), ...clamp });
  const curOp = interpolate(f, [CLICK + 6, CLICK + 16], [1, 0], clamp);
  const shellOp = 1;
  return (
    <AbsoluteFill style={{ background: '#05070b', overflow: 'hidden' }}>
      <Block r={[0, 55, 68, 845]} st={sidebar} />
      <Block r={[242, 604, 1022, 296]} st={models} />
      <Block r={[0, 0, 720, 55]} st={barL} />
      <Block r={[720, 0, 720, 55]} st={barR} />
      <Block r={[252, 80, 1012, 176]} st={hero} />
      <Block r={[242, 304, 1022, 276]} st={panel} patch={[960, 334, 150, 54, '#0f0f0f']} />
      <AbsoluteFill style={{ background: `radial-gradient(900px 600px at 50% 50%, rgba(217,255,0,${0.10 * mig * shellOp}) 0%, transparent 70%)` }} />
      <div style={{ position: 'absolute', left: cx - bw / 2, top: cy - bh / 2, width: bw, height: bh, opacity: btnOp, transform: `scale(${sc * pressScale})`, zIndex: 30, boxShadow: `0 0 ${30 + 60 * mig}px ${LIME}${mig > 0.5 ? '77' : '44'}`, borderRadius: 18 }}>
        <Crop file={FILE(2)} r={[945, 326, 178, 70]} z={Z} round={18} rim={false} />
      </div>
      {f >= LOGO_IN && (
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 26 }}>
          <div style={{ opacity: logoP, transform: `scale(${0.86 + 0.14 * logoP})`, fontFamily: FONT, fontWeight: 900, fontSize: 124, letterSpacing: -2, color: '#fff' }}>{ST.name}</div>
          <div style={{ opacity: logoP, fontFamily: FONT, fontWeight: 900, fontSize: 40, color: LIME, letterSpacing: 1 }}>smartvid.app</div>
          <div style={{ opacity: logoP, fontFamily: FONT, fontWeight: 800, fontSize: 30, color: 'rgba(255,255,255,.72)' }}>Every creative tool, one place.</div>
        </AbsoluteFill>
      )}
      <svg width={44} height={48} viewBox="0 0 20 22" style={{ position: 'absolute', left: curX, top: curY, opacity: curOp, zIndex: 40 }}>
        <path d="M2 1 L2 17 L6.5 13.2 L9.4 20 L12.4 18.7 L9.5 12 L15 11.6 Z" fill="#fff" stroke="#05070b" strokeWidth="1.4" />
      </svg>
    </AbsoluteFill>
  );
};
