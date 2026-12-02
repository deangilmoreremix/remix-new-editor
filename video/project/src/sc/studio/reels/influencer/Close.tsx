// ui-to-brand-morph, variant A icon-flip-bloom (outro) ported from demos/outro/ui-to-brand-morph/IconFlipBloomLogo.tsx.
// Kept (all tuned, frames of the demo): icon entrance spring(damping 13, stiffness 140, mass .8) 0-10, anticipation wobble 12-34 [0,-12,14,-18,0] deg (inOut sin, origin center 78%),
// Y-axis flip 34-46 scaleX 1 -> .04 with Easing.in(cubic) + two lagging ghosts (opacity .22/.14, blur 6 px, +.12/+.24) + blur up to 5 px, ENTITY SWAP at scaleX .04 on frame 46,
// bloom spring(damping 11, stiffness 130, mass .9): 5 petals open from the vertical line (angle -90 -> spread, length 20 -> 38, width 3 -> 15) and the mark scaleX .04 -> 1,
// mark shifts left over 64-82 (outCubic), wordmark letters stagger 2.2 f, 10 f each.
// Changed: the "UI icon" is the REAL app logo cropped from the studio screenshot (it is the UI element that flips into the brand mark); the flower is lime; the wordmark follows the card's
// own note (each letter lands from large + blurred to small + sharp, scale 2.4 -> 1, blur 18 -> 0, not a sideways sweep); text is the studio name, the brand line and smartvid.app.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BRAND } from '../../../beat';
import { Cr, clamp } from './common';
import { STU } from './common';

const SZ = 300;
const FlowerMark: React.FC<{ size: number; bloom: number }> = ({ size, bloom }) => (
  <svg width={size} height={size} viewBox="-50 -50 100 100">
    {Array.from({ length: 5 }).map((_, i) => {
      const finalAngle = -90 + (i - 2) * (360 / 5);
      const angle = interpolate(bloom, [0, 1], [-90, finalAngle]);
      const len = interpolate(bloom, [0, 1], [20, 38]);
      const wid = interpolate(bloom, [0, 1], [3, 15]);
      return <ellipse key={i} cx={0} cy={-len / 2} rx={wid / 2} ry={len / 2} fill={BRAND.lime} opacity={0.95} transform={`rotate(${angle + 90})`} />;
    })}
    <circle r={interpolate(bloom, [0, 1], [2, 9])} fill="#fff" />
  </svg>
);

const Logo: React.FC<{ size: number }> = ({ size }) => (
  <div style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', background: '#000' }}>
    <Cr file="overview" r={[31, 15, 79, 63]} s={size / 48} radius={size / 2} />
  </div>
);

export const Close: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const FLIP_START = 34, FLIP_MID = 46, WORD_START = 66;
  const inT = spring({ frame, fps, config: { damping: 13, stiffness: 140, mass: 0.8 } });
  const wobble = interpolate(frame, [12, 18, 24, 30, FLIP_START], [0, -12, 14, -18, 0], { ...clamp, easing: Easing.inOut(Easing.sin) });
  const flipIn = interpolate(frame, [FLIP_START, FLIP_MID], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  const iconScaleX = interpolate(flipIn, [0, 1], [1, 0.04]);
  const bloomSpring = spring({ frame: frame - FLIP_MID, fps, config: { damping: 11, stiffness: 130, mass: 0.9 } });
  const bloom = frame < FLIP_MID ? 0 : bloomSpring;
  const markScaleX = interpolate(bloom, [0, 1], [0.04, 1]);
  const shift = interpolate(frame, [WORD_START - 2, WORD_START + 16], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const word = 'AI Influencer';
  const WORD_W = 974, GAP = 50, GROUP = SZ + GAP + WORD_W;
  const markFinal = (1920 - GROUP) / 2 + SZ / 2; // centre x of the mark after the shift
  const markX = interpolate(shift, [0, 1], [960, markFinal]);
  const wordLeft = markFinal - SZ / 2 + SZ + GAP;
  const showIcon = frame < FLIP_MID;
  const ghosts = frame >= FLIP_START && frame < FLIP_MID ? [0.12, 0.24] : [];
  const ICON = 154;
  const tag = interpolate(frame, [100, 114], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: markX, top: 430, transform: 'translate(-50%, -50%)' }}>
        {showIcon ? (
          <>
            {ghosts.map((g, i) => (
              <div key={i} style={{ position: 'absolute', left: '50%', top: '50%', transform: `translate(-50%, -50%) scaleX(${Math.min(1, iconScaleX + g)})`, opacity: 0.22 - i * 0.08, filter: 'blur(6px)' }}><Logo size={ICON} /></div>
            ))}
            <div style={{ transform: `scale(${inT}) rotate(${wobble}deg) scaleX(${iconScaleX})`, transformOrigin: 'center 78%', filter: flipIn > 0.3 ? `blur(${flipIn * 5}px)` : 'none', opacity: inT }}><Logo size={ICON} /></div>
          </>
        ) : (
          <div style={{ transform: `scaleX(${markScaleX})` }}><FlowerMark size={SZ} bloom={bloom} /></div>
        )}
      </div>
      <div style={{ position: 'absolute', left: wordLeft, top: 430, transform: 'translateY(-50%)', display: 'flex', fontFamily: BRAND.font, fontWeight: 900, fontSize: 150, color: '#fff', whiteSpace: 'pre', lineHeight: 1 }}>
        {word.split('').map((ch, i) => {
          const cT = interpolate(frame, [WORD_START + i * 2.2, WORD_START + i * 2.2 + 10], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
          return <span key={i} style={{ display: 'inline-block', opacity: Math.min(1, cT * 2.5), transform: `scale(${2.4 - 1.4 * cT})`, filter: `blur(${(1 - cT) * 18}px)` }}>{ch}</span>;
        })}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 560, textAlign: 'center', opacity: tag, transform: `translateY(${(1 - tag) * 14}px)` }}>
        <div style={{ fontFamily: BRAND.font, fontWeight: 700, fontSize: 46, color: 'rgba(255,255,255,.78)', letterSpacing: '0.01em' }}>Every creative tool, one place.</div>
        <div style={{ display: 'inline-block', marginTop: 34, fontFamily: BRAND.font, fontWeight: 900, fontSize: 52, color: BRAND.bg, padding: '10px 30px', borderRadius: 999, background: BRAND.lime }}>smartvid.app</div>
      </div>
    </AbsoluteFill>
  );
};
void STU;
