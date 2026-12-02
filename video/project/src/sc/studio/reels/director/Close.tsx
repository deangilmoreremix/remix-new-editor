// neon-triple-marquee ported from demos/outro/neon-triple-marquee/NeonTripleMarquee.tsx.
// Kept: modulo-wrapped copies at fixed unitW (linear, marquee is the library's linear exemption), rows 1/3 right at 14 px/f, row 2 left at 17 px/f,
// hollow stroke 5 -> 8 px with opacity .35 -> 1 and a double drop-shadow glow (8->30 / 20->70 px) driven by one brightness pulse,
// round-robin pulse period 45 f with 15 f phase offset, only the first third of each period lit (cosine envelope), group fade 0-10 in / 128-148 out,
// copies = ceil(1920/unitW)+3. Skin: one lime for all rows (the brief's brand colour; contrast comes from the 0.35 -> 1 pulse), Inter 900.
// Words are brand strings only. The marquee fades out as in the demo, then the wordmark holds >= 30 f.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { BG, CL, LIME, MONO } from './common';

const Row: React.FC<{ word: string; dir: 1 | -1; speed: number; frame: number; y: number; fontSize: number; brightness: number }> = ({ word, dir, speed, frame, y, fontSize, brightness }) => {
  const est = word.length * fontSize * 0.92;
  const unitW = est + fontSize * 1.3;
  const copies = Math.ceil(1920 / unitW) + 3;
  const offsetRaw = (frame * speed) % unitW;
  const offset = dir === 1 ? -unitW * 1.5 + offsetRaw : -unitW * 0.5 - offsetRaw;
  return (
    <div style={{ position: 'absolute', top: y, left: 0, width: '100%', height: fontSize * 1.1, transform: `translateX(${offset}px)`, fontFamily: BRAND.font, fontWeight: 900, fontSize, letterSpacing: 4, lineHeight: 1, color: 'transparent', WebkitTextStroke: `${5 + brightness * 3}px ${LIME}`, opacity: 0.35 + brightness * 0.65, filter: `drop-shadow(0 0 ${8 + brightness * 22}px ${LIME}) drop-shadow(0 0 ${20 + brightness * 50}px ${LIME})` }}>
      {Array.from({ length: copies }).map((_, i) => (
        <span key={i} style={{ position: 'absolute', left: i * unitW, top: 0, whiteSpace: 'nowrap' }}>
          {word}
          <span style={{ display: 'inline-block', transform: `translateX(${fontSize * 0.4}px)` }}>{'•'}</span>
        </span>
      ))}
    </div>
  );
};

export const CloseReel: React.FC<{ D: number }> = ({ D }) => {
  void D;
  const f = useCurrentFrame();
  const pulse = (idx: number) => {
    const period = 45;
    const phase = (((f - idx * (period / 3)) % period) + period) % period;
    const t = phase / period;
    return t < 1 / 3 ? 0.5 - 0.5 * Math.cos(t * 3 * Math.PI * 2) : 0;
  };
  const groupOpacity = interpolate(f, [0, 10, 128, 148], [0, 1, 1, 0], CL);
  const rows = [
    { word: 'DIRECTOR', dir: 1 as const, speed: 14, size: 300, y: 40 },
    { word: 'EVERY CREATIVE TOOL,', dir: -1 as const, speed: 17, size: 250, y: 40 + 350 + 25 },
    { word: 'ONE PLACE.', dir: 1 as const, speed: 14, size: 300, y: 40 + 700 },
  ];
  const wm = interpolate(f, [136, 146], [0, 1], CL);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ opacity: groupOpacity, position: 'absolute', inset: 0 }}>
        {rows.map((r, i) => <Row key={r.word} word={r.word} dir={r.dir} speed={r.speed} frame={f} y={r.y} fontSize={r.size} brightness={pulse(i)} />)}
      </div>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: wm, transform: `scale(${0.96 + 0.04 * wm})` }}>
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 190, letterSpacing: '-0.02em', color: '#fff', lineHeight: 1 }}>Director</div>
        <div style={{ marginTop: 26, fontFamily: MONO, fontWeight: 700, fontSize: 44, letterSpacing: '0.3em', color: LIME, textShadow: `0 0 30px rgba(217,255,0,.5)` }}>smartvid.app</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
