// outro-group-photo-launch (demos/outro/outro-group-photo-launch), re-skinned for smartvid.app.
// Kept from the demo: fly-in cues (4 + 3f each, 12f, bezier(0.34,1.4,0.44,1)), ghost trail, landing glow, recede 42-50,
// crane 4deg->0 over 40f then slow push, light sweep 2-14f, stage light 42/50/58, 20 deterministic dust motes,
// letterpress letters delay=42+i*1.8 (8f), rule 58-70 + 190px extension lines, spacing breath 62-66, background blur 0->14 in 24f.
// Changed: paper/ink -> #05070b + lime; 9 fake elements -> 8 real Slice cuts of captured pages; serif wordmark -> stack mark + smartvid.app (Inter 900).
// No caption/tagline (card: outro stays clean). Fade-out is the last 8f so the loop restarts from black.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { PageCam2D } from '../PageCam2D';
import { Slice, pageH } from '../Slice';
import { BRAND, beatF } from '../beat';

export const OUTRO_BEATS = 10;
export const SLAM_FRAME = 50; // first letters have landed (letters start at 42, 8f each): the stamp
export const OUTRO_SFX_HINTS: { at: number; kind: 'whoosh' | 'impact' | 'riser' | 'sparkle' | 'pop' | 'click'; note: string }[] = [
  { at: 4, kind: 'riser', note: 'riser-cine rises through the assembling group photo, peaks at the slam' },
  { at: SLAM_FRAME, kind: 'impact', note: 'impact-deep-whoosh pinned to the wordmark stamp (loudest hit of the film)' },
  { at: 61, kind: 'sparkle', note: 'sparkle on the rule growing under the wordmark' },
];

const { lime: LIME, bg: BG, font: FONT } = BRAND;
const FLY_EASE = Easing.bezier(0.34, 1.4, 0.44, 1);
const CRANE_EASE = Easing.bezier(0.3, 0, 0.2, 1);
const clampOpt = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const WORD = 'smartvid.app';
const DOT = WORD.indexOf('.');
const FS = 150;
const ICON = 132;

type FlyEl = { key: string; page: string; rect: { x: number; y: number; w: number; h: number }; cx: number; cy: number; scale: number; rot: number; dx: number; dy: number; cue: number };

// render order = cue order (later arrivals stack on top). All slices are real captures of the app.
const ELS: FlyEl[] = [
  { key: 'composer', page: 'video', rect: { x: 100, y: 365, w: 1788, h: 180 }, cx: 960, cy: 92, scale: 0.62, rot: 0, dx: 0, dy: -240, cue: 4 },
  { key: 'removebg', page: 'edit', rect: { x: 552, y: 365, w: 433, h: 244 }, cx: 270, cy: 360, scale: 0.8, rot: -5, dx: -500, dy: 0, cue: 7 },
  { key: 'colorize', page: 'edit', rect: { x: 1454, y: 689, w: 433, h: 244 }, cx: 1650, cy: 360, scale: 0.8, rot: 4, dx: 500, dy: 0, cue: 10 },
  { key: 'tmpl2', page: 'templates', rect: { x: 1180, y: 702, w: 348, h: 212 }, cx: 1650, cy: 800, scale: 0.85, rot: -3, dx: 450, dy: 260, cue: 13 },
  { key: 'enhance', page: 'edit', rect: { x: 1003, y: 689, w: 433, h: 244 }, cx: 270, cy: 800, scale: 0.8, rot: 3, dx: -400, dy: 300, cue: 16 },
  { key: 'tmpl1', page: 'templates', rect: { x: 460, y: 702, w: 348, h: 212 }, cx: 790, cy: 925, scale: 0.8, rot: 2, dx: 0, dy: 320, cue: 19 },
  { key: 'character', page: 'character', rect: { x: 1290, y: 100, w: 600, h: 260 }, cx: 960, cy: 268, scale: 0.78, rot: -1.5, dx: 0, dy: -240, cue: 22 },
  { key: 'storyboard', page: 'apps', rect: { x: 1540, y: 1165, w: 348, h: 212 }, cx: 1140, cy: 925, scale: 0.8, rot: -2, dx: 380, dy: 0, cue: 25 },
];

const DUST = Array.from({ length: 20 }, (_, i) => ({
  x: (i * 439 + 137) % 1920, y0: (i * 613 + 271) % 1080, rise: 0.3 + (i % 5) * 0.11,
  swayAmp: 9 + (i % 4) * 5, swayFreq: 0.022 + (i % 3) * 0.008, phase: (i * 0.83) % (Math.PI * 2),
  size: 2 + (i % 3) * 0.5, opacity: 0.15 + ((i * 7) % 5) * 0.05,
}));

export const StackMarkSvg: React.FC<{ size: number }> = ({ size }) => (
  <div style={{ width: size, height: size, background: '#fff', borderRadius: size * 0.25, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 ${size * 0.1}px ${size * 0.3}px rgba(0,0,0,.5)` }}>
    <svg width={size * 0.75} height={size * 0.75} viewBox="0 0 24 24" fill="none">
      <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="black" />
      <path d="M2 17L12 22L22 17" stroke="black" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2 12L12 17L22 12" stroke="black" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </div>
);

export const OutroGroupPhotoLaunch: React.FC<{ D: number }> = ({ D }) => {
  const frame = useCurrentFrame();
  const duration = D;

  const blur = interpolate(frame, [0, 24], [0, 14], { ...clampOpt, easing: Easing.bezier(0.4, 0, 0.4, 1) });
  const rule = interpolate(frame, [58, 70], [0, 1], { ...clampOpt, easing: CRANE_EASE });
  const fadeOut = interpolate(frame, [duration - 10, duration - 1], [1, 0], clampOpt);
  const recede = interpolate(frame, [42, 50], [0, 1], clampOpt);
  const craneT = interpolate(frame, [0, 40], [0, 1], { ...clampOpt, easing: CRANE_EASE });
  const pushT = interpolate(frame, [40, duration], [0, 1], clampOpt);
  const camScale = 1.06 - 0.06 * craneT + 0.035 * pushT;
  const camTilt = 4 * (1 - craneT);
  const sweepX = interpolate(frame, [2, 14], [-700, 2020], { ...clampOpt, easing: Easing.bezier(0.4, 0, 0.6, 1) });
  const sweepOpacity = interpolate(frame, [2, 5, 11, 14], [0, 0.12, 0.12, 0], clampOpt);
  const stageLight = interpolate(frame, [42, 50, 58], [0, 0.5, 0.25], clampOpt);
  const vignette = interpolate(frame, [42, 54], [0, 0.1], clampOpt);
  const ruleExt = interpolate(frame, [58, 66], [0, 1], { ...clampOpt, easing: CRANE_EASE });
  const ruleExtFade = interpolate(frame, [66, 72], [1, 0], clampOpt);
  const wordSpacing = interpolate(frame, [62, 66], [-0.03, -0.02], { ...clampOpt, easing: CRANE_EASE });

  return (
    <AbsoluteFill style={{ background: BG, opacity: fadeOut }}>
      <AbsoluteFill style={{ transform: `perspective(1400px) rotateX(${camTilt}deg) scale(${camScale})`, transformOrigin: '50% 45%' }}>
        <PageCam2D src="textures/live/video-full.png" pageH={pageH('video')} keys={[{ frame: 0, cx: 960, cy: 700, zoom: 0.75 }]} blur={blur} bg={BG} />
        <AbsoluteFill style={{ background: 'radial-gradient(1200px 800px at 50% 48%, rgba(5,7,11,0.82), rgba(5,7,11,0.7) 60%, rgba(5,7,11,0.55))', pointerEvents: 'none' }} />
        <AbsoluteFill style={{ pointerEvents: 'none' }}>
          {ELS.map((el) => {
            if (frame < el.cue) return null;
            const t = interpolate(frame, [el.cue, el.cue + 12], [0, 1], { ...clampOpt, easing: FLY_EASE });
            const opacity = interpolate(frame, [el.cue, el.cue + 3], [0, 1], clampOpt);
            const x = el.dx * (1 - t), y = el.dy * (1 - t);
            const rot = el.rot * (2 - t);
            const scale = el.scale * (1.12 - 0.12 * t);
            const air = Math.max(0, 1 - t);
            const shadow = `0 ${10 + 26 * air}px ${24 + 46 * air}px rgba(0,0,0,${0.5 + 0.2 * air}), 0 0 0 1.5px rgba(217,255,0,0.55), 0 0 18px rgba(217,255,0,0.18)`;
            const linT = interpolate(frame, [el.cue, el.cue + 12], [0, 1], clampOpt);
            const showGhost = linT > 0.05 && linT < 0.95;
            const glow = interpolate(frame, [el.cue + 12, el.cue + 18], [0.35, 0], clampOpt);
            const showGlow = frame >= el.cue + 12 && frame < el.cue + 18;
            const glowR = el.rect.w * el.scale * 0.5;
            const box = { position: 'absolute', left: el.cx - el.rect.w / 2, top: el.cy - el.rect.h / 2, width: el.rect.w, height: el.rect.h, transformOrigin: 'center center' } as const;
            return (
              <div key={el.key}>
                {showGhost ? (
                  <div style={{ ...box, transform: `translate(${x + el.dx * 0.08}px, ${y + el.dy * 0.08}px) rotate(${rot}deg) scale(${scale})`, opacity: 0.2 * Math.max(0, 1 - linT), filter: 'blur(8px)' }}>
                    <Slice page={el.page} rect={el.rect} radius={16} />
                  </div>
                ) : null}
                <div style={{ ...box, transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${scale})`, borderRadius: 16, boxShadow: shadow, opacity: opacity * (1 - 0.12 * recede), filter: `saturate(${1 - 0.08 * recede})` }}>
                  <Slice page={el.page} rect={el.rect} radius={16} />
                </div>
                {showGlow ? (
                  <div style={{ position: 'absolute', left: el.cx - glowR, top: el.cy - glowR, width: glowR * 2, height: glowR * 2, borderRadius: '50%', background: 'radial-gradient(circle, rgba(217,255,0,0.9), rgba(217,255,0,0) 70%)', opacity: glow, mixBlendMode: 'screen' }} />
                ) : null}
              </div>
            );
          })}
        </AbsoluteFill>
      </AbsoluteFill>

      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        {DUST.map((d, i) => {
          const y = (((d.y0 - frame * d.rise) % 1080) + 1080) % 1080;
          const x = d.x + Math.sin(frame * d.swayFreq + d.phase) * d.swayAmp;
          return <div key={i} style={{ position: 'absolute', left: x, top: y, width: d.size, height: d.size, borderRadius: '50%', background: LIME, opacity: d.opacity }} />;
        })}
      </AbsoluteFill>

      {sweepOpacity > 0 ? (
        <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen' }}>
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: sweepX - 300, width: 600, background: 'linear-gradient(90deg, rgba(217,255,0,0), rgba(217,255,0,1) 50%, rgba(217,255,0,0))', opacity: sweepOpacity }} />
        </AbsoluteFill>
      ) : null}

      {stageLight > 0 ? (
        <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(700px 360px at 960px 540px, rgba(217,255,0,0.28), rgba(217,255,0,0.08) 55%, rgba(217,255,0,0) 75%)', opacity: stageLight }} />
      ) : null}
      {vignette > 0 ? (
        <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(1400px 900px at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.7) 100%)', opacity: vignette }} />
      ) : null}

      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', pointerEvents: 'none' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
            {(() => {
              const t = interpolate(frame, [42, 50], [0, 1], { ...clampOpt, easing: Easing.bezier(0.2, 0.75, 0.3, 1) });
              return (
                <div style={{ opacity: t, transform: `scale(${1.35 - 0.35 * t})`, filter: `blur(${(1 - t) * 8}px)` }}>
                  <StackMarkSvg size={ICON} />
                </div>
              );
            })()}
            <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: FS, lineHeight: 1, letterSpacing: `${wordSpacing}em`, display: 'flex' }}>
              {WORD.split('').map((ch, i) => {
                const delay = Math.round(42 + (i + 1) * 1.8);
                const t = interpolate(frame, [delay, delay + 8], [0, 1], { ...clampOpt, easing: Easing.bezier(0.2, 0.75, 0.3, 1) });
                return (
                  <span key={i} style={{ color: i >= DOT ? LIME : '#fff', opacity: t, transform: `translateY(${(1 - t) * 28}px) scale(${1.35 - 0.35 * t})`, filter: `blur(${(1 - t) * 8}px)`, display: 'inline-block', whiteSpace: 'pre' }}>{ch}</span>
                );
              })}
            </div>
          </div>
          <div style={{ position: 'relative', height: 6, width: 260, margin: '34px auto 0' }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 3, background: LIME, transform: `scaleX(${rule})`, boxShadow: '0 0 16px rgba(217,255,0,0.6)' }} />
            {ruleExt > 0 && ruleExtFade > 0 ? (
              <>
                <div style={{ position: 'absolute', top: 2.5, height: 1, right: '100%', width: 190 * ruleExt, background: LIME, opacity: ruleExtFade }} />
                <div style={{ position: 'absolute', top: 2.5, height: 1, left: '100%', width: 190 * ruleExt, background: LIME, opacity: ruleExtFade }} />
              </>
            ) : null}
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
export const OUTRO_FRAMES = beatF(OUTRO_BEATS);
