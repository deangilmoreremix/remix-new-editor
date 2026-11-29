// Port of video-shotcraft card `avatar-bracket-carousel` (demos/ui-entrance/avatar-bracket-carousel).
// Kept from the demo: 480x270 design coords (DesignStage), 92x92 bracket with the four hard-coded corner paths,
// STEP=76, pos = sum of three equal-interval E.spring(k,0.25) switches, d=|k-pos| drives
// scale max(.5,1-.38d), opacity max(0,1-.62d), blur min(3,2.4d), translateY (k-pos)*STEP, stagger-in 0.02+k*0.03..0.12+k*0.03,
// bracket breath = min(1, sum sin(seg(window .1)*PI)) * 0.07. The same SWITCH list feeds pos AND breath.
// Changed: portraits are real slices of the captured Character banner (same person, four roles), skin = #05070b + lime,
// no sentence / role labels (the lead adds the label), switch starts snapped so each portrait lands on a beat (3, 5, 7),
// switch window 22f -> 18f at 2-beat spacing (rest stays ~12f like the demo); the rest of D is a still hold.
import React from 'react';
import { useCurrentFrame, Img, staticFile } from 'remotion';
import { BRAND, beatF } from '../beat';
import { DesignStage, E, seg } from '../Motion';
import { Slice } from '../Slice';

export const AVATAR_BEATS = 10; // ~148f
const SWITCH_BEATS = [3, 5, 7]; // equal 2-beat interval; a portrait lands on each beat
const LEAD = 5; // frames from switch start to the spring's first arrival (k~.25 of the 18f window)
const WIN = 18; // switch travel window (f)
const PULSE = 11; // breath window (f), demo 0.1 of 156f ~ 15.6f scaled by 18/22
const ENTER0 = 3; // stagger-in starts (f)

export const AVATAR_SFX_HINTS = SWITCH_BEATS.map((b) => ({ at: beatF(b), kind: 'pop' as const, note: 'portrait lands in the bracket' }));

// Portraits cut from the baked Character banner (page css px). Aspect 1:1 each.
const PORTRAITS = [
  { rect: { x: 1774, y: 99, w: 116, h: 116 }, bg: '#14161c' }, // leather jacket
  { rect: { x: 1527, y: 99, w: 116, h: 116 }, bg: '#14161c' }, // thinking
  { rect: { x: 1531, y: 250, w: 108, h: 108 }, bg: '#14161c' }, // cyber
  { rect: { x: 1654, y: 250, w: 108, h: 108 }, bg: '#14161c' }, // pink braid
];

const CORNERS = ['M4,26 L4,4 L26,4', 'M66,4 L88,4 L88,26', 'M88,66 L88,88 L66,88', 'M26,88 L4,88 L4,66'];
const STEP = 76;
const AV = 58;

export const AvatarBracketCarousel: React.FC<{ D: number }> = ({ D }) => {
  const frame = useCurrentFrame();
  const starts = SWITCH_BEATS.map((b) => beatF(b) - LEAD);

  let pos = 0;
  starts.forEach((s0) => {
    pos += E.spring(Math.min(1, Math.max(0, (frame - s0) / WIN)), 0.25);
  });
  let breath = 0;
  starts.forEach((s0) => {
    breath += Math.sin(Math.min(1, Math.max(0, (frame - s0) / PULSE)) * Math.PI);
  });
  const enter = (k: number) => seg(frame, ENTER0 + k * 4, ENTER0 + 14 + k * 4);
  const bracketIn = seg(frame, 0, 12, E.outCubic);
  const fadeOut = seg(frame, D - 6, D - 1);
  const pulse = Math.min(1, breath);

  return (
    <DesignStage bg={BRAND.bg}>
      <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden', opacity: 1 - fadeOut }}>
        <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 150px 110px at 50% 50%, rgba(217,255,0,${0.10 + pulse * 0.06}) 0%, rgba(217,255,0,0) 100%)` }} />
        <div style={{ position: 'absolute', left: 240 - 46, top: 135 - 46, width: 92, height: 92 }}>
          <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 }}>
            {PORTRAITS.map((p, k) => {
              const d = Math.abs(k - pos);
              const sc = Math.max(0.5, 1 - d * 0.38);
              const op = Math.max(0, 1 - d * 0.62);
              return (
                <div key={k} style={{
                  position: 'absolute', left: -AV / 2, top: -AV / 2, width: AV, height: AV, borderRadius: 14, overflow: 'hidden',
                  background: p.bg, boxShadow: '0 6px 18px rgba(0,0,0,.5)',
                  transform: `translateY(${(k - pos) * STEP}px) scale(${sc})`,
                  opacity: op * enter(k), filter: `blur(${Math.min(3, d * 2.4)}px)`,
                }}>
                  <div style={{ transform: `scale(${AV / p.rect.w})`, transformOrigin: 'top left', width: p.rect.w, height: p.rect.h }}>
                    <Img src={staticFile(`textures/live/char-p${k}.png`)} style={{ width: p.rect.w, height: p.rect.h, display: "block" }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ position: 'absolute', inset: 0, zIndex: 3, opacity: bracketIn, transform: `scale(${(0.92 + 0.08 * bracketIn) * (1 + pulse * 0.07)})` }}>
            <svg width={92} height={92} viewBox="0 0 92 92" style={{ overflow: 'visible', filter: `drop-shadow(0 0 ${3 + pulse * 3}px rgba(217,255,0,${0.55 + pulse * 0.25}))` }}>
              {CORNERS.map((d, i) => (
                <path key={i} d={d} fill="none" stroke={BRAND.lime} strokeWidth={4} strokeLinecap="round" />
              ))}
            </svg>
          </div>
        </div>
      </div>
    </DesignStage>
  );
};
