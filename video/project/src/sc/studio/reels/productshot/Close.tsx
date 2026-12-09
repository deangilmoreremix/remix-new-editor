// neon-triple-marquee (outro). Kept (NeonTripleMarquee.tsx): modulo-wrapped copies at fixed unitW (est = len*fs*.92, unitW = est + 1.3fs, copies = ceil(1920/unitW)+3), linear scroll,
// rows 1/3 right at 14 px/f, row 2 left at 17 px/f, rows spaced 350 at 300px, hollow -webkit-text-stroke 5->8px, opacity .35->1, double drop-shadow glow (8->30 / 20->70), round-robin pulse period 45f with
// 15f phase offset and only the first third lit (cosine envelope), group fade in 0-10, out as in the demo (shortened to 18f to fit 8 beats).
// Changed: Inter 900, allowed copy only, palette lime / white / amber for contrast between rows (the other reels use one lime); after the fade the wordmark + smartvid.app hold 30f.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { BG, LIME, NAME, cl } from './common';

const Row: React.FC<{ word: string; color: string; dir: 1 | -1; speed: number; frame: number; y: number; fs: number; b: number }> = ({ word, color, dir, speed, frame, y, fs, b }) => {
  const unitW = word.length * fs * 0.92 + fs * 1.3;
  const copies = Math.ceil(1920 / unitW) + 3;
  const off = (frame * speed) % unitW;
  const x = dir === 1 ? -unitW * 1.5 + off : -unitW * 0.5 - off;
  return (
    <div style={{ position: 'absolute', top: y, left: 0, width: '100%', height: fs * 1.1, transform: `translateX(${x}px)`, fontFamily: BRAND.font, fontWeight: 900, fontSize: fs, letterSpacing: 4, lineHeight: 1, color: 'transparent', WebkitTextStroke: `${5 + b * 3}px ${color}`, opacity: 0.35 + b * 0.65, filter: `drop-shadow(0 0 ${8 + b * 22}px ${color}) drop-shadow(0 0 ${20 + b * 50}px ${color})` }}>
      {Array.from({ length: copies }).map((_, i) => (
        <span key={i} style={{ position: 'absolute', left: i * unitW, top: 0, whiteSpace: 'nowrap' }}>{word}<span style={{ display: 'inline-block', transform: `translateX(${fs * 0.4}px)` }}>{'•'}</span></span>
      ))}
    </div>
  );
};

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const pulse = (idx: number) => {
    const P = 45, ph = (((f - idx * (P / 3)) % P) + P) % P, t = ph / P;
    return t < 1 / 3 ? 0.5 - 0.5 * Math.cos(t * 3 * Math.PI * 2) : 0;
  };
  const gop = interpolate(f, [0, 10, 70, 88], [0, 1, 1, 0], cl);
  const wm = interpolate(f, [76, 90], [0, 1], cl);
  const rows = [
    { word: NAME.toUpperCase(), color: LIME, dir: 1 as const, speed: 14 },
    { word: 'SMARTVID.APP', color: '#ffffff', dir: -1 as const, speed: 17 },
    { word: 'EVERY CREATIVE TOOL, ONE PLACE.', color: '#ffb347', dir: 1 as const, speed: 14 },
  ];
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, opacity: gop }}>
        {rows.map((r, i) => <Row key={i} {...r} frame={f} y={40 + i * 350} fs={300} b={pulse(i)} />)}
      </div>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: wm }}>
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 150, color: '#fff', letterSpacing: -3, lineHeight: 1 }}>{NAME}</div>
        <div style={{ marginTop: 28, fontFamily: BRAND.font, fontWeight: 900, fontSize: 52, color: LIME, textShadow: '0 0 30px rgba(217,255,0,.5)' }}>smartvid.app</div>
      </div>
    </AbsoluteFill>
  );
};
