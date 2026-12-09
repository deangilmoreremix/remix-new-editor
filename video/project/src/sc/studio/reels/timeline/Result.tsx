// spotlight-sweep-moves, form B (slide-spotlight-pan), result chapter.
// Kept (SlideSpotlightPan v2): panel slides left linear over 132f (camera pans right), spotlight head moves right linear along the panel top edge
// (starts on the left vertical edge: head -360 -> corner -> top edge), lime-on-near-black edge light (wide blur30 / blur10 / blur5 pink-lime offset / bright core 6px)
// hugging the panel edge, vertical edge streak during the corner phase, soft glow bleeding into the UI top (radial ellipse), dark reveal mask (ellipse 1350x1000,
// stops .26/.60/1.0) following the head, black eave above the light line. Zero easing anywhere on the sweep and the slide.
// Changed: the panel is real content, [clip 1 | export screenshot | clip 2] (9:16 result clips, lime frames), panel width 2221 (demo 3000) so slide 150 -> -330 and
// head -360 -> 2400 over the same 132f; purple -> lime; after the sweep the mask lifts over 20f so the finished result stays readable (still >= 55f).
import React from 'react';
import { Loop, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Grid, ResultPill, FILL, F, RESULTS, Shot } from './common';

const PH = 760, SHW = 1215, CW = 427, GAP = 36, PADX = 40;
const PW = PADX * 2 + CW * 2 + SHW + GAP * 2; // 2221
const TOP = 170, CR = 28;
const LIME = '217,255,0';
const SX0 = PADX + CW + GAP, C2X = SX0 + SHW + GAP;
const clamp = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const };

const Clip: React.FC<{ name: string; x: number; from: number }> = ({ name, x, from }) => (
  <div style={{ position: 'absolute', left: x, top: 0, width: CW, height: PH, borderRadius: 18, overflow: 'hidden', boxShadow: `0 0 0 3px ${BRAND.lime}, 0 18px 50px rgba(0,0,0,.7)` }}>
    <Sequence from={from}><Loop durationInFrames={150}><OffthreadVideo src={staticFile(`results/${name}.mp4`)} muted style={{ width: CW, height: PH, objectFit: 'cover' }} /></Loop></Sequence>
  </div>
);

export const Spot: React.FC = () => {
  const f = useCurrentFrame();
  const slide = interpolate(f, [0, 132], [150, -330], clamp);
  const head = interpolate(f, [0, 132], [-360, 2400], clamp);
  const onTop = Math.max(0, head);
  const cornerT = Math.min(1, Math.max(0, (head + 360) / 360));
  const vertHeadY = TOP + 400 - cornerT * 400;
  const reveal = interpolate(f, [132, 152], [0, 1], clamp);
  const hx = slide + onTop, lx = slide;
  const vGlow = (head < 0 ? 1 : Math.max(0, 1 - head / 900)) * (1 - reveal);
  const hGlow = Math.min(1, Math.max(0, (head + 120) / 240)) * (1 - reveal) * (head > 2250 ? Math.max(0, (2400 - head) / 150) : 1);
  const grad = (dir: string, c: string) => `linear-gradient(${dir}, rgba(0,0,0,0) 0%, ${c} 42%, ${c} 58%, rgba(0,0,0,0) 100%)`;
  return (
    <div style={FILL}>
      <Grid o={0.35} />
      <div style={{ position: 'absolute', left: 0, top: TOP, transform: `translateX(${slide}px)` }}>
        <div style={{ width: PW, height: PH, borderRadius: CR, background: '#070a0f', position: 'relative' }}>
          <div style={{ position: 'absolute', left: PADX, top: 0 }}><Clip name={RESULTS[0]} x={0} from={0} /></div>
          <div style={{ position: 'absolute', left: SX0, top: 0, width: SHW, height: PH, borderRadius: 14, overflow: 'hidden', boxShadow: `0 0 0 2px rgba(${LIME},.4)` }}><Shot file={F(7)} k={SHW / 1440} /></div>
          <div style={{ position: 'absolute', left: PADX - PADX, top: 0 }}><Clip name={RESULTS[1]} x={C2X} from={70} /></div>
        </div>
        <div style={{ position: 'absolute', left: onTop - 620, top: -30, width: 1240, height: 380, background: `radial-gradient(ellipse 620px 190px at 50% 0%, rgba(${LIME},0.42), rgba(${LIME},0.12) 55%, rgba(0,0,0,0) 78%)`, filter: 'blur(6px)', opacity: hGlow }} />
        <div style={{ position: 'absolute', left: -30, top: vertHeadY - TOP - 320, width: 340, height: 780, background: `radial-gradient(ellipse 170px 390px at 0% 50%, rgba(${LIME},0.4), rgba(${LIME},0.12) 55%, rgba(0,0,0,0) 78%)`, filter: 'blur(6px)', opacity: vGlow }} />
        <div style={{ position: 'absolute', inset: -60, opacity: 1 - reveal, background: `radial-gradient(ellipse 1350px 1000px at ${onTop + 60}px ${(head < 0 ? vertHeadY - TOP : 40) + 260}px, rgba(0,0,0,0) 26%, rgba(0,0,0,0.55) 60%, rgba(5,7,11,0.97) 100%)` }} />
      </div>
      <div style={{ opacity: hGlow }}>
        <div style={{ position: 'absolute', left: hx - 640, top: TOP - 56, width: 1280, height: 112, background: grad('90deg', `rgba(${LIME},0.5)`), filter: 'blur(30px)' }} />
        <div style={{ position: 'absolute', left: hx - 470, top: TOP - 17, width: 940, height: 34, background: grad('90deg', `rgba(${LIME},0.9)`), filter: 'blur(10px)' }} />
        <div style={{ position: 'absolute', left: hx - 330, top: TOP - 8, width: 660, height: 16, background: grad('90deg', 'rgba(240,255,170,0.85)'), filter: 'blur(5px)' }} />
        <div style={{ position: 'absolute', left: hx - 300, top: TOP - 3, width: 600, height: 6, background: grad('90deg', '#f8ffd8'), filter: 'blur(1.5px)' }} />
      </div>
      <div style={{ opacity: vGlow }}>
        <div style={{ position: 'absolute', left: lx - 52, top: vertHeadY - 420, width: 104, height: 840, background: grad('180deg', `rgba(${LIME},0.45)`), filter: 'blur(28px)' }} />
        <div style={{ position: 'absolute', left: lx - 14, top: vertHeadY - 330, width: 28, height: 660, background: grad('180deg', `rgba(${LIME},0.9)`), filter: 'blur(9px)' }} />
        <div style={{ position: 'absolute', left: lx - 3, top: vertHeadY - 260, width: 6, height: 520, background: grad('180deg', '#f8ffd8'), filter: 'blur(1.5px)' }} />
      </div>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: TOP - 4, background: `linear-gradient(180deg, ${BRAND.bg} 78%, rgba(5,7,11,0) 100%)` }} />
      <ResultPill at={10} />
    </div>
  );
};
