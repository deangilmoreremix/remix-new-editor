// OPEN: paper-title-card (typography). Kept from PaperTitleCard.tsx: word i delay = 4 + i*4 (9f, bezier(.2,.75,.3,1)), scale 1.28 -> 1 + blur 7px -> 0 + opacity;
// exactly one accent word (italic + accent colour); accent underline scaleX 0 -> 1 over f16..34 (bezier(.3,0,.2,1)), 220x6px; mono sub-line fades in f10..22;
// card is ~52f; first card fades out over its last 8f. Changed: the demo's light paper becomes a dark ink paper (skin #05070b, soft warm centre glow),
// accent is brand lime, Inter 900 instead of serif, two cards back to back (tagline, then studio name) with the copy allowed by the brief; the digit-roll sub-line is dropped.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { BRAND } from '../../../beat';
import { LIME, STUDIO_NAME } from './common';

const CARD = 52;
export const openSfx = (): StudioSfx[] => [{ at: 0, src: 'swoosh-quick', vol: 0.3 }, { at: CARD, src: 'swoosh-quick', vol: 0.3 }];
const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const bz = Easing.bezier(0.2, 0.75, 0.3, 1);

const Card: React.FC<{ f: number; words: { text: string; accent?: boolean }[]; sub: string; fade: boolean; size?: number }> = ({ f, words, sub, fade, size = 128 }) => {
  const fadeOut = fade ? interpolate(f, [CARD - 8, CARD], [1, 0], cl) : 1;
  const underline = interpolate(f, [16, 34], [0, 1], { ...cl, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const subT = interpolate(f, [10, 22], [0, 1], cl);
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', opacity: fadeOut, background: 'radial-gradient(1100px 750px at 50% 42%, #181b20 0%, #05070b 66%)' }}>
      <div style={{ textAlign: 'center', maxWidth: 1560 }}>
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: size, lineHeight: 1.1, color: '#fff', letterSpacing: '-0.02em', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '0.26em' }}>
          {words.map((w, i) => {
            const t = interpolate(f, [4 + i * 4, 13 + i * 4], [0, 1], { ...cl, easing: bz });
            return <span key={i} style={{ opacity: t, transform: `scale(${1.28 - 0.28 * t})`, filter: `blur(${(1 - t) * 7}px)`, display: 'inline-block', fontStyle: w.accent ? 'italic' : 'normal', color: w.accent ? LIME : undefined }}>{w.text}</span>;
          })}
        </div>
        <div style={{ height: 6, width: 220, margin: '38px auto 0', borderRadius: 3, background: LIME, boxShadow: `0 0 18px ${LIME}88`, transform: `scaleX(${underline})` }} />
        <div style={{ fontFamily: BRAND.font, fontWeight: 900, fontSize: 30, letterSpacing: '0.16em', color: '#8a909a', marginTop: 34, opacity: subT, textTransform: 'uppercase' }}>{sub}</div>
      </div>
    </AbsoluteFill>
  );
};

export const OpenTitle: React.FC = () => {
  const f = useCurrentFrame();
  if (f < CARD) {
    return <Card f={f} fade words={[{ text: 'Every' }, { text: 'creative' }, { text: 'tool,' }, { text: 'one', accent: true }, { text: 'place.' }]} sub="smartvid.app" />;
  }
  return <Card f={f - CARD} fade={false} size={150} words={STUDIO_NAME.split(' ').map((text, i) => ({ text, accent: i === 1 }))} sub="smartvid.app" />;
};
