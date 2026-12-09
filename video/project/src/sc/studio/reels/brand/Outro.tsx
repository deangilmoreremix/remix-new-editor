// outro-group-photo-launch ported from demos/outro/outro-group-photo-launch/OutroGroupPhotoLaunch.tsx (1920x1080, 1:1).
// Kept: elements fly in from outside (cue 4, then every 3 f, 12 f flight, bezier(.34,1.4,.44,1) real overshoot, rot x2 -> settled, scale x1.12 -> 1, 8% ghost trail blur 8, 6 f glow .35 -> 0, render order = cue order),
// letter-press wordmark delay 42+i*1.8 (8 f), rule 58-70 with 190 px lines 8 f then fade, tag 68-80, everyone recedes 42-50 (-12% opacity, -8% saturate), crane perspective(1400) rotateX 4 -> 0 + scale 1.06 -> 1 over 40 f then +.035,
// background blur 0 -> 14 over 24 f, light sweep 2-14, stage light 42/50/58 f, vignette 42-54, 20 seeded motes, >= 30 f sign-off hold, fade-out in the last 12 f.
// Changed (vs the first reels): EIGHT flyers on a ring, one real crop per step 1-8 (arrive from the 8 compass directions), lime stage light on a dark scrim over the blurred step-1 screenshot, two-line sign-off
// (tagline in the tag slot, smartvid.app after it).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BG, BRAND, CL, Crop, LIME, Shot, type R4 } from './common';

const FLY = Easing.bezier(0.34, 1.4, 0.44, 1);
const CRANE = Easing.bezier(0.3, 0, 0.2, 1);
type El = { file: string; r: R4; s: number; cx: number; cy: number; rot: number; dx: number; dy: number; cue: number };
const ELS: El[] = [
  { file: 'overview', r: [322, 64, 860, 205], s: 0.5, cx: 960, cy: 120, rot: 0, dx: 0, dy: -420, cue: 4 },
  { file: 'analyze-website-to-brand-dna', r: [1090, 272, 130, 80], s: 1.5, cx: 1560, cy: 250, rot: 4, dx: 420, dy: -300, cue: 7 },
  { file: 'brand-dna-editor', r: [386, 150, 740, 60], s: 0.55, cx: 380, cy: 260, rot: -4, dx: -420, dy: -300, cue: 10 },
  { file: 'brand-tools-grid', r: [322, 360, 870, 225], s: 0.42, cx: 1560, cy: 830, rot: 3, dx: 420, dy: 300, cue: 13 },
  { file: 'photo-studio', r: [386, 590, 735, 60], s: 0.5, cx: 380, cy: 830, rot: 3, dx: -420, dy: 300, cue: 16 },
  { file: 'asset-editor', r: [616, 486, 277, 95], s: 1.1, cx: 190, cy: 540, rot: -5, dx: -440, dy: 0, cue: 19 },
  { file: 'campaign-studio', r: [387, 261, 735, 200], s: 0.45, cx: 1730, cy: 540, rot: 4, dx: 440, dy: 0, cue: 22 },
  { file: 'recent-brands', r: [301, 603, 905, 190], s: 0.4, cx: 960, cy: 960, rot: 2, dx: 0, dy: 420, cue: 25 },
];
const LETTERS = 'Brand Studio'.split('');
const DUST = Array.from({ length: 20 }, (_, i) => ({ x: (i * 439 + 137) % 1920, y0: (i * 613 + 271) % 1080, rise: 0.3 + (i % 5) * 0.11, sa: 9 + (i % 4) * 5, sf: 0.022 + (i % 3) * 0.008, ph: (i * 0.83) % (Math.PI * 2), size: 2 + (i % 3) * 0.5, op: 0.2 + ((i * 7) % 5) * 0.06 }));

export const OutroReel: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const blur = interpolate(f, [0, 24], [0, 14], { ...CL, easing: Easing.bezier(0.4, 0, 0.4, 1) });
  const rule = interpolate(f, [58, 70], [0, 1], { ...CL, easing: CRANE });
  const tag = interpolate(f, [68, 80], [0, 1], CL);
  const url = interpolate(f, [76, 88], [0, 1], CL);
  const fadeOut = interpolate(f, [D - 12, D], [1, 0], CL);
  const recede = interpolate(f, [42, 50], [0, 1], CL);
  const craneT = interpolate(f, [0, 40], [0, 1], { ...CL, easing: CRANE });
  const pushT = interpolate(f, [40, D], [0, 1], CL);
  const camScale = 1.06 - 0.06 * craneT + 0.035 * pushT;
  const camTilt = 4 * (1 - craneT);
  const sweepX = interpolate(f, [2, 14], [-700, 2020], { ...CL, easing: Easing.bezier(0.4, 0, 0.6, 1) });
  const sweepO = interpolate(f, [2, 5, 11, 14], [0, 0.12, 0.12, 0], CL);
  const stage = interpolate(f, [42, 50, 58], [0, 0.5, 0.25], CL);
  const vig = interpolate(f, [42, 54], [0, 0.1], CL);
  const ext = interpolate(f, [58, 66], [0, 1], { ...CL, easing: CRANE });
  const extF = interpolate(f, [66, 72], [1, 0], CL);
  const spacing = interpolate(f, [62, 66], [-0.01, 0.005], { ...CL, easing: CRANE });
  return (
    <AbsoluteFill style={{ background: BG, opacity: fadeOut }}>
      <AbsoluteFill style={{ transform: `perspective(1400px) rotateX(${camTilt}deg) scale(${camScale})`, transformOrigin: '50% 45%' }}>
        <div style={{ position: 'absolute', inset: -40, overflow: 'hidden', filter: `blur(${blur}px)` }}>
          <Shot file="overview" style={{ position: 'absolute', left: 40, top: 0, transformOrigin: '0 0', transform: 'scale(1.334)' }} />
        </div>
        <AbsoluteFill style={{ background: 'radial-gradient(1200px 800px at 50% 48%, rgba(5,7,11,0.9), rgba(5,7,11,0.78) 60%, rgba(5,7,11,0.62))' }} />
        <AbsoluteFill>
          {ELS.map((el, n) => {
            if (f < el.cue) return null;
            const lin = interpolate(f, [el.cue, el.cue + 12], [0, 1], CL);
            const t = interpolate(f, [el.cue, el.cue + 12], [0, 1], { ...CL, easing: FLY });
            const op = interpolate(f, [el.cue, el.cue + 3], [0, 1], CL);
            const x = el.dx * (1 - t), y = el.dy * (1 - t), rot = el.rot * (2 - t), sc = 1.12 - 0.12 * t;
            const air = Math.max(0, 1 - t);
            const w = el.r[2] * el.s, h = el.r[3] * el.s;
            const glow = interpolate(f, [el.cue + 12, el.cue + 18], [0.35, 0], CL);
            const showGlow = f >= el.cue + 12 && f < el.cue + 18;
            const gr = w * 0.5;
            const place = { position: 'absolute' as const, left: el.cx - w / 2, top: el.cy - h / 2 };
            return (
              <div key={n}>
                {lin > 0.05 && lin < 0.95 ? <div style={{ ...place, transform: `translate(${x + el.dx * 0.08}px,${y + el.dy * 0.08}px) rotate(${rot}deg) scale(${sc})`, opacity: 0.2 * (1 - lin), filter: 'blur(8px)' }}><Crop file={el.file} r={el.r} scale={el.s} /></div> : null}
                <div style={{ ...place, transform: `translate(${x}px,${y}px) rotate(${rot}deg) scale(${sc})`, opacity: op * (1 - 0.12 * recede), filter: `saturate(${1 - 0.08 * recede})`, boxShadow: `0 ${10 + 26 * air}px ${24 + 46 * air}px rgba(0,0,0,.5), 0 0 0 2px ${LIME}66`, borderRadius: 12 }}>
                  <Crop file={el.file} r={el.r} scale={el.s} />
                </div>
                {showGlow ? <div style={{ position: 'absolute', left: el.cx - gr, top: el.cy - gr, width: gr * 2, height: gr * 2, borderRadius: '50%', background: `radial-gradient(circle, ${LIME}e6, ${LIME}00 70%)`, opacity: glow, mixBlendMode: 'screen' }} /> : null}
              </div>
            );
          })}
        </AbsoluteFill>
      </AbsoluteFill>
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        {DUST.map((d, i) => {
          const y = (((d.y0 - f * d.rise) % 1080) + 1080) % 1080;
          const x = d.x + Math.sin(f * d.sf + d.ph) * d.sa;
          return <div key={i} style={{ position: 'absolute', left: x, top: y, width: d.size, height: d.size, borderRadius: '50%', background: LIME, opacity: d.op }} />;
        })}
      </AbsoluteFill>
      {sweepO > 0 ? <AbsoluteFill style={{ mixBlendMode: 'overlay' }}><div style={{ position: 'absolute', top: 0, bottom: 0, left: sweepX - 300, width: 600, background: 'linear-gradient(90deg, rgba(217,255,0,0), rgba(217,255,0,1) 50%, rgba(217,255,0,0))', opacity: sweepO }} /></AbsoluteFill> : null}
      {stage > 0 ? <AbsoluteFill style={{ background: 'radial-gradient(700px 360px at 960px 470px, rgba(217,255,0,0.28), rgba(217,255,0,0.1) 55%, rgba(217,255,0,0) 75%)', opacity: stage * 2 }} /> : null}
      {vig > 0 ? <AbsoluteFill style={{ background: 'radial-gradient(1400px 900px at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.7) 100%)', opacity: vig * 5 }} /> : null}
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: BRAND.font, fontSize: 148, fontWeight: 900, color: '#fff', letterSpacing: `${spacing}em`, display: 'flex' }}>
            {LETTERS.map((ch, i) => {
              const delay = Math.round(42 + i * 1.8);
              const t = interpolate(f, [delay, delay + 8], [0, 1], { ...CL, easing: Easing.bezier(0.2, 0.75, 0.3, 1) });
              return <span key={i} style={{ opacity: t, transform: `translateY(${(1 - t) * 28}px) scale(${1.35 - 0.35 * t})`, filter: `blur(${(1 - t) * 8}px)`, display: 'inline-block', whiteSpace: 'pre' }}>{ch}</span>;
            })}
          </div>
          <div style={{ position: 'relative', height: 6, width: 260, margin: '30px auto 0' }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 3, background: LIME, boxShadow: `0 0 20px ${LIME}`, transform: `scaleX(${rule})` }} />
            {ext > 0 && extF > 0 ? (<>
              <div style={{ position: 'absolute', top: 2.5, height: 1, right: '100%', width: 190 * ext, background: LIME, opacity: extF }} />
              <div style={{ position: 'absolute', top: 2.5, height: 1, left: '100%', width: 190 * ext, background: LIME, opacity: extF }} />
            </>) : null}
          </div>
          <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff', marginTop: 28, opacity: tag }}>Every creative tool, one place.</div>
          <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 30, color: LIME, marginTop: 14, opacity: url }}>smartvid.app</div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
