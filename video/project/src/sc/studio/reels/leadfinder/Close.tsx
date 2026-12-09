// marker-underline-title (close). Demo kept: title rises 36px / 22 f out-cubic, underline starts after a beat-and-a-half settle (f32), 10 f
// left-to-right clip reveal with outQuad ease 2.2, variable-width seeded polygon (mulberry32 77), mid-axis rising left->right (follows the italic
// word), ~0.1em below the baseline. Adapted: dark skin (white title, lime marker), copy = "Every creative tool, one place." + smartvid.app.
import React, { useId } from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';

const mulberry32 = (a: number) => () => { let t = (a += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const buildStroke = (len: number, seed: number) => {
  const rand = mulberry32(seed); const N = 40; const top: string[] = []; const bot: string[] = [];
  const wob = Array.from({ length: N + 1 }, () => rand() - 0.5);
  for (let i = 0; i <= N; i++) {
    const t = i / N; const x = t * len;
    const mid = 19 - t * 9 + Math.sin(t * Math.PI * 1.6 + 0.4) * 2.6 + wob[i] * 1.6;
    const wBase = 14 + Math.sin(t * Math.PI) * 6 - Math.max(0, t - 0.86) * 46;
    const w = Math.max(2.2, wBase + wob[i] * 3);
    top.push(`${x.toFixed(1)},${(mid - w / 2).toFixed(1)}`); bot.push(`${x.toFixed(1)},${(mid + w / 2).toFixed(1)}`);
  }
  return `M${top.join('L')}L${bot.reverse().join('L')}Z`;
};

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const id = `rev-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const LEN = 600;
  const en = interpolate(f, [0, 22], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const eo = 1 - Math.pow(1 - en, 3);
  const draw = interpolate(f, [32, 42], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const dE = 1 - Math.pow(1 - draw, 2.2);
  const url = interpolate(f, [58, 72], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: BRAND.bg, alignItems: 'center', justifyContent: 'center', fontFamily: BRAND.font }}>
      <div style={{ opacity: Math.min(1, en * 1.6), transform: `translateY(${(1 - eo) * 36}px)`, textAlign: 'center', fontWeight: 900, fontSize: 124, lineHeight: 1.12, letterSpacing: '-0.02em', color: '#fff' }}>
        <div>Every creative tool,</div>
        <div>
          <span style={{ fontStyle: 'italic', position: 'relative', display: 'inline-block' }}>
            one place.
            <svg width={LEN} height={44} viewBox={`0 0 ${LEN} 44`} style={{ position: 'absolute', left: -14, bottom: -22, overflow: 'visible' }}>
              <defs><clipPath id={id}><rect x={0} y={-20} width={dE * (LEN + 6)} height={60} /></clipPath></defs>
              {draw > 0 && <path d={buildStroke(LEN, 77)} fill={BRAND.lime} clipPath={`url(#${id})`} />}
            </svg>
          </span>
        </div>
      </div>
      <div style={{ position: 'absolute', bottom: 120, opacity: url, fontWeight: 900, fontSize: 52, color: BRAND.lime, letterSpacing: 1 }}>smartvid.app</div>
    </AbsoluteFill>
  );
};
