// speed-ramp-freeze (result), freeze-annotate form ported from demos/rhythm/speed-ramp-freeze/FreezeAnnotateReal.tsx. Kept (all tuned): src remap 0-45 flow -> 45-100 hard freeze (slope 0, instant, no ease)
// -> 100-135 thaw (1.4x compensation, src 45->94), the rail pans at 22px per src unit class speed (here 30), marker ellipse drawn in 8f (dashoffset) f52-60 with feTurbulence scale 7 hand-wobble,
// arrow 6f f60-66, annotation fades 8f at f96-104, target card sharp and centred at the freeze. Changed: no result clips exist for this studio, so the rail is the studio's own 7 real step
// screenshots (1100px cards, pitch 1180), the freeze lands on the Export screenshot and the marker circles its lime Export tab; amber marker -> lime; after the thaw the rail keeps gliding and eases to a stop
// (the shot is 14 beats = 207f; the demo's 135f are kept as the first 135f). 'Result' label top centre.
import React, { useId } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Shot, STEPS, clamp } from './common';

const CW = 1100, CH = 688, PITCH = 1180, TI = 6, SPEED = 40;
const X0 = 960 - CW / 2 - TI * PITCH + 45 * SPEED;
const C = 1100;

export const Freeze: React.FC = () => {
  const f = useCurrentFrame();
  const rid = `rough-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const tail = interpolate(f, [135, 207], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const s = f <= 135 ? interpolate(f, [0, 45, 100, 135], [0, 45, 45, 94], clamp) : 94 + 18 * tail;
  const dx = s * SPEED;
  const draw = interpolate(f, [52, 60], [0, 1], clamp);
  const arrow = interpolate(f, [60, 66], [0, 1], clamp);
  const fade = interpolate(f, [96, 104], [1, 0], clamp);
  const left = (i: number) => X0 + i * PITCH - dx;
  const cx = left(TI) + 242 * (CW / 1440), cy = (1080 - CH) / 2 + 146 * (CH / 900);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 6, display: 'flex', justifyContent: 'center', zIndex: 5 }}>
        <div style={{ padding: '12px 34px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 30, color: '#fff', transform: 'scale(0.78)', transformOrigin: 'center top' }}>Result</div>
      </div>
      {Array.from({ length: 10 }, (_, i) => {
        const l = left(i);
        if (l > 1920 || l + CW < 0) return null;
        const file = STEPS[i % 7].file;
        return (
          <div key={i} style={{ position: 'absolute', left: l, top: (1080 - CH) / 2, width: CW, height: CH, borderRadius: 18, overflow: 'hidden', boxShadow: i === TI ? `0 0 0 3px ${BRAND.lime}, 0 0 36px ${BRAND.lime}66` : '0 10px 30px rgba(0,0,0,.5)' }}>
            <Shot file={file} k={CW / 1440} />
          </div>
        );
      })}
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: fade }}>
        <defs>
          <filter id={rid}><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="7" result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale="7" /></filter>
        </defs>
        <ellipse cx={cx} cy={cy} rx={64} ry={34} fill="none" stroke={BRAND.lime} strokeWidth={8} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - draw)} transform={`rotate(-6 ${cx} ${cy})`} filter={`url(#${rid})`} />
        <path d={`M ${cx + 360} ${cy + 280} Q ${cx + 240} ${cy + 150} ${cx + 80} ${cy + 52}`} fill="none" stroke={BRAND.lime} strokeWidth={8} strokeLinecap="round" strokeDasharray={520} strokeDashoffset={520 * (1 - arrow)} filter={`url(#${rid})`} />
      </svg>
    </AbsoluteFill>
  );
};
