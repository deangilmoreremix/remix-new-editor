// neon-triple-marquee (outro). Port of demos/outro/neon-triple-marquee/NeonTripleMarquee.tsx.
// Kept: three hollow-stroke rows, odd/even rows counter-scroll (modulo wrap), speeds 14/17/14 px/f, 45 f pulse period with 15 f phase offsets and a 1/3-period
// cosine envelope (one row lit at a time), stroke 5->8 px, opacity 0.35->1, double drop-shadow glow 8->30 / 20->70 px, bullet separators, 10 f fade in, 20 f fade out.
// Changed: words = the allowed copy (studio name, smartvid.app, Every creative tool, one place.); colours emerald / lime / white on the brand ink; font 230/230/150 px
// so the long line fits the same row height; copies = ceil(1920/unitW)+3.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { studioById } from '../../data';
import type { StudioSfx } from '../../StudioFilm';

export const closeSfx = (): StudioSfx[] => [{ at: 4, src: 'swoosh-quick', vol: 0.35 }];
const Row: React.FC<{ word: string; color: string; dir: 1 | -1; speed: number; frame: number; y: number; fs: number; b: number }> = ({ word, color, dir, speed, frame, y, fs, b }) => {
  const unitW = word.length * fs * 0.66 + fs * 1.3;
  const copies = Math.ceil(1920 / unitW) + 3;
  const raw = (frame * speed) % unitW;
  const off = dir === 1 ? -unitW * 1.5 + raw : -unitW * 0.5 - raw;
  return (
    <div style={{ position: 'absolute', top: y, left: 0, width: '100%', height: fs * 1.1, transform: `translateX(${off}px)`, fontFamily: BRAND.font, fontWeight: 900, fontSize: fs, letterSpacing: 4, lineHeight: 1, color: 'transparent', WebkitTextStroke: `${5 + b * 3}px ${color}`, opacity: 0.35 + b * 0.65, filter: `drop-shadow(0 0 ${8 + b * 22}px ${color}) drop-shadow(0 0 ${20 + b * 50}px ${color})` }}>
      {Array.from({ length: copies }).map((_, i) => (
        <span key={i} style={{ position: 'absolute', left: i * unitW, top: 0, whiteSpace: 'nowrap' }}>{word}<span style={{ display: 'inline-block', transform: `translateX(${fs * 0.4}px)` }}>{'•'}</span></span>
      ))}
    </div>
  );
};
export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const pulse = (idx: number) => { const P = 45; const t = ((((f - idx * (P / 3)) % P) + P) % P) / P; return t < 1 / 3 ? 0.5 - 0.5 * Math.cos(t * 3 * Math.PI * 2) : 0; };
  const D = 118;
  const g = interpolate(f, [0, 10, D - 20, D - 1], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const rows = [
    { word: studioById('personalizer').name, color: '#00e676', dir: 1 as const, speed: 14, fs: 230, y: 60 },
    { word: 'smartvid.app', color: '#d9ff00', dir: -1 as const, speed: 17, fs: 230, y: 390 },
    { word: 'Every creative tool, one place.', color: '#ffffff', dir: 1 as const, speed: 14, fs: 150, y: 760 },
  ];
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, opacity: g }}>{rows.map((r, i) => <Row key={r.word} {...r} frame={f} b={pulse(i)} />)}</div>
    </AbsoluteFill>
  );
};
