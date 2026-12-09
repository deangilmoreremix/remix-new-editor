// CLOSE: marker-underline-title (typography). Kept from MarkerUnderlineTitle.tsx: title enters from +36px (22f, outCubic, opacity enter*1.6), the marker waits a beat after the
// title settles and draws f32..42 (10f) left -> right through a clip window with ease 1-(1-x)^2.2; the stroke polygon (40 segments, mulberry32 seed 77) has a slightly rising centre line
// (left low, right high, following the italic), widest mid-stroke, tapered tip, noisy edge; it sits right under the italic word's baseline.
// Changed: dark skin (white Inter 900 title on #05070b, lime marker), the italic keyword is the studio's second word, stroke geometry scaled by font ratio (170/118); smartvid.app fades in after the stroke.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { BRAND } from '../../../beat';
import { LIME, STUDIO_NAME } from './common';

export const closeSfx = (): StudioSfx[] => [{ at: 4, src: 'swoosh-quick', vol: 0.28 }, { at: 32, src: 'sweep-fast', vol: 0.26 }];
const mulberry32 = (a: number) => () => { let t = (a += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const buildStroke = (len: number, seed: number, sf: number) => {
  const rand = mulberry32(seed); const N = 40; const top: string[] = []; const bot: string[] = [];
  const wob = Array.from({ length: N + 1 }, () => rand() - 0.5);
  for (let i = 0; i <= N; i++) {
    const t = i / N; const x = t * len;
    const mid = (19 - t * 9 + Math.sin(t * Math.PI * 1.6 + 0.4) * 2.6 + wob[i] * 1.6) * sf;
    const w = Math.max(2.2, (14 + Math.sin(t * Math.PI) * 6 - Math.max(0, t - 0.86) * 46 + wob[i] * 3) * sf);
    top.push(`${x.toFixed(1)},${(mid - w / 2).toFixed(1)}`); bot.push(`${x.toFixed(1)},${(mid + w / 2).toFixed(1)}`);
  }
  return `M${top.join('L')}L${bot.reverse().join('L')}Z`;
};
const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

export const MarkerClose: React.FC = () => {
  const f = useCurrentFrame();
  const [a, b] = STUDIO_NAME.split(' ');
  const FS = 190, sf = FS / 118, LEN = 880;
  const enter = interpolate(f, [0, 22], [0, 1], cl);
  const eo = 1 - Math.pow(1 - enter, 3);
  const draw = interpolate(f, [32, 42], [0, 1], cl);
  const drawE = 1 - Math.pow(1 - draw, 2.2);
  const url = interpolate(f, [58, 72], [0, 1], cl);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ opacity: Math.min(1, enter * 1.6), transform: `translateY(${(1 - eo) * 36}px)`, fontFamily: BRAND.font, fontWeight: 900, fontSize: FS, color: '#fff', textAlign: 'center', lineHeight: 1.08, letterSpacing: '-0.03em' }}>
        <div>{a}</div>
        <div style={{ fontStyle: 'italic', position: 'relative', display: 'inline-block' }}>
          {b}
          <svg width={LEN} height={44 * sf} viewBox={`0 0 ${LEN} ${44 * sf}`} style={{ position: 'absolute', left: -14, bottom: -20 * sf, overflow: 'visible' }}>
            <defs><clipPath id="cm-reveal"><rect x={0} y={-20 * sf} width={drawE * (LEN + 6)} height={60 * sf} /></clipPath></defs>
            {draw > 0 && <path d={buildStroke(LEN, 77, sf)} fill={LIME} clipPath="url(#cm-reveal)" />}
          </svg>
        </div>
      </div>
      <div style={{ marginTop: 96, fontFamily: BRAND.font, fontWeight: 900, fontSize: 40, letterSpacing: '0.14em', color: '#9aa0aa', opacity: url, transform: `translateY(${(1 - url) * 10}px)` }}>smartvid.app</div>
    </AbsoluteFill>
  );
};
