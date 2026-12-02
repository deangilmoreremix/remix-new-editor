// depth-layer-moves (camera). Chapter A = multiplane parallax, chapter B = pseudo dolly-zoom, both from the demos.
// Multiplane kept: ONE drive (10..125f -> 0..1000, bezier(.35,0,.25,1)) x layer factors .35 / .7 / 1.4; bg = whole page, blur 2px, saturate .92,
// opacity .85, scale 1.05 (backs off); mid = crisp reading layer (no blur); front = floats with blur 3px. Layers are a whole page + slices, never a torn page.
// Dolly kept: subject fixed px at screen centre (outside every transform); bg (page + cards as one body) scale 1 -> 2.25 from centre + blur 0 -> 3.5px
// over 15..110f bezier(.4,0,.3,1), bg opacity .55, saturate .9, subject shadow 12 -> 28 offset. Changed: surfaces are real screenshot + crops.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg } from '../../StudioFilm';
import { ChapterPill, Crop, ST } from './common';

export const Multiplane: React.FC<{ file: string; n: number }> = ({ file, n }) => {
  const frame = useCurrentFrame();
  const drive = interpolate(frame, [10, 125], [0, 1000], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.35, 0, 0.25, 1) });
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `translateX(${-drive * 0.35}px) scale(1.05)`, filter: 'blur(2px) saturate(0.92)', opacity: 0.85 }}>
        <GuideImg studio={ST} file={file} style={{ position: 'absolute', left: -40, top: -116, width: 2100, height: 1312 }} />
      </div>
      <div style={{ position: 'absolute', inset: 0, transform: `translateX(${-drive * 0.7}px)` }}>
        <div style={{ position: 'absolute', left: 190, top: 190 }}><Crop file={file} x={276} y={164} w={956} h={420} k={1.45} r={22} style={{ boxShadow: `0 0 0 3px ${BRAND.lime}, 0 14px 44px rgba(0,0,0,.6)` }} /></div>
        <div style={{ position: 'absolute', left: 1700, top: 770 }}><Crop file={file} x={255} y={738} w={1000} h={72} k={1.5} r={22} style={{ boxShadow: `0 0 0 3px ${BRAND.lime}, 0 14px 44px rgba(0,0,0,.6)` }} /></div>
        <div style={{ position: 'absolute', left: 2380, top: 250 }}><Crop file={file} x={1340} y={40} w={100} h={280} k={1.9} r={22} style={{ boxShadow: `0 0 0 3px ${BRAND.lime}, 0 14px 44px rgba(0,0,0,.6)` }} /></div>
      </div>
      <div style={{ position: 'absolute', inset: 0, transform: `translateX(${-drive * 1.4}px)`, filter: 'blur(3px)' }}>
        <div style={{ position: 'absolute', left: 1000, top: 80 }}><Crop file={file} x={400} y={745} w={150} h={58} k={2} r={16} style={{ boxShadow: `0 0 0 3px ${BRAND.lime}, 0 16px 40px rgba(0,0,0,.6)` }} /></div>
        <div style={{ position: 'absolute', left: 2300, top: 800 }}><Crop file={file} x={1340} y={40} w={100} h={110} k={2.2} r={16} style={{ boxShadow: `0 0 0 3px ${BRAND.lime}, 0 16px 40px rgba(0,0,0,.6)` }} /></div>
      </div>
      <ChapterPill n={n} />
    </AbsoluteFill>
  );
};

export const Dolly: React.FC<{ file: string; n: number }> = ({ file, n }) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [15, 110], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.4, 0, 0.3, 1) });
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + t * 1.25})`, transformOrigin: '960px 540px', filter: `blur(${t * 3.5}px) saturate(0.9)`, opacity: 0.55 }}>
        <GuideImg studio={ST} file={file} style={{ position: 'absolute', left: 0, top: -60, width: 1920, height: 1200 }} />
      </div>
      <div style={{ position: 'absolute', left: 460, top: 300, display: 'flex', flexDirection: 'column', gap: 24 }}>
        <Crop file={file} x={276} y={56} w={956} h={351} k={1.046} r={22} style={{ boxShadow: `0 0 0 3px ${BRAND.lime}, 0 ${12 + t * 16}px ${40 + t * 28}px rgba(0,0,0,${0.5 + t * 0.25})` }} />
        <Crop file={file} x={255} y={446} w={1000} h={62} k={1} r={22} style={{ boxShadow: `0 0 0 3px ${BRAND.lime}, 0 ${12 + t * 16}px ${40 + t * 28}px rgba(0,0,0,${0.5 + t * 0.25})` }} />
      </div>
      <ChapterPill n={n} />
    </AbsoluteFill>
  );
};
