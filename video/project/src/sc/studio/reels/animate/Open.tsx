// blur-slide (opening). Kept from the demo: per-word progress p = seg(window, i*gap, i*gap+.32, outCubic) drives opacity = p, translateY lerp(p, dy, 0),
// blur (1-p)*10 on ONE shared p; title window seg(t,.06,.62) gap .055 dy 40, 34px/800; subtitle window seg(t,.34,.9) gap .04 dy 26, 14px/400,
// staggered (32f overlap) not queued; word split with a .32em flex gap; 114f timeline in 480x270 design space (DesignStage); tail hold after 103f.
// Changed: copy = "Animate Studio" (2 words) / "Every creative tool, one place." (5 words, same as the demo subtitle), text lifted to the top third; below it the real
// overview screenshot rises with the SAME blur/y/opacity single-p grammar (window .3-.62) so step 1 is shown; colours lime-neutral; Inter.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { DesignStage, E, lerp, seg } from '../../../Motion';
import { ChapterPill, NAME, Shot } from './common';

const Line: React.FC<{ words: string[]; tLine: number; gap: number; dy: number; style: React.CSSProperties }> = ({ words, tLine, gap, dy, style }) => (
  <div style={{ display: 'flex', gap: '0.32em', ...style }}>
    {words.map((w, i) => {
      const p = seg(tLine, i * gap, i * gap + 0.32, E.outCubic);
      return <span key={i} style={{ opacity: p, transform: `translateY(${lerp(p, dy, 0)}px)`, filter: `blur(${(1 - p) * 10}px)` }}>{w}</span>;
    })}
  </div>
);

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 113);
  const cp = seg(t, 0.3, 0.62, E.outCubic);
  return (
    <AbsoluteFill>
    <DesignStage bg={BRAND.bg}>
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: 'radial-gradient(ellipse 60% 50% at 50% 30%, rgba(217,255,0,0.07), transparent 70%)' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 22, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <Line words={NAME.split(' ')} tLine={seg(t, 0.06, 0.62)} gap={0.055} dy={40}
            style={{ fontWeight: 900, fontSize: 34, lineHeight: 1.15, fontFamily: BRAND.font, color: '#f4f7ff', letterSpacing: '-0.5px' }} />
          <Line words={'Every creative tool, one place.'.split(' ')} tLine={seg(t, 0.34, 0.9)} gap={0.04} dy={26}
            style={{ fontWeight: 400, fontSize: 14, lineHeight: 1.4, fontFamily: BRAND.font, color: '#aab3cc' }} />
        </div>
        {/* real overview screenshot (1440x900 css = 360x225 design units) */}
        <div style={{ position: 'absolute', left: 60, top: 108, width: 360, height: 225, opacity: cp, transform: `translateY(${lerp(cp, 26, 0)}px)`, filter: `blur(${(1 - cp) * 10}px)`, borderRadius: 7, overflow: 'hidden', boxShadow: `0 0 0 0.75px ${BRAND.lime}, 0 0 34px rgba(217,255,0,0.22)` }}>
          <Shot file="overview" k={0.25} style={{ width: 360, height: 225 }} />
        </div>
      </div>
    </DesignStage>
    <ChapterPill n={1} at={70} />
    </AbsoluteFill>
  );
};
