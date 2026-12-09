// outro-group-photo-launch (outro) ported from demos/outro/outro-group-photo-launch/OutroGroupPhotoLaunch.tsx (1920x1080, 1:1), shot = 118 f (demo 145 f; the timeline is untouched, the shot simply ends in its fade
// at 118 so the wordmark still holds ~34 f). Kept (all tuned): 9 elements, cue 4 then every 3 f, 12 f flight, offsets 360-500 px, bezier(.34,1.4,.44,1) real overshoot, rot x2 -> settled (+-5deg), scale x1.12 -> 1,
// 8% ghost trail (blur 8), 6 f accent glow .35 -> 0, render order = cue order; everyone steps back at f42-50 (-12% opacity, -8% saturate); crane perspective(1400) rotateX 4 -> 0 + scale 1.06 -> 1 over 40 f then +.035 push;
// background blur 0 -> 14 over 24 f; opening light sweep f2-14 (peak .12), stage light 42/50/58 -> 0/.5/.25, vignette 42-54, 20 index-derived dust motes, letter-press letters delay 42+i*1.8 (8 f), rule 58-70 with 190 px
// extension lines (8 f, fade 66-72), letter-spacing breath 62-66, tagline 68-80, fade out the last 12 f. No caption (outro stays clean).
// Changed: warm paper scrim -> dark #05070b scrim, amber glow/rule/dust -> lime, serif wordmark -> Inter 900 "Text to Video" (studio name) with smartvid.app as sign-off; flyers are real crops, one or more per step shown.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BG, BRAND, CL, Crop, ID, LIME, NAME, Rect, cropSize, R, stepFile } from './common';
import { GuideImg } from '../../StudioFilm';

const FLY = Easing.bezier(0.34, 1.4, 0.44, 1);
const CRANE = Easing.bezier(0.3, 0, 0.2, 1);
type El = { file: string; r: Rect; k: number; cx: number; cy: number; rot: number; dx: number; dy: number; cue: number };
const ELS: El[] = [
  { file: stepFile(1), r: R.hero, k: 0.55, cx: 960, cy: 100, rot: 0, dx: 0, dy: -160, cue: 4 },
  { file: stepFile(1), r: R.f1, k: 1.1, cx: 270, cy: 320, rot: -5, dx: -500, dy: 0, cue: 7 },
  { file: stepFile(2), r: R.p2, k: 1.1, cx: 1650, cy: 320, rot: 4, dx: 500, dy: 0, cue: 10 },
  { file: stepFile(2), r: R.p4, k: 1.1, cx: 270, cy: 760, rot: 3, dx: -400, dy: 300, cue: 13 },
  { file: stepFile(3), r: R.cta, k: 0.6, cx: 1500, cy: 780, rot: -3, dx: 450, dy: 260, cue: 16 },
  { file: stepFile(4), r: R.f4, k: 1.1, cx: 1650, cy: 540, rot: 2, dx: 380, dy: 0, cue: 19 },
  { file: stepFile(4), r: R.reimaginedHead, k: 0.5, cx: 620, cy: 960, rot: 2, dx: 0, dy: 320, cue: 22 },
  { file: stepFile(2), r: R.p5, k: 1.1, cx: 270, cy: 540, rot: -4, dx: -380, dy: 0, cue: 25 },
  { file: stepFile(4), r: R.f3, k: 1.1, cx: 1400, cy: 940, rot: -2, dx: 360, dy: 280, cue: 28 },
];
const LETTERS = NAME.split('');
const DUST = Array.from({ length: 20 }, (_, i) => ({ x: (i * 439 + 137) % 1920, y0: (i * 613 + 271) % 1080, rise: 0.3 + (i % 5) * 0.11, sa: 9 + (i % 4) * 5, sf: 0.022 + (i % 3) * 0.008, ph: (i * 0.83) % (Math.PI * 2), size: 2 + (i % 3) * 0.5, op: 0.2 + ((i * 7) % 5) * 0.06 }));

export const Close: React.FC<{ D: number }> = ({ D }) => {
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
  const vignette = interpolate(f, [42, 54], [0, 0.1], CL);
  const ext = interpolate(f, [58, 66], [0, 1], { ...CL, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const extFade = interpolate(f, [66, 72], [1, 0], CL);
  const spacing = interpolate(f, [62, 66], [-0.01, 0.005], { ...CL, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  return (
    <AbsoluteFill style={{ background: BG, opacity: fadeOut }}>
      <AbsoluteFill style={{ transform: `perspective(1400px) rotateX(${camTilt}deg) scale(${camScale})`, transformOrigin: '50% 45%' }}>
        <AbsoluteFill style={{ filter: `blur(${blur}px)` }}>
          <GuideImg studio={ID} file={stepFile(1)} style={{ width: 1920, height: 1200, maxWidth: 'none', position: 'absolute', left: 0, top: -60 }} />
        </AbsoluteFill>
        <AbsoluteFill style={{ background: 'radial-gradient(1200px 800px at 50% 48%, rgba(5,7,11,0.86), rgba(5,7,11,0.7) 60%, rgba(5,7,11,0.55))' }} />
        <AbsoluteFill>
          {ELS.map((el, idx) => {
            if (f < el.cue) return null;
            const [w, h] = cropSize(el.r, el.k);
            const t = interpolate(f, [el.cue, el.cue + 12], [0, 1], { ...CL, easing: FLY });
            const lin = interpolate(f, [el.cue, el.cue + 12], [0, 1], CL);
            const op = interpolate(f, [el.cue, el.cue + 3], [0, 1], CL);
            const x = el.dx * (1 - t), y = el.dy * (1 - t), rot = el.rot * (2 - t), sc = 1.12 - 0.12 * t;
            const air = Math.max(0, 1 - t);
            const shadow = `0 0 0 2px ${LIME}99, 0 ${10 + 26 * air}px ${24 + 46 * air}px rgba(0,0,0,${0.45 + 0.2 * air})`;
            const glow = interpolate(f, [el.cue + 12, el.cue + 18], [0.35, 0], CL);
            const showGlow = f >= el.cue + 12 && f < el.cue + 18;
            const glowR = w * 0.5;
            return (
              <div key={idx}>
                {lin > 0.05 && lin < 0.95 ? (
                  <div style={{ position: 'absolute', left: el.cx - w / 2, top: el.cy - h / 2, transform: `translate(${x + el.dx * 0.08}px, ${y + el.dy * 0.08}px) rotate(${rot}deg) scale(${sc})`, opacity: 0.2 * (1 - lin), filter: 'blur(8px)' }}>
                    <Crop file={el.file} r={el.r} k={el.k} radius={14} />
                  </div>
                ) : null}
                <div style={{ position: 'absolute', left: el.cx - w / 2, top: el.cy - h / 2, width: w, height: h, transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${sc})`, borderRadius: 14, boxShadow: shadow, opacity: op * (1 - 0.12 * recede), filter: `saturate(${1 - 0.08 * recede})` }}>
                  <Crop file={el.file} r={el.r} k={el.k} radius={14} />
                </div>
                {showGlow ? <div style={{ position: 'absolute', left: el.cx - glowR, top: el.cy - glowR, width: glowR * 2, height: glowR * 2, borderRadius: '50%', background: `radial-gradient(circle, ${LIME}e6, ${LIME}00 70%)`, opacity: glow, mixBlendMode: 'screen' }} /> : null}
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
      {sweepOp > 0 ? (
        <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen' }}>
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: sweepX - 300, width: 600, background: 'linear-gradient(90deg, rgba(240,255,190,0), rgba(240,255,190,1) 50%, rgba(240,255,190,0))', opacity: sweepOp }} />
        </AbsoluteFill>
      ) : null}
      {stage > 0 ? <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(700px 360px at 960px 470px, rgba(217,255,0,0.4), rgba(217,255,0,0.12) 55%, rgba(217,255,0,0) 75%)', opacity: stage }} /> : null}
      {vignette > 0 ? <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(1400px 900px at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.7) 100%)', opacity: vignette }} /> : null}
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', pointerEvents: 'none' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 132, color: '#fff', letterSpacing: `${spacing}em`, display: 'flex', justifyContent: 'center' }}>
            {LETTERS.map((ch, i) => {
              const delay = Math.round(42 + i * 1.8);
              const t = interpolate(f, [delay, delay + 8], [0, 1], { ...CL, easing: Easing.bezier(0.2, 0.75, 0.3, 1) });
              return <span key={i} style={{ opacity: t, transform: `translateY(${(1 - t) * 28}px) scale(${1.35 - 0.35 * t})`, filter: `blur(${(1 - t) * 8}px)`, display: 'inline-block', whiteSpace: 'pre' }}>{ch}</span>;
            })}
          </div>
          <div style={{ position: 'relative', height: 6, width: 260, margin: '34px auto 0' }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 3, background: LIME, boxShadow: `0 0 18px ${LIME}`, transform: `scaleX(${rule})` }} />
            {ext > 0 && extFade > 0 ? (
              <>
                <div style={{ position: 'absolute', top: 2.5, height: 1, right: '100%', width: 190 * ext, background: LIME, opacity: extFade }} />
                <div style={{ position: 'absolute', top: 2.5, height: 1, left: '100%', width: 190 * ext, background: LIME, opacity: extFade }} />
              </>
            ) : null}
          </div>
          <div style={{ fontFamily: BRAND.font, fontWeight: 800, fontSize: 36, letterSpacing: '0.14em', color: '#fff', marginTop: 30, opacity: tag * 0.9 }}>smartvid.app</div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
