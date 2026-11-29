// Port of video-shotcraft card `blur-slide` (demos/typography/blur-slide, BlurSlide.tsx).
// Kept from the demo: ONE progress p per word drives opacity, translateY and blur (same outCubic),
// title window seg(t,0.06,0.62) on the demo's 114f timeline (7f -> 71f), word gap 0.055 (~3.5f),
// word window 0.32 (~20f), dy 40, blur 10 (designed on the 480x270 stage, scaled by DesignStage),
// word-level split with gap 0.32em. Changed: font (Inter 900, -0.03em, ~4x the demo size), white text,
// last word lime, no subtitle (copy is exactly one string), 5f fade-out at the end.
import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND, beatF } from '../beat';
import { DesignStage, E, lerp, seg } from '../Motion';

export const TITLE_BEATS = 6;
export const TITLE_SFX_HINTS = [
  { at: 8, kind: 'whoosh', note: 'blur-slide: soft whoosh as the first word lands' },
  { at: 34, kind: 'sparkle', note: 'blur-slide: tiny sparkle when the lime word is set' },
];

const WORDS = ['Edit.', 'Animate.', 'Finish.'];
const DEMO_FRAMES = 114; // the demo's timeline; its t maps 0..1 over these frames

export const TitleBlurSlide: React.FC<{ D: number }> = ({ D }) => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / (DEMO_FRAMES - 1));
  const tLine = seg(t, 0.06, 0.62);
  const exit = interpolate(frame, [D - 6, D - 1], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: exit }}>
      <DesignStage bg={BRAND.bg} raster="zoom">
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          <div style={{
            display: 'flex', gap: '0.32em', whiteSpace: 'nowrap',
            fontFamily: BRAND.font, fontWeight: 900, fontSize: 40, lineHeight: 1.15, letterSpacing: '-0.03em', color: BRAND.text,
          }}>
            {WORDS.map((w, i) => {
              const p = seg(tLine, i * 0.055, i * 0.055 + 0.32, E.outCubic);
              return (
                <span key={i} style={{
                  opacity: p,
                  transform: `translateY(${lerp(p, 40, 0)}px)`,
                  filter: `blur(${(1 - p) * 10}px)`,
                  color: i === WORDS.length - 1 ? BRAND.lime : BRAND.text,
                }}>{w}</span>
              );
            })}
          </div>
        </div>
      </DesignStage>
    </div>
  );
};

export const TITLE_BLUR_FRAMES = beatF(TITLE_BEATS);
