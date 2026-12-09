// CLOSE: brand-frame-snap (transition). A thick brand-colour frame grows first (0->44px ease-out 18f), the window springs in inside it (from f14: spring damping 16,
// stiffness 110, y 560->0, scale .82->1), then at f78 the whole frame flips colour in ONE frame together with the window content A->B and the badge text,
// with a 2f white flash (.55 stepping down) and a damped thickness bounce exp(-.22t)cos(.9t)*10.
// Kept: all of the above incl. 4 solid bands (not border), >=30f rest before the flip, the flip lands after the window has settled, one flip only.
// Changed: colours lime -> white (the two brand colours), window = real step screenshots (overview -> why-choose), badge/label text = "Text to Image" -> "smartvid.app",
// plus "Every creative tool, one place." under the window after the flip; hold after flip 40f.
import React from 'react';
import { spring, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import type { StudioSfx } from '../../StudioFilm';
import { Crop, LIME, STUDIO_NAME, Stage, clamp01 } from './common';

const FLIP = 78;
export const closeSfx = (): StudioSfx[] => [{ at: 4, src: 'air-woosh-quick', vol: 0.25 }, { at: FLIP, src: 'click-camera', vol: 0.4 }, { at: FLIP, src: 'hit-weak', vol: 0.25 }];

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const B = f >= FLIP;
  const col = B ? '#ffffff' : LIME;
  const grow = 1 - Math.pow(1 - clamp01(f / 18), 3);
  const fw = 44 * grow;
  const drop = spring({ frame: f - 14, fps: 30, config: { damping: 16, stiffness: 110, mass: 1 } });
  const winY = interpolate(drop, [0, 1], [560, 0]);
  const winS = interpolate(drop, [0, 1], [0.82, 1]);
  const winO = interpolate(drop, [0, 0.25], [0, 1], { extrapolateRight: 'clamp' });
  const s = f - FLIP;
  const flash = s >= 0 && s < 3 ? 0.55 - s * 0.18 : 0;
  const snap = s >= 0 ? Math.exp(-s * 0.22) * Math.cos(s * 0.9) * 10 : 0;
  const label = B ? 'smartvid.app' : STUDIO_NAME;
  const th = fw + snap;
  return (
    <Stage bg="#05070b">
      <div style={{ position: 'absolute', inset: th, background: BRAND.bg, overflow: 'hidden', borderRadius: 8 }}>
        <div style={{ position: 'absolute', left: '50%', top: '50%', width: 1560, height: 830, transform: `translate(-50%, -50%) translateY(${winY - 12}px) scale(${winS})`, opacity: winO, borderRadius: 16, overflow: 'hidden', boxShadow: '0 24px 70px rgba(0,0,0,0.5)', border: '2px solid rgba(255,255,255,0.16)', background: '#0b0e14' }}>
          <div style={{ height: 52, background: '#141821', borderBottom: '2px solid rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', gap: 10, padding: '0 22px', boxSizing: 'border-box' }}>
            {[0, 1, 2].map((k) => <div key={k} style={{ width: 16, height: 16, borderRadius: 8, background: 'rgba(255,255,255,0.25)' }} />)}
            <div style={{ marginLeft: 'auto', background: col, color: '#05070b', fontFamily: BRAND.font, fontWeight: 900, fontSize: 18, letterSpacing: 1.5, padding: '6px 16px', borderRadius: 8, opacity: winO }}>{label}</div>
          </div>
          <div style={{ display: 'grid', placeItems: 'center', height: 776 }}>
            <Crop file={B ? 'why-choose-our-text-to-image-cards' : 'overview'} x={0} y={0} w={1440} scale={0.86} />
          </div>
        </div>
        {B && <div style={{ position: 'absolute', left: 0, right: 0, bottom: 14, textAlign: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 36, color: '#fff' }}>Every creative tool, one place.</div>}
      </div>
      {([{ left: 0, top: 0, right: 0, height: th }, { left: 0, bottom: 0, right: 0, height: th }, { left: 0, top: 0, bottom: 0, width: th }, { right: 0, top: 0, bottom: 0, width: th }] as React.CSSProperties[]).map((pos, k) => (
        <div key={k} style={{ position: 'absolute', background: col, ...pos }} />
      ))}
      <div style={{ position: 'absolute', left: 70, top: 0, height: th, display: 'flex', alignItems: 'center', fontFamily: BRAND.font, fontWeight: 900, fontSize: 22, letterSpacing: 3, color: '#05070b', opacity: grow, overflow: 'hidden' }}>{label}</div>
      {flash > 0 && <div style={{ position: 'absolute', inset: 0, background: '#fff', opacity: flash }} />}
    </Stage>
  );
};
