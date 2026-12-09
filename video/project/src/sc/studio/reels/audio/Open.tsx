import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { BG, CL, LIME, ScreenCrop, STUDIO_NAME } from './common';

// type-assembly-moves, variant C (tracking-expand-reveal), demo kept: letter-spacing constant 0.14em, per-glyph translateX
// (i - centre) * -0.56em * (1 - p), p = 0..50f out poly(5); blur 10 -> 0, opacity 0.6 -> 1, scaleX 0.92 -> 1; subtitle in at 35..58;
// everything stripped and dead still from f58 (>= 30f). Surface: our bg, Inter 900, the real waveform strip as a quiet backdrop.
const FS = 176, GAP = -0.56 * FS;
export const OPEN_STILL = 58;
export const OpenTitle: React.FC = () => {
  const f = useCurrentFrame();
  const p = interpolate(f, [0, 50], [0, 1], { ...CL, easing: Easing.out(Easing.poly(5)) });
  const settled = f >= 50;
  const subOp = f >= 58 ? 1 : interpolate(f, [35, 58], [0, 1], { ...CL, easing: Easing.out(Easing.quad) });
  const bd = interpolate(f, [0, 40], [0, 1], CL);
  const chars = STUDIO_NAME.split('');
  const c = (chars.length - 1) / 2;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 285, top: 540 - 60, opacity: 0.3 * bd }}>
        <ScreenCrop file="waveform-player-and-audio-editor" x={125} y={375} w={1260} h={82} scale={1.2} left={0} top={0} style={{ borderRadius: 16 }} />
      </div>
      <div style={{ position: 'absolute', left: 360, top: 200, width: 1200, height: 680, background: 'radial-gradient(ellipse at center, rgba(217,255,0,0.08) 0%, rgba(0,0,0,0) 65%)' }} />
      <div style={{ position: 'absolute', top: 410, left: 0, width: 1920, display: 'flex', justifyContent: 'center', transform: settled ? undefined : `scaleX(${interpolate(p, [0, 1], [0.92, 1])})`, filter: settled ? undefined : `blur(${10 * (1 - p)}px)`, opacity: settled ? 1 : interpolate(p, [0, 1], [0.6, 1]) }}>
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: FS, color: '#fff', letterSpacing: '0.14em', whiteSpace: 'pre', marginLeft: 0.14 * FS * 0.5 }}>
          {chars.map((ch, i) => (
            <span key={i} style={{ display: 'inline-block', transform: settled ? undefined : `translateX(${(1 - p) * (i - c) * GAP}px)` }}>{ch}</span>
          ))}
        </div>
      </div>
      <div style={{ position: 'absolute', top: 650, left: 0, width: 1920, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 32, color: LIME, letterSpacing: '0.3em', opacity: subOp }}>smartvid.app</div>
    </AbsoluteFill>
  );
};
export const openSfx = () => [{ at: 0, src: 'riser-cine', vol: 0.2, dur: 50 }, { at: 50, src: 'sparkle', vol: 0.3 }];
