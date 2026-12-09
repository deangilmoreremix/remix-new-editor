// brand-ink-open (opening). Kept from the demo (BrandInkOpen.tsx, frames 0-104): crosshair drawn by pathLength dashoffset (vertical 0-9f bezier(.3,0,.2,1),
// horizontal 8-18f linear, fade 24-34f); wordmark glyph by glyph delay 10+i*3 / 12f, scale 1.6->1 origin center bottom + blur 6->0 + opacity, glint underline;
// kicker typewriter 0.7f/char from f28 with a block cursor blinking on a 2f period, stopped at f95; whole lockup rests 1 s+ (wordmark done f31, exit f97);
// exit 7f: lift 40px + shrink 12% + fade, bezier(.4,0,.5,1).
// Changed: paper skin (#faf7f2/ink/amber, serif) -> near-black #05070b / white / lime, Inter 900; wordmark "Apps" (4 glyphs, so it completes earlier and the hold is longer);
// kicker = "Every creative tool, one place." (no uppercase mono, Inter 700); no screenshot in the open (step 1 follows on the next beat).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { NAME, TAG } from './common';

export const Open: React.FC = () => {
  const frame = useCurrentFrame();
  const c = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  const vDraw = interpolate(frame, [0, 9], [100, 0], { ...c, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const hDraw = interpolate(frame, [8, 18], [100, 0], { ...c, easing: Easing.linear });
  const crossFade = interpolate(frame, [24, 34], [1, 0], c);
  const perChar = 0.7, kickStart = 28;
  const kickChars = Math.floor(Math.max(0, frame - kickStart) / perChar);
  const kickDone = kickStart + TAG.length * perChar;
  const cursorOn = frame < kickStart ? false : frame < kickDone ? true : frame > 95 ? false : Math.floor((frame - kickDone) / 2) % 2 === 0;
  const out = interpolate(frame, [97, 104], [0, 1], { ...c, easing: Easing.bezier(0.4, 0, 0.5, 1) });
  return (
    <AbsoluteFill style={{ background: BRAND.bg, justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 55% 45% at 50% 48%, rgba(217,255,0,0.07), transparent 70%)' }} />
      <div style={{ textAlign: 'center', opacity: 1 - out, transform: `translateY(${-out * 40}px) scale(${1 - out * 0.12})` }}>
        <svg width={84} height={84} viewBox="0 0 64 64" style={{ display: 'block', margin: '0 auto 40px', opacity: crossFade }}>
          <line x1={32} y1={2} x2={32} y2={62} stroke={BRAND.lime} strokeWidth={5} strokeLinecap="round" pathLength={100} strokeDasharray={100} strokeDashoffset={vDraw} />
          <line x1={2} y1={32} x2={62} y2={32} stroke={BRAND.lime} strokeWidth={5} strokeLinecap="round" pathLength={100} strokeDasharray={100} strokeDashoffset={hDraw} />
        </svg>
        <div style={{ fontFamily: BRAND.font, fontSize: 230, fontWeight: 900, color: '#fff', letterSpacing: '-0.03em', lineHeight: 1, whiteSpace: 'pre', display: 'inline-flex', alignItems: 'flex-end' }}>
          {NAME.split('').map((ch, i) => {
            const delay = 10 + i * 3;
            const t = interpolate(frame, [delay, delay + 12], [0, 1], { ...c, easing: Easing.bezier(0.2, 0.7, 0.25, 1) });
            const g = delay + 12;
            const glint = interpolate(frame, [g - 4, g, g + 4], [0, 1, 0], c);
            return (
              <span key={i} style={{ position: 'relative', display: 'inline-block', opacity: t, transform: `scale(${1.6 - 0.6 * t})`, transformOrigin: 'center bottom', filter: `blur(${(1 - t) * 6}px)` }}>
                {ch}
                <span style={{ position: 'absolute', left: '50%', bottom: -10, transform: 'translateX(-50%)', width: `${glint * 100}%`, height: 5, background: BRAND.lime, opacity: glint, borderRadius: 3 }} />
              </span>
            );
          })}
        </div>
        <div style={{ fontFamily: BRAND.font, fontWeight: 700, fontSize: 38, letterSpacing: '0.04em', color: 'rgba(255,255,255,0.72)', marginTop: 44, height: 46, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <span style={{ whiteSpace: 'pre' }}>{TAG.slice(0, kickChars)}</span>
          <span style={{ display: 'inline-block', width: 16, height: 36, marginLeft: 6, background: BRAND.lime, opacity: cursorOn ? 0.9 : 0 }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
