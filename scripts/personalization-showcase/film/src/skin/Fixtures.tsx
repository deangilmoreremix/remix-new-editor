// Product version of the recipe library's placeholder kit: same component names and sizes, real captures and wording inside.
import React from 'react';
import { Img, staticFile } from 'remotion';
import { APP, T } from '../../theme';
import { FEATURES } from '../../features';

export const G = { bg: T.bg, panel: T.panel, line: T.line, bar: T.bar, ink: T.ink, mid: T.mid, card: T.card, border: T.line, side: T.panel, sideBar: T.bar };
const shot = (key: string) => staticFile(`${APP}/${key}.png`);

export const Card: React.FC<{ w: number; h: number; seed?: number; style?: React.CSSProperties }> = ({ w, h, seed = 0, style }) => {
  const f = FEATURES[seed % FEATURES.length];
  const small = (typeof w === 'number' && w > 0 && w < 230) || (h > 0 && h < 150);
  return (
    <div style={{ width: w, height: h, background: G.card, border: `2px solid ${G.border}`, borderRadius: 14, boxSizing: 'border-box', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 10px 30px rgba(0,0,0,0.45)', fontFamily: 'Inter, Helvetica, Arial, sans-serif', ...style }}>
      <div style={{ flex: 1, minHeight: 0, position: 'relative', background: T.panel }}><Img src={shot(f.thumb)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /></div>
      <div style={{ padding: small ? '8px 10px' : '14px 18px', borderTop: `2px solid ${T.line}` }}>
        <div style={{ color: T.ink, fontWeight: 700, fontSize: small ? 15 : 24, lineHeight: 1.15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.title}</div>
        {!small && <div style={{ color: T.accent, fontSize: 16, marginTop: 5, fontWeight: 600 }}>{f.group}</div>}
      </div>
    </div>
  );
};

export const FakeDashboard: React.FC<{ variant?: 'A' | 'B' }> = ({ variant = 'A' }) => (
  <div style={{ width: 1920, height: 1080, background: G.bg, overflow: 'hidden' }}><Img src={shot(variant === 'A' ? 'page-a' : 'page-b')} style={{ width: 1920, height: 1080, display: 'block' }} /></div>
);

export const TitleBlock: React.FC<{ text: string; size?: number }> = ({ text, size = 88 }) => !text ? null : (
  <div style={{ fontFamily: 'Inter, Helvetica, Arial, sans-serif', fontWeight: 800, fontSize: size, color: G.ink, letterSpacing: -1 }}>{text}</div>
);

// A real product capture where the recipe drew a mock page. Sized like the mock, so the camera move is unchanged.
export const ScreenFill: React.FC<{ w: number; h: number; k: string; r?: number }> = ({ w, h, k, r = 0 }) => (
  <div style={{ width: w, height: h, borderRadius: r, overflow: 'hidden', background: T.bg, position: 'relative', boxShadow: `0 0 0 2px ${T.line}` }}>
    <Img src={shot(k)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center', display: 'block' }} />
  </div>
);
