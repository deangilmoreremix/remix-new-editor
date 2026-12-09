import React from 'react';
import { interpolate, useCurrentFrame, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { CL, Full, Pill, SANS } from './kit';
import type { Crop } from './Bumper';

// trailer-grammar-moves B (card-footage-cadence): UI <-> black word-card hard cuts, conditional mounting = zero transitions.
// cuts 14/22/34/42/52/62; UI segments always move (push / pan), cards: 1.05->1 out-cubic within 5 f then fully still; 62+: panorama push then still.
const Card: React.FC<{ text: string; local: number; underline?: boolean }> = ({ text, local, underline }) => {
  const sc = interpolate(local, [0, 5], [1.05, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ width: 1920, height: 1080, background: BRAND.bg, display: 'grid', placeItems: 'center' }}>
      <div style={{ transform: `scale(${sc})`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 30, fontFamily: SANS, fontWeight: 900, fontSize: 170, color: '#fff', lineHeight: 0.98, textAlign: 'center', letterSpacing: -3 }}>
        {text.split('\n').map((l, i) => <div key={i}>{l}</div>)}
        {underline ? <div style={{ width: 560, height: 14, background: BRAND.lime, borderRadius: 7, boxShadow: `0 0 30px ${BRAND.lime}88` }} /> : null}
      </div>
    </div>
  );
};

export const Cadence: React.FC<{ file: string; n: number; label: string; words: [string, string, string]; crops: [Crop, Crop, Crop] }> = ({ file, n, label, words, crops }) => {
  const f = useCurrentFrame();
  const ui = (cx: number, cy: number, s: number) => <div style={{ width: 1920, height: 1080, overflow: 'hidden', position: 'relative' }}><Full file={file} cx={cx} cy={cy} s={s} /><Pill n={n} label={label} /></div>;
  if (f < 14) { const [cx, cy, s] = crops[0]; return ui(cx, cy, s * interpolate(f, [0, 14], [1, 1.07], CL)); }
  if (f < 22) return <Card text={words[0]} local={f - 14} />;
  if (f < 34) { const [cx, cy, s] = crops[1]; return ui(cx + interpolate(f - 22, [0, 12], [60, -60], CL), cy, s); }
  if (f < 42) return <Card text={words[1]} local={f - 34} />;
  if (f < 52) { const [cx, cy, s] = crops[2]; return ui(cx, cy, Math.min(1.9, s * interpolate(f - 42, [0, 10], [1, 1.07], CL))); }
  if (f < 62) return <Card text={words[2]} local={f - 52} underline />;
  const k = interpolate(f, [62, 105], [1, 1.02], { ...CL, easing: Easing.out(Easing.cubic) });
  return ui(720, 450, 1.333 * k);
};
