// brand-ink-open (typography) ported from demos/typography/brand-ink-open/BrandInkOpen.tsx.
// Kept (all tuned): crosshair v 0->9f / h 8->18f / fade 24->34f; letterpress glyphs delay 10+i*3, 12f, scale 1.6->1 + blur 6->0, glint;
// kicker typewriter 0.7f/char from f28, block cursor 2f blink; wordmark complete + still 67->97 (30 f hold), exit 97->104 (lift 40px, shrink 12%, fade).
// Changed: paper/amber/serif skin -> #05070b / lime / Inter 900; WORDMARK = studio name, kicker = the brand line; cursor stops blinking at 95f as in the demo.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { studioById } from '../../data';
import { clamp } from './common';

const WORDMARK = studioById('image').name;
const KICKER = 'Every creative tool, one place.';

export const Open: React.FC = () => {
  const frame = useCurrentFrame();
  const vDraw = interpolate(frame, [0, 9], [100, 0], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const hDraw = interpolate(frame, [8, 18], [100, 0], { ...clamp, easing: Easing.linear });
  const crossFade = interpolate(frame, [24, 34], [1, 0], clamp);

  const perChar = 0.7, kickStart = 28;
  const kickChars = Math.floor(Math.max(0, frame - kickStart) / perChar);
  const kickDone = kickStart + KICKER.length * perChar;
  const cursorOn = frame < kickStart ? false : frame < kickDone ? true : frame > 95 ? false : Math.floor((frame - kickDone) / 2) % 2 === 0;

  const brandOut = interpolate(frame, [97, 104], [0, 1], { ...clamp, easing: Easing.bezier(0.4, 0, 0.5, 1) });

  return (
    <AbsoluteFill style={{ backgroundColor: BRAND.bg, justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ textAlign: 'center', opacity: 1 - brandOut, transform: `translateY(${-brandOut * 40}px) scale(${1 - brandOut * 0.12})` }}>
        <svg width={72} height={72} viewBox="0 0 64 64" style={{ display: 'block', margin: '0 auto 38px', opacity: crossFade, filter: `drop-shadow(0 0 10px ${BRAND.lime}aa)` }}>
          <line x1={32} y1={2} x2={32} y2={62} stroke={BRAND.lime} strokeWidth={5} strokeLinecap="round" pathLength={100} strokeDasharray={100} strokeDashoffset={vDraw} />
          <line x1={2} y1={32} x2={62} y2={32} stroke={BRAND.lime} strokeWidth={5} strokeLinecap="round" pathLength={100} strokeDasharray={100} strokeDashoffset={hDraw} />
        </svg>
        <div style={{ fontFamily: BRAND.font, fontSize: 170, fontWeight: 900, color: '#fff', letterSpacing: '-0.02em', lineHeight: 1, whiteSpace: 'pre', display: 'inline-flex', alignItems: 'flex-end' }}>
          {WORDMARK.split('').map((ch, i) => {
            const delay = 10 + i * 3;
            const t = interpolate(frame, [delay, delay + 12], [0, 1], { ...clamp, easing: Easing.bezier(0.2, 0.7, 0.25, 1) });
            const gc = delay + 12;
            const glint = interpolate(frame, [gc - 4, gc, gc + 4], [0, 1, 0], clamp);
            return (
              <span key={i} style={{ position: 'relative', display: 'inline-block', opacity: t, transform: `scale(${1.6 - 0.6 * t})`, transformOrigin: 'center bottom', filter: `blur(${(1 - t) * 6}px)` }}>
                {ch === ' ' ? ' ' : ch}
                <span style={{ position: 'absolute', left: '50%', bottom: -8, transform: 'translateX(-50%)', width: `${glint * 100}%`, height: 3, background: BRAND.lime, opacity: glint, borderRadius: 2, boxShadow: `0 0 14px ${BRAND.lime}` }} />
              </span>
            );
          })}
        </div>
        <div style={{ fontFamily: BRAND.font, fontWeight: 600, fontSize: 38, letterSpacing: '0.04em', color: 'rgba(255,255,255,0.7)', marginTop: 40, height: 44, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <span style={{ whiteSpace: 'pre' }}>{KICKER.slice(0, kickChars)}</span>
          <span style={{ display: 'inline-block', width: 18, height: 34, marginLeft: 6, background: BRAND.lime, opacity: cursorOn ? 0.9 : 0 }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
