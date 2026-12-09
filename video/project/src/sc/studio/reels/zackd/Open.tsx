import React from 'react';
import { AbsoluteFill, Easing, Freeze, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame } from 'remotion';
import { BG, CLIP, LIME, SANS, Win } from './kit';

// orbit-ring-title-open: 8 cards on a 700x375 ellipse (RY/RX .54), theta = -pi/2 + i*2pi/8 + t*0.3, cards never rotate, depth = sin(theta)
// drives +-9% scale AND z-order, ring grows .62 -> 1 over f0-21 (outCubic) with staggered fades, card content frozen on frame 0 until f24,
// title blur-slide per char (blur 0.9s, travel 0.3s, 1 f stagger, bezier(.22,1,.36,1)), marker sweeps at f40 (spring d14), kicker 1.0-1.5s,
// whole line blurs out f108-118 while the ring keeps turning. Surface: real screenshot crops + two clips (frozen on first frame until f24).
const RX = 700, RY = 375, CW = 380, CH = 214, N = 8, ROT = 0.3, PLAY = 24, DEPTH = 0.09;
const HEAD = 'Zack D Studio', H_SIZE = 124, HL = 7, MARKER_AT = 40;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const c = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const Crop: React.FC<{ file: string; x: number; y: number; s: number }> = ({ file, x, y, s }) => <Win file={file} x={x} y={y} s={s} w={960} h={540} />;
const Vid: React.FC<{ from: number }> = ({ from }) => <OffthreadVideo src={staticFile(`results/${CLIP}.mp4`)} startFrom={from} muted style={{ width: 960, height: 540, objectFit: 'cover' }} />;
const TILES: React.ReactNode[] = [
  <Crop key="a" file="overview" x={90} y={80} s={1.0} />,
  <Vid key="b" from={24 * 30} />,
  <Crop key="c" file="templates" x={480} y={150} s={2.0} />,
  <Crop key="d" file="approve-script" x={90} y={60} s={1.2} />,
  <Vid key="e" from={29 * 30} />,
  <Crop key="f" file="burn-captions" x={20} y={120} s={1.0} />,
  <Crop key="g" file="pipeline-button" x={80} y={300} s={1.2} />,
  <Crop key="h" file="overview" x={90} y={450} s={1.2} />,
];

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / 30;
  const ringIn = interpolate(t, [0, 0.7], [0, 1], { ...c, easing: Easing.out(Easing.cubic) });
  const ringScale = 0.62 + 0.38 * ringIn;
  const rot = t * ROT;
  const marker = spring({ frame: f - MARKER_AT, fps: 30, config: { damping: 14 } });
  const kicker = interpolate(t, [1.0, 1.5], [0, 1], c);
  const exitQ = interpolate(t, [3.6, 3.94], [0, 1], c);
  const chars = Array.from(HEAD);
  const cs = (i: number): React.CSSProperties => {
    const at = 0.35 + i * 0.0333;
    const pm = interpolate(t, [at, at + 0.9], [0, 1], { ...c, easing: EASE });
    const pt = interpolate(t, [at, at + 0.3], [0, 1], { ...c, easing: EASE });
    return { display: 'inline-block', whiteSpace: 'pre', position: 'relative', zIndex: 1, opacity: pm, filter: `blur(${(1 - pm) * (H_SIZE / 6)}px)`, transform: `translateY(${(1 - pt) * H_SIZE * 0.22}px)`, color: i >= HL ? BG : '#fff' };
  };
  return (
    <AbsoluteFill style={{ background: `radial-gradient(50% 44% at 20% 24%, ${LIME}1f, transparent 70%), radial-gradient(46% 42% at 82% 82%, ${LIME}18, transparent 70%), ${BG}`, fontFamily: SANS, overflow: 'hidden' }}>
      {TILES.map((tile, i) => {
        const th = -Math.PI / 2 + (i * Math.PI * 2) / N + rot;
        const x = 960 + Math.cos(th) * RX * ringScale, y = 540 + Math.sin(th) * RY * ringScale;
        const d = Math.sin(th), s = 1 + DEPTH * d;
        const op = interpolate(t, [0.06 + i * 0.05, 0.42 + i * 0.05], [0, 1], c);
        return (
          <div key={i} style={{ position: 'absolute', left: x - (CW * s) / 2, top: y - (CH * s) / 2, width: CW * s, height: CH * s, borderRadius: 14, overflow: 'hidden', background: '#0b0e14', opacity: op, zIndex: 10 + Math.round(d * 5), boxShadow: `0 0 0 2px ${LIME}88, 0 14px 40px rgba(0,0,0,0.6)` }}>
            <div style={{ position: 'absolute', left: 0, top: 0, width: 960, height: 540, transform: `scale(${(CW * s) / 960})`, transformOrigin: 'top left' }}>
              <Freeze frame={Math.max(0, f - PLAY)}>{tile}</Freeze>
            </div>
          </div>
        );
      })}
      <AbsoluteFill style={{ zIndex: 20, background: `radial-gradient(ellipse 760px 250px at 50% 50%, ${BG}f2 0%, ${BG}cc 55%, transparent 100%)`, opacity: 1 - exitQ }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', zIndex: 30 }}>
        <div style={{ fontSize: H_SIZE, fontWeight: 900, letterSpacing: '-0.04em', whiteSpace: 'nowrap', opacity: 1 - exitQ, filter: exitQ > 0.01 ? `blur(${exitQ * 6.5}px)` : undefined }}>
          {chars.slice(0, HL).map((ch, i) => <span key={i} style={cs(i)}>{ch}</span>)}
          <span style={{ position: 'relative', display: 'inline-block' }}>
            <span aria-hidden style={{ position: 'absolute', inset: '0.06em -0.08em', background: LIME, transformOrigin: 'left center', transform: `scaleX(${marker})`, borderRadius: 14, zIndex: 0 }} />
            {chars.slice(HL).map((ch, j) => <span key={j} style={cs(HL + j)}>{ch}</span>)}
          </span>
        </div>
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', marginTop: 112, textAlign: 'center', fontSize: 30, fontWeight: 700, letterSpacing: '0.35em', color: '#dfe6c8', opacity: kicker * (1 - exitQ), filter: exitQ > 0.01 ? `blur(${exitQ * 6.5}px)` : undefined, zIndex: 30 }}>smartvid.app</div>
    </AbsoluteFill>
  );
};
