// lead-word-zoom-assemble (typography), ported from demos/typography/lead-word-zoom-assemble/LeadWordZoomAssemble.tsx.
// Kept (all tuned): INITIAL_SCALE 2.3, HOLD 12 f with PUSH_SCALE 1.06, ONE shared ZOOM_EASE bezier(.5,0,.05,1) for the scale-back (12 f) and the slide (24 f), slideDistance = lineWidth*(0.5-leadRatio),
// transform-origin pinned at (lead-word centre %, measured baseline px) via a zero-size inline-block ruler + delayRender, trailing words pushed in 0.5em (WORD_DELAY 6, STAGGER 4, 12 f, WORD_EASE bezier(.22,.8,.36,1)) with a 2 f fade,
// word spaces outside the inline-block, independent CSS scale/translate props, lift f34-50 (-56 px) with the subline in the SAME window, 22 f still, crash-zoom (scale 1.2, blur 9, opacity .45, in-quad) in the last 12 f.
// Changed: copy = "Video to Video" (lead word "Video", accent on the last word), skin = bg #05070b + lime, Inter 900 at 150 px (the demo's 96 px at 600 would be small in a 1920 frame); subline = "Every creative tool, one place.";
// the 22 f still is stretched to fill the shot (shot is longer than the demo's 84 f); the crash stays at the shot's last 12 f.
import React, { Fragment, useEffect, useRef, useState } from 'react';
import { AbsoluteFill, continueRender, delayRender, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { BRAND } from '../../../beat';
import { NAME, clamp } from './common';

const FONT_SIZE = 150, INITIAL_SCALE = 2.3, HOLD = 12, PUSH_SCALE = 1.06, RECEDE = 12, ASSEMBLE = 24, WORD_DELAY = 6, WORD_STAGGER = 4, WORD_DURATION = 12, WORD_PUSH = 0.5, WORD_FADE = 2;
const LIFT: [number, number] = [34, 50], LIFT_DISTANCE = -56, CRASH_FRAMES = 12, CRASH_SCALE = 0.2, CRASH_BLUR = 9;
const PUSH_EASE = Easing.bezier(0.25, 1, 0.5, 1), ZOOM_EASE = Easing.bezier(0.5, 0, 0.05, 1), WORD_EASE = Easing.bezier(0.22, 0.8, 0.36, 1);
const SUB = 'Every creative tool, one place.';

const TextReveal: React.FC = () => {
  const frame = useCurrentFrame();
  const lineRef = useRef<HTMLSpanElement>(null), leadRef = useRef<HTMLSpanElement>(null), baseRef = useRef<HTMLSpanElement>(null);
  const [handle] = useState(() => delayRender('lead-word-zoom-assemble: measure'));
  const [m, setM] = useState<{ lineWidth: number; leadRatio: number; baseline: number } | null>(null);
  useEffect(() => {
    const line = lineRef.current, lead = leadRef.current;
    if (!line || !lead) { continueRender(handle); return; }
    setM({ lineWidth: line.offsetWidth, leadRatio: (lead.offsetLeft + lead.offsetWidth / 2) / line.offsetWidth, baseline: baseRef.current?.offsetTop ?? line.offsetHeight * 0.8 });
  }, [handle]);
  useEffect(() => { if (m) continueRender(handle); }, [m, handle]);
  const words = NAME.split(' ');
  const leadRatio = m?.leadRatio ?? 0.14, lineWidth = m?.lineWidth ?? 960, baseline = m?.baseline ?? FONT_SIZE * 0.88;
  const slide = lineWidth * (0.5 - leadRatio);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <span ref={lineRef} style={{ position: 'relative', display: 'inline-block', fontSize: FONT_SIZE, fontWeight: 900, color: '#fff', letterSpacing: '-0.03em', lineHeight: 1.1, whiteSpace: 'nowrap', fontFamily: BRAND.font, transformOrigin: `${leadRatio * 100}% ${baseline}px`,
        scale: interpolate(frame, [0, HOLD], [INITIAL_SCALE, INITIAL_SCALE * PUSH_SCALE], { ...clamp, easing: PUSH_EASE }) + interpolate(frame, [HOLD, HOLD + RECEDE], [0, 1 - INITIAL_SCALE * PUSH_SCALE], { ...clamp, easing: ZOOM_EASE }),
        translate: `${interpolate(frame, [HOLD, HOLD + ASSEMBLE], [slide, 0], { ...clamp, easing: ZOOM_EASE })}px`, opacity: m ? 1 : 0, textRendering: 'geometricPrecision' }}>
        {words.map((w, i) => {
          const lead = i === 0;
          const ps = HOLD + WORD_DELAY + (i - 1) * WORD_STAGGER;
          const op = lead ? interpolate(frame, [0, 6], [0, 1], clamp) : interpolate(frame, [ps, ps + WORD_FADE], [0, 1], clamp);
          return (
            <Fragment key={i}>
              <span ref={lead ? leadRef : undefined} style={{ display: 'inline-block', opacity: op, color: i === words.length - 1 ? BRAND.lime : undefined, translate: lead ? undefined : `${interpolate(frame, [ps, ps + WORD_DURATION], [WORD_PUSH * FONT_SIZE, 0], { ...clamp, easing: WORD_EASE })}px` }}>{w}</span>
              {i < words.length - 1 ? ' ' : null}
            </Fragment>
          );
        })}
        <span ref={baseRef} style={{ display: 'inline-block', width: 0, height: 0 }} />
      </span>
    </AbsoluteFill>
  );
};

export const Open: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const lift = interpolate(frame, LIFT, [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const crash = interpolate(frame, [durationInFrames - CRASH_FRAMES, durationInFrames - 1], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) });
  return (
    <AbsoluteFill style={{ background: `radial-gradient(48% 42% at 20% 24%, ${BRAND.lime}1f 0%, transparent 70%), radial-gradient(50% 44% at 82% 84%, rgba(120,160,255,0.14) 0%, transparent 70%), ${BRAND.bg}`, fontFamily: BRAND.font }}>
      <AbsoluteFill style={{ transform: `scale(${1 + crash * CRASH_SCALE})`, filter: crash > 0.01 ? `blur(${crash * CRASH_BLUR}px)` : undefined, opacity: 1 - crash * 0.55 }}>
        <AbsoluteFill style={{ transform: `translateY(${lift * LIFT_DISTANCE}px)` }}><TextReveal /></AbsoluteFill>
        <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', marginTop: 70, textAlign: 'center', fontSize: 44, fontWeight: 700, color: '#aab2bd', opacity: lift, transform: `translateY(${(1 - lift) * 16}px)` }}>{SUB}</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
