import React, { useId } from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { BG, CL, LIME, STUDIO_NAME } from './common';

// marker-underline-title (demo kept): title lands (22f, from 36px below, out-cubic), pause, then a 10f left-to-right marker stroke
// (clip-reveal of a variable-width polygon: thin ends, full middle, rough edge from a seeded PRNG), tilted left-low/right-high with the
// italic keyword, hugging the baseline. Title and underline never move together.
const mulberry32 = (a: number) => () => { let t = (a += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const FS = 168, K = FS / 118;
const buildStroke = (len: number, seed: number) => {
  const rand = mulberry32(seed); const N = 56; const top: string[] = [], bot: string[] = [];
  const wob = Array.from({ length: N + 1 }, () => rand() - 0.5);
  const rise = 9 * (len / 252); // same tilt angle as the tuned demo
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = t * len;
    const mid = (19 * K - t * rise) + Math.sin(t * Math.PI * 1.6 + 0.4) * 2.6 * K + wob[i] * 1.6 * K;
    const wBase = (14 + Math.sin(t * Math.PI) * 6 - Math.max(0, t - 0.86) * 46) * K;
    const w = Math.max(2.2 * K, wBase + wob[i] * 3 * K);
    top.push(`${x.toFixed(1)},${(mid - w / 2).toFixed(1)}`); bot.push(`${x.toFixed(1)},${(mid + w / 2).toFixed(1)}`);
  }
  return `M${top.join('L')}L${bot.reverse().join('L')}Z`;
};

export const CLOSE_UNDERLINE = 32;
export const CloseTitle: React.FC = () => {
  const f = useCurrentFrame();
  const id = `mk-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [w1, w2] = STUDIO_NAME.split(' ');
  const LEN = 505;
  const enter = interpolate(f, [0, 22], [0, 1], CL);
  const eo = 1 - Math.pow(1 - enter, 3);
  const draw = interpolate(f, [CLOSE_UNDERLINE, CLOSE_UNDERLINE + 10], [0, 1], CL);
  const drawE = 1 - Math.pow(1 - draw, 2.2);
  const tag = interpolate(f, [46, 58], [0, 1], CL);
  const url = interpolate(f, [56, 68], [0, 1], CL);
  return (
    <AbsoluteFill style={{ background: BG, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 260, top: 230, width: 1400, height: 620, background: 'radial-gradient(ellipse at center, rgba(217,255,0,0.07) 0%, rgba(0,0,0,0) 66%)', filter: 'blur(28px)' }} />
      <div style={{ textAlign: 'center', fontFamily: BRAND.font }}>
        <div style={{ opacity: Math.min(1, enter * 1.6), transform: `translateY(${(1 - eo) * 36}px)`, fontWeight: 900, fontSize: FS, color: '#fff', lineHeight: 1.12, letterSpacing: '-0.02em' }}>
          {w1}{' '}
          <span style={{ fontStyle: 'italic', position: 'relative', display: 'inline-block' }}>
            {w2}
            <svg width={LEN} height={64} viewBox={`0 0 ${LEN} 64`} style={{ position: 'absolute', left: -10, bottom: -34, overflow: 'visible' }}>
              <defs><clipPath id={id}><rect x={0} y={-30} width={drawE * (LEN + 8)} height={110} /></clipPath></defs>
              {draw > 0 && <path d={buildStroke(LEN, 77)} fill={LIME} clipPath={`url(#${id})`} />}
            </svg>
          </span>
        </div>
        <div style={{ marginTop: 58, fontWeight: 900, fontSize: 46, color: 'rgba(255,255,255,0.86)', opacity: tag, transform: `translateY(${(1 - tag) * 14}px)` }}>Every creative tool, one place.</div>
        <div style={{ marginTop: 30, fontWeight: 900, fontSize: 40, color: LIME, opacity: url, transform: `translateY(${(1 - url) * 14}px)` }}>smartvid.app</div>
      </div>
    </AbsoluteFill>
  );
};
