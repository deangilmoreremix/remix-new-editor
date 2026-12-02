// orbit-ring-title-open ported from demos/opening/orbit-ring-title-open/OrbitRingTitleOpen.tsx.
// Kept frame for frame: ring RX 700 / RY 375, card 380x214, 8 cards, 0.3 rad/s, ring-in 0.7 s (0.62 -> 1, outCubic),
// per-card fade windows [0.06+0.05i, 0.42+0.05i] s, PLAY_START 24, depth scale +-9% with z-order from the same depth,
// blur-slide title (lead .35 s, 0.9 s deblur, 0.3 s drop, 1 f stagger, bezier .22,1,.36,1), marker sweep spring(f-40, damping 14),
// kicker 1.0-1.5 s, exit 3.6 s / 0.34 s with blur 6.5 px. Surface: real Director screenshot crops instead of the placeholder tiles.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg } from '../../StudioFilm';
import { ID, LIME, MONO, Pill } from './common';

const RX = 700, RY = 375, CW = 380, CH = 214, N = 8;
const ROT_SPEED = 0.3, RING_IN = 0.7, RING_SCALE_FROM = 0.62, PLAY_START = 24, DEPTH_SCALE = 0.09;
const H_SIZE = 132, H_LEAD = 0.35, H_DUR = 0.9, H_TRAVEL = 0.3, H_STAGGER = 0.0333;
const H_EASE = Easing.bezier(0.22, 1, 0.36, 1);
const MARKER_AT_F = 40;
const KICKER_IN: [number, number] = [1.0, 1.5];
const EXIT_AT = 3.6, EXIT_DUR = 0.34, EXIT_BLUR = 6.5;
const INK = '#05070b';

// 8 cards = crops of the real screenshots (region x,y in 1440x900 css px, shown at zoom z inside a 960x540 box).
type Crop = { file: string; x: number; y: number; z: number };
const CARDS: Crop[] = [
  { file: 'overview', x: 80, y: 180, z: 0.75 },
  { file: 'command-box-ai-chat', x: 380, y: 360, z: 1 },
  { file: 'ai-agents-panel', x: 70, y: 240, z: 1.4 },
  { file: 'quick-actions', x: 754, y: 300, z: 1.4 },
  { file: 'browse-b-roll-from-pexels', x: 754, y: 369, z: 1.4 },
  { file: 'processing-panel-and-cancel', x: 960, y: 235, z: 2 },
  { file: 'result-panel', x: 754, y: 563, z: 1.4 },
  { file: 'overview', x: 446, y: 300, z: 1.2 },
];

const Card: React.FC<{ c: Crop; play: number }> = ({ c, play }) => {
  // "play": after PLAY_START every card eases a slow push-in together (static screenshots, so the content breathes).
  const z = c.z * (1 + 0.06 * play);
  const cx = c.x + 480 / c.z, cy = c.y + 270 / c.z; // keep the crop centre fixed while zooming
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: BRAND.bg }}>
      <GuideImg studio={ID} file={c.file} style={{ position: 'absolute', left: 480 - cx * z, top: 270 - cy * z, width: 1440 * z, height: 900 * z }} />
    </div>
  );
};

export const OpenReel: React.FC<{ D: number }> = ({ D }) => {
  void D;
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const ringIn = interpolate(t, [0, RING_IN], [0, 1], { easing: Easing.out(Easing.cubic), ...{ extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } });
  const ringScale = RING_SCALE_FROM + (1 - RING_SCALE_FROM) * ringIn;
  const rot = t * ROT_SPEED;
  const play = interpolate(frame, [PLAY_START, PLAY_START + 106], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const markerScale = spring({ frame: frame - MARKER_AT_F, fps, config: { damping: 14 } });
  const kickerIn = interpolate(t, KICKER_IN, [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const exitQ = interpolate(t, [EXIT_AT, EXIT_AT + EXIT_DUR], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const chars = Array.from('Director');

  const charStyle = (i: number, dark: boolean): React.CSSProperties => {
    const at = H_LEAD + i * H_STAGGER;
    const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
    const pMain = interpolate(t, [at, at + H_DUR], [0, 1], { easing: H_EASE, ...cl });
    const pTravel = interpolate(t, [at, at + H_TRAVEL], [0, 1], { easing: H_EASE, ...cl });
    return { display: 'inline-block', whiteSpace: 'pre', position: 'relative', zIndex: 1, transformOrigin: '50% 55%', color: dark ? INK : '#fff', opacity: pMain, filter: `blur(${(1 - pMain) * (H_SIZE / 6)}px)`, transform: `translateY(${(1 - pTravel) * H_SIZE * 0.22}px)` };
  };
  const titleStyle: React.CSSProperties = { fontFamily: BRAND.font, fontSize: H_SIZE, fontWeight: 900, letterSpacing: '-0.05em', whiteSpace: 'nowrap', lineHeight: 1.1 };

  return (
    <AbsoluteFill style={{ background: `radial-gradient(60% 55% at 50% 50%, rgba(217,255,0,0.07), rgba(217,255,0,0) 70%), ${BRAND.bg}` }}>
      {CARDS.map((c, i) => {
        const theta = -Math.PI / 2 + (i * Math.PI * 2) / N + rot;
        const x = 960 + Math.cos(theta) * RX * ringScale;
        const y = 540 + Math.sin(theta) * RY * ringScale;
        const depth = Math.sin(theta);
        const s = 1 + DEPTH_SCALE * depth;
        const op = interpolate(t, [0.06 + i * 0.05, 0.42 + i * 0.05], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
        return (
          <div key={i} style={{ position: 'absolute', left: x - (CW * s) / 2, top: y - (CH * s) / 2, width: CW * s, height: CH * s, borderRadius: 12, overflow: 'hidden', opacity: op, zIndex: 10 + Math.round(depth * 5), boxShadow: `0 0 0 2px rgba(217,255,0,${0.35 + 0.2 * depth}), 0 0 26px rgba(217,255,0,0.18), 0 14px 34px rgba(0,0,0,0.5)` }}>
            <div style={{ position: 'absolute', left: 0, top: 0, width: 960, height: 540, transform: `scale(${(CW * s) / 960})`, transformOrigin: 'top left' }}>
              <Card c={c} play={play} />
            </div>
          </div>
        );
      })}
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', zIndex: 30 }}>
        <div style={{ ...titleStyle, opacity: 1 - exitQ, filter: exitQ > 0.01 ? `blur(${exitQ * EXIT_BLUR}px)` : undefined, position: 'relative' }}>
          {/* marker block: lime, swept in from the left behind the word; a dark copy of the word is revealed with it */}
          <span style={{ position: 'relative', display: 'inline-block' }}>
            <span aria-hidden style={{ position: 'absolute', inset: '0.06em -0.08em', background: LIME, transformOrigin: 'left center', transform: `scaleX(${markerScale})`, borderRadius: 10, zIndex: 0, boxShadow: `0 0 40px rgba(217,255,0,0.35)` }} />
            {chars.map((ch, i) => <span key={i} style={{ ...charStyle(i, false), visibility: markerScale > 0.995 ? 'hidden' : 'visible' }}>{ch}</span>)}
            <span aria-hidden style={{ position: 'absolute', left: 0, top: 0, zIndex: 2, clipPath: `inset(-20% ${Math.max(0, 100 - 100 * Math.min(1, markerScale) * 1.08)}% -20% 0)` }}>
              {chars.map((ch, i) => <span key={i} style={charStyle(i, true)}>{ch}</span>)}
            </span>
          </span>
        </div>
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', marginTop: 96, textAlign: 'center', fontFamily: MONO, fontSize: 28, fontWeight: 600, letterSpacing: '0.35em', color: 'rgba(255,255,255,0.6)', opacity: kickerIn * (1 - exitQ), filter: exitQ > 0.01 ? `blur(${exitQ * EXIT_BLUR}px)` : undefined, zIndex: 30 }}>smartvid.app</div>
      <div style={{ opacity: 1 - exitQ, filter: exitQ > 0.01 ? `blur(${exitQ * EXIT_BLUR}px)` : undefined }}>
        <Pill step={0} f={frame} a={40} b={50} left={960 - 215} top={722} />
      </div>
    </AbsoluteFill>
  );
};
