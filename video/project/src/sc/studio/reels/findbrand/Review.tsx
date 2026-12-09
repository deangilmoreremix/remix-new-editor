// gradient-transition used as the visible chapter background (step 4): linear 0-.4 -> radial .33-.7 -> conic .66-1 over 180f, HSL channel lerp, narrow .08 cross-fades,
// radial centre travels diagonally while the radius grows, conic ring rotates 0->300 (60 deg gap), brand 3-tone ring instead of the rainbow. Foreground = plain cross-fade
// between real crops of the review screenshot, over a dark scrim as the card requires for foreground UI.
import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Backdrop, CL, ChapterPill, F_REV, Shot, Stage } from './common';

const box = (extra?: React.CSSProperties): React.CSSProperties => ({ position: 'absolute', borderRadius: 18, overflow: 'hidden', boxShadow: `0 0 0 2px ${BRAND.lime}77, 0 20px 60px rgba(0,0,0,.55)`, ...extra });
export const Review: React.FC = () => {
  const f = useCurrentFrame();
  const a = interpolate(f, [88, 98], [1, 0], CL), b = interpolate(f, [88, 98], [0, 1], CL);
  const ka = 1.5 + 0.06 * interpolate(f, [0, 98], [0, 1], CL), kb = 1.65 + 0.04 * interpolate(f, [88, 192], [0, 1], CL);
  const k3 = 1.7;
  const ia = interpolate(f, [0, 12], [0, 1], CL);
  return (
    <Stage bg={<><Backdrop t={f / 180} /><div style={{ position: 'absolute', inset: 0, background: 'rgba(5,7,11,0.28)' }} /></>}>
      <div style={{ position: 'absolute', inset: 0, opacity: a * ia, transform: `translateY(${(1 - ia) * 24}px)` }}>
        <div style={box({ left: 960 - (918 * ka) / 2, top: 540 - (330 * ka) / 2 })}><Shot file={F_REV} x={47} y={236} w={918} h={330} k={ka} /></div>
      </div>
      <div style={{ position: 'absolute', inset: 0, opacity: b }}>
        <div style={box({ left: 150, top: 540 - (500 * kb) / 2 })}><Shot file={F_REV} x={47} y={365} w={215} h={500} k={kb} /></div>
        <div style={box({ left: 150 + 215 * kb + 80, top: 540 - (351 * k3) / 2 })}><Shot file={F_REV} x={995} y={234} w={396} h={351} k={k3} /></div>
      </div>
      <ChapterPill n={4} at={4} />
    </Stage>
  );
};
