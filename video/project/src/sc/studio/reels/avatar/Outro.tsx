// outro-group-photo-launch ported from demos/outro/outro-group-photo-launch/OutroGroupPhotoLaunch.tsx (1920x1080, 1:1).
// Kept: 9 elements fly in from the four sides (cue 4, then every 3 f, 12 f flight, offsets 360-500 px, bezier(.34,1.4,.44,1) real overshoot, rot x2 -> settled within +-5 deg, scale x1.12 -> 1,
// 8% ghost trail blur 8, 6 f accent glow .35 -> 0, render order = cue order), wordmark letter-press letters delay 42+i*1.8 (8 f), rule 58-70 with 190 px extension lines 8 f then fade, tagline 68-80,
// everyone steps back at 42-50 (-12% opacity, -8% saturate), crane perspective(1400) rotateX 4 -> 0 + scale 1.06 -> 1 over 40 f then +0.035 push, background blur 0 -> 14 over 24 f,
// opening light sweep 2-14 f, stage light 42/50/58 f 0 -> .5 -> .25, vignette 42-54, 20 deterministic dust motes, sign-off hold > 30 f, fade out last 12 f.
// Skin: dark scrim instead of warm paper, lime accent glow/rule/dust, Inter 900 wordmark. The 9 flyers are real crops, one per step shown in the film (controls and the result frame).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BG, BRAND, CL, Crop, LIME, Shot } from './common';

const FLY = Easing.bezier(0.34, 1.4, 0.44, 1);
const CRANE = Easing.bezier(0.3, 0, 0.2, 1);
type El = { file: string; r: [number, number, number, number]; s: number; cx: number; cy: number; rot: number; dx: number; dy: number; cue: number };
// render order = cue order; one flyer per chapter (upload, prompt, audio, native audio, advanced, result) + hero, generate, advanced button
const ELS: El[] = [
  { file: 'overview', r: [108, 97, 1292, 196], s: 0.45, cx: 960, cy: 120, rot: 0, dx: 0, dy: -160, cue: 4 },
  { file: 'source-video-image-upload', r: [135, 387, 1238, 133], s: 0.42, cx: 400, cy: 270, rot: -4, dx: -500, dy: 0, cue: 7 },
  { file: 'prompt-optional', r: [135, 387, 1238, 152], s: 0.42, cx: 1520, cy: 270, rot: 3, dx: 500, dy: 0, cue: 10 },
  { file: 'audio-for-lip-sync', r: [135, 435, 1238, 86], s: 0.42, cx: 400, cy: 830, rot: 3, dx: -420, dy: 300, cue: 13 },
  { file: 'native-audio-toggle', r: [135, 448, 1238, 60], s: 0.42, cx: 1480, cy: 800, rot: -3, dx: 450, dy: 280, cue: 16 },
  { file: 'advanced-options', r: [141, 706, 1225, 100], s: 0.4, cx: 960, cy: 960, rot: 2, dx: 0, dy: 320, cue: 19 },
  { file: 'advanced-options', r: [239, 642, 118, 50], s: 1.4, cx: 190, cy: 520, rot: -5, dx: -380, dy: 0, cue: 22 },
  { file: 'source-video-image-upload', r: [1224, 646, 142, 40], s: 1.4, cx: 1740, cy: 520, rot: 4, dx: 380, dy: 0, cue: 25 },
  { file: 'result-actions', r: [126, 171, 1256, 470], s: 0.2, cx: 1760, cy: 960, rot: 2.5, dx: 360, dy: 240, cue: 28 },
];
const LETTERS = 'Avatar Studio'.split('');
const DUST = Array.from({ length: 20 }, (_, i) => ({ x: (i * 439 + 137) % 1920, y0: (i * 613 + 271) % 1080, rise: 0.3 + (i % 5) * 0.11, sa: 9 + (i % 4) * 5, sf: 0.022 + (i % 3) * 0.008, ph: (i * 0.83) % (Math.PI * 2), size: 2 + (i % 3) * 0.5, op: 0.2 + ((i * 7) % 5) * 0.06 }));

export const OutroReel: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const blur = interpolate(f, [0, 24], [0, 14], { ...CL, easing: Easing.bezier(0.4, 0, 0.4, 1) });
  const rule = interpolate(f, [58, 70], [0, 1], { ...CL, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const tag = interpolate(f, [68, 80], [0, 1], CL);
  const fadeOut = interpolate(f, [D - 12, D], [1, 0], CL);
  const recede = interpolate(f, [42, 50], [0, 1], CL);
  const craneT = interpolate(f, [0, 40], [0, 1], { ...CL, easing: CRANE });
  const pushT = interpolate(f, [40, D], [0, 1], CL);
  const camScale = 1.06 - 0.06 * craneT + 0.035 * pushT;
  const camTilt = 4 * (1 - craneT);
  const sweepX = interpolate(f, [2, 14], [-700, 2020], { ...CL, easing: Easing.bezier(0.4, 0, 0.6, 1) });
  const sweepOp = interpolate(f, [2, 5, 11, 14], [0, 0.12, 0.12, 0], CL);
  const stage = interpolate(f, [42, 50, 58], [0, 0.5, 0.25], CL);
  const vig = interpolate(f, [42, 54], [0, 0.1], CL);
  const ext = interpolate(f, [58, 66], [0, 1], { ...CL, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const extFade = interpolate(f, [66, 72], [1, 0], CL);
  const spacing = interpolate(f, [62, 66], [-0.01, 0.005], { ...CL, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  return (
    <AbsoluteFill style={{ background: BG, opacity: fadeOut, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `perspective(1400px) rotateX(${camTilt}deg) scale(${camScale})`, transformOrigin: '50% 45%' }}>
        <div style={{ position: 'absolute', left: 240, top: 120, filter: `blur(${blur}px)`, opacity: 0.4, transform: 'scale(1.25)', transformOrigin: '50% 50%' }}><Shot file="overview" /></div>
        <AbsoluteFill style={{ background: 'radial-gradient(1200px 800px at 50% 48%, rgba(5,7,11,0.82), rgba(5,7,11,0.6) 60%, rgba(5,7,11,0.45))' }} />
        <AbsoluteFill>
          {ELS.map((el, k) => {
            if (f < el.cue) return null;
            const w = el.r[2] * el.s, h = el.r[3] * el.s;
            const t = interpolate(f, [el.cue, el.cue + 12], [0, 1], { ...CL, easing: FLY });
            const lin = interpolate(f, [el.cue, el.cue + 12], [0, 1], CL);
            const op = interpolate(f, [el.cue, el.cue + 3], [0, 1], CL);
            const x = el.dx * (1 - t), y = el.dy * (1 - t), rot = el.rot * (2 - t), sc = 1.12 - 0.12 * t;
            const air = Math.max(0, 1 - t);
            const sh = `0 ${10 + 26 * air}px ${24 + 46 * air}px rgba(0,0,0,${0.4 + 0.2 * air}), 0 0 0 3px ${LIME}`;
            const glow = interpolate(f, [el.cue + 12, el.cue + 18], [0.35, 0], CL);
            const showGlow = f >= el.cue + 12 && f < el.cue + 18;
            const gr = w * 0.5;
            const tr = `translate(${x}px,${y}px) rotate(${rot}deg) scale(${sc})`;
            return (
              <div key={k}>
                {lin > 0.05 && lin < 0.95 ? <div style={{ position: 'absolute', left: el.cx - w / 2, top: el.cy - h / 2, transform: `translate(${x + el.dx * 0.08}px,${y + el.dy * 0.08}px) rotate(${rot}deg) scale(${sc})`, opacity: 0.2 * (1 - lin), filter: 'blur(8px)' }}><Crop file={el.file} r={el.r} scale={el.s} /></div> : null}
                <div style={{ position: 'absolute', left: el.cx - w / 2, top: el.cy - h / 2, transform: tr, opacity: op * (1 - 0.12 * recede), filter: `saturate(${1 - 0.08 * recede})`, boxShadow: sh, borderRadius: 10 }}>
                  <Crop file={el.file} r={el.r} scale={el.s} />
                </div>
                {showGlow ? <div style={{ position: 'absolute', left: el.cx - gr, top: el.cy - gr, width: gr * 2, height: gr * 2, borderRadius: '50%', background: `radial-gradient(circle, ${LIME}e6, ${LIME}00 70%)`, opacity: glow }} /> : null}
              </div>
            );
          })}
        </AbsoluteFill>
      </AbsoluteFill>
      <AbsoluteFill>
        {DUST.map((d, i) => {
          const y = (((d.y0 - f * d.rise) % 1080) + 1080) % 1080;
          const x = d.x + Math.sin(f * d.sf + d.ph) * d.sa;
          return <div key={i} style={{ position: 'absolute', left: x, top: y, width: d.size * 1.5, height: d.size * 1.5, borderRadius: '50%', background: LIME, opacity: d.op }} />;
        })}
      </AbsoluteFill>
      {sweepOp > 0 ? <AbsoluteFill style={{ mixBlendMode: 'overlay' }}><div style={{ position: 'absolute', top: 0, bottom: 0, left: sweepX - 300, width: 600, background: 'linear-gradient(90deg, rgba(240,255,170,0), rgba(240,255,170,1) 50%, rgba(240,255,170,0))', opacity: sweepOp }} /></AbsoluteFill> : null}
      {stage > 0 ? <AbsoluteFill style={{ background: 'radial-gradient(700px 360px at 960px 470px, rgba(217,255,0,0.35), rgba(217,255,0,0.1) 55%, rgba(217,255,0,0) 75%)', opacity: stage }} /> : null}
      {vig > 0 ? <AbsoluteFill style={{ background: 'radial-gradient(1400px 900px at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.8) 100%)', opacity: vig * 4 }} /> : null}
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ textAlign: 'center', marginTop: -40 }}>
          <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 148, color: '#fff', letterSpacing: `${spacing}em`, display: 'flex', justifyContent: 'center', textShadow: '0 6px 40px rgba(0,0,0,.6)' }}>
            {LETTERS.map((ch, i) => {
              const delay = Math.round(42 + i * 1.8);
              const t = interpolate(f, [delay, delay + 8], [0, 1], { ...CL, easing: Easing.bezier(0.2, 0.75, 0.3, 1) });
              return <span key={i} style={{ opacity: t, transform: `translateY(${(1 - t) * 28}px) scale(${1.35 - 0.35 * t})`, filter: `blur(${(1 - t) * 8}px)`, display: 'inline-block', whiteSpace: 'pre' }}>{ch}</span>;
            })}
          </div>
          <div style={{ position: 'relative', height: 6, width: 260, margin: '34px auto 0' }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 3, background: LIME, boxShadow: `0 0 20px ${LIME}`, transform: `scaleX(${rule})` }} />
            {ext > 0 && extFade > 0 ? (<>
              <div style={{ position: 'absolute', top: 2.5, height: 1, right: '100%', width: 190 * ext, background: LIME, opacity: extFade }} />
              <div style={{ position: 'absolute', top: 2.5, height: 1, left: '100%', width: 190 * ext, background: LIME, opacity: extFade }} />
            </>) : null}
          </div>
          <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 40, color: '#fff', marginTop: 34, opacity: tag }}>Every creative tool, one place.</div>
          <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 30, color: LIME, marginTop: 14, opacity: tag, letterSpacing: 2 }}>smartvid.app</div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
