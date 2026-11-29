// Port of video-shotcraft card `marker-underline-title` (demos/typography/marker-underline-title).
// Kept from the demo: title block rises 36px with outCubic over 22f (opacity enter*1.6), underline draws
// f32 -> f42 (10f, left to right via clip, ease 1-(1-x)^2.2), mulberry32(77) stroke polygon (variable width,
// rough edge, mid-axis rising left-to-right: 19 -> 10), 40 segments, sits at bottom -20 (demo px @118px font).
// The demo's px values are scaled by s = fontSize/118 so the stroke keeps its proportion to the word.
// Changed: font (Inter 900, -0.03em), white text on #05070b, lime stroke, our copy, 5f fade-out.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND, beatF } from '../beat';
import { TITLE_BEATS, TITLE_SFX_HINTS } from './TitleBlurSlide';

export { TITLE_BEATS, TITLE_SFX_HINTS };
export const TITLE_MARKER_FRAMES = beatF(TITLE_BEATS);

const mulberry32 = (a: number) => () => {
  let t = (a += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Demo stroke, unchanged (demo units), length = len.
const buildStroke = (len: number, seed: number) => {
  const rand = mulberry32(seed);
  const N = 40;
  const top: string[] = [];
  const bot: string[] = [];
  const wob = Array.from({ length: N + 1 }, () => rand() - 0.5);
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = t * len;
    const mid = 19 - t * 9 + Math.sin(t * Math.PI * 1.6 + 0.4) * 2.6 + wob[i] * 1.6;
    const wBase = 14 + Math.sin(t * Math.PI) * 6 - Math.max(0, t - 0.86) * 46;
    const w = Math.max(2.2, wBase + wob[i] * 3);
    top.push(`${x.toFixed(1)},${(mid - w / 2).toFixed(1)}`);
    bot.push(`${x.toFixed(1)},${(mid + w / 2).toFixed(1)}`);
  }
  return `M${top.join('L')}L${bot.reverse().join('L')}Z`;
};

const FONT = 168; // fills the frame (~1700px wide line); demo font was 118
const S = FONT / 118;

export const TitleMarkerUnderline: React.FC<{ D: number }> = ({ D }) => {
  const frame = useCurrentFrame();
  const wordRef = useRef<HTMLSpanElement>(null);
  const [wordW, setWordW] = useState(560);
  useLayoutEffect(() => { if (wordRef.current) setWordW(wordRef.current.offsetWidth); }, []);

  const enter = interpolate(frame, [0, 22], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const eo = 1 - Math.pow(1 - enter, 3);
  const titleY = (1 - eo) * 36 * S;
  const titleOp = Math.min(1, enter * 1.6);

  const draw = interpolate(frame, [32, 42], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const drawE = 1 - Math.pow(1 - draw, 2.2);
  const exit = interpolate(frame, [D - 6, D - 1], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const LEN = Math.round(wordW / S + 12 + 4); // demo units: word + 12 left overhang + ~ right overhang
  const path = buildStroke(LEN, 77);

  return (
    <AbsoluteFill style={{ background: BRAND.bg, alignItems: 'center', justifyContent: 'center', opacity: exit }}>
      <div style={{
        opacity: titleOp, transform: `translateY(${titleY}px)`, whiteSpace: 'nowrap',
        fontFamily: BRAND.font, fontWeight: 900, fontSize: FONT, color: BRAND.text,
        textAlign: 'center', lineHeight: 1.12, letterSpacing: '-0.03em',
      }}>
        From idea to{' '}
        <span ref={wordRef} style={{ fontStyle: 'italic', position: 'relative', display: 'inline-block' }}>
          timeline
          <svg width={LEN * S} height={44 * S} viewBox={`0 0 ${LEN} 44`}
            style={{ position: 'absolute', left: -12 * S, bottom: -20 * S, overflow: 'visible' }}>
            <defs>
              <clipPath id="marker-reveal">
                <rect x={0} y={-20} width={drawE * (LEN + 6)} height={60} />
              </clipPath>
            </defs>
            {draw > 0 && <path d={path} fill={BRAND.lime} clipPath="url(#marker-reveal)" />}
          </svg>
        </span>
        .
      </div>
    </AbsoluteFill>
  );
};
