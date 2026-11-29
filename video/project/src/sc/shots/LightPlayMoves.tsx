// Port of demos/effects/light-play-moves/SpotlightSweepReveal.tsx (card light-play-moves, variant A "spotlight-sweep").
// Why A: the AI-VFX / Effects features are a WALL of real effect thumbnails; A is the only variant that reveals a whole surface
// (dark wall -> light sweeps and lights what it touches -> everything lit). B needs one hero card, D needs a white-text impact frame.
// Kept from the demo (all tuned): dark layer resident at opacity 0.07; bright layer behind a moving radial mask (circle 380px, 0.95 hard core);
// spot x = 960 + 560*sin(2*pi*f/55), two swings to f110; f110-125 full brighten out-cubic while the light (cone + soft spot + mask layer) fades LINEARLY
// (spread/decay decoupled); light layers are mounted conditionally and unmounted at f125; 35f true stillness at the end; cone polygon and spot geometry.
// Changed: title text -> the real wall (6x3 AI-VFX effect thumbnails from the ai-vfx page + 2x4 effect templates from the effects page), light skinned
// white/lime on #05070b; the cone's bottom edge gets a soft fade (the demo's polygon edge shows as a hard line on a lit wall). Shot is 11 beats (~162f) so the full 35f demo hold fits exactly; the extra frames beyond f160 are still.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../beat';
import { Slice } from '../Slice';

export const LIGHTPLAY_BEATS = 11; // ~162f (demo: 160f)
export const LIGHTPLAY_SFX_HINTS = [
  { at: 0, kind: 'riser', note: 'light swings in, soft air under the sweep' },
  { at: 14, kind: 'whoosh', note: 'first pass across the wall (peak right)' },
  { at: 41, kind: 'whoosh', note: 'swing back (peak left)' },
  { at: 69, kind: 'whoosh', note: 'second pass' },
  { at: 110, kind: 'impact', note: 'light settles, wall comes fully up' },
  { at: 112, kind: 'sparkle', note: 'wall lit' },
];

const CX = 960;
const CY = 540;
const AMP = 560;
const PERIOD = 55;
const SWEEP_END = 110;
const REVEAL_END = 125;
const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// ---- wall geometry (page CSS px, laid out then scaled) ----
const AI_XS = [387, 592, 796, 1001, 1206, 1410];
const AI_YS = [644, 913, 1182];
const AI_W = 191;
const AI_H = 255;
const GAP = 14;
const EF_XS = [101, 281];
const EF_YS = [712, 930, 1148, 1366];
const EF_W = 154;
const EF_H = 178; // thumbnail + its own name caption (the "Image" sub-label is cut away)
const WALL_H = AI_YS.length * AI_H + (AI_YS.length - 1) * GAP; // 793
const EF_GAP = (WALL_H - EF_YS.length * EF_H) / (EF_YS.length - 1);
const EF_BLOCK_W = EF_W * 2 + GAP;
const SEP = 44;
const WALL_W = EF_BLOCK_W + SEP + AI_XS.length * AI_W + (AI_XS.length - 1) * GAP;
const ZOOM = 1.1;

const Wall: React.FC = () => (
  <div style={{ position: 'absolute', left: (1920 - WALL_W * ZOOM) / 2, top: (1080 - WALL_H * ZOOM) / 2, width: WALL_W, height: WALL_H, zoom: ZOOM }}>
    {EF_YS.flatMap((y, r) =>
      EF_XS.map((x, c) => (
        <div key={`e${r}${c}`} style={{ position: 'absolute', left: c * (EF_W + GAP), top: r * (EF_H + EF_GAP) }}>
          <Slice page="effects" rect={{ x, y, w: EF_W, h: EF_H }} radius={14} />
        </div>
      )),
    )}
    {AI_YS.flatMap((y, r) =>
      AI_XS.map((x, c) => (
        <div key={`a${r}${c}`} style={{ position: 'absolute', left: EF_BLOCK_W + SEP + c * (AI_W + GAP), top: r * (AI_H + GAP) }}>
          <Slice page="ai-vfx" rect={{ x, y, w: AI_W, h: AI_H }} radius={14} />
        </div>
      )),
    )}
  </div>
);

export const LightPlayMoves: React.FC<{ D: number }> = () => {
  const f = useCurrentFrame();
  const sweepF = Math.min(f, SWEEP_END);
  const x = CX + AMP * Math.sin((2 * Math.PI * sweepF) / PERIOD);

  const brighten = interpolate(f, [SWEEP_END, REVEAL_END], [0, 1], { easing: Easing.out(Easing.cubic), ...CL });
  const fadeOut = interpolate(f, [SWEEP_END, REVEAL_END], [1, 0], CL);
  const sweepAlive = f < REVEAL_END;

  const maskGrad = `radial-gradient(circle 380px at ${x}px ${CY}px, rgba(0,0,0,1) 0%, rgba(0,0,0,0.95) 45%, rgba(0,0,0,0) 100%)`;

  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      {/* resident dark wall */}
      <AbsoluteFill style={{ opacity: 0.07 }}>
        <Wall />
      </AbsoluteFill>

      {sweepAlive && (
        <>
          {/* light cone, converges from the top onto the spot */}
          <AbsoluteFill
            style={{
              opacity: fadeOut,
              WebkitMaskImage: `linear-gradient(to bottom, #000 ${CY + 20}px, transparent ${CY + 230}px)`,
              maskImage: `linear-gradient(to bottom, #000 ${CY + 20}px, transparent ${CY + 230}px)`,
              clipPath: `polygon(${CX - 70}px -40px, ${CX + 70}px -40px, ${x + 420}px ${CY + 230}px, ${x - 420}px ${CY + 230}px)`,
              background: 'linear-gradient(to bottom, rgba(236,255,140,0.16), rgba(236,255,140,0.03) 85%, rgba(236,255,140,0) 100%)',
            }}
          />
          {/* soft pool of light on the wall */}
          <AbsoluteFill
            style={{
              opacity: fadeOut,
              background: `radial-gradient(circle 460px at ${x}px ${CY}px, rgba(236,255,150,0.22) 0%, rgba(236,255,150,0.08) 55%, rgba(236,255,150,0) 100%)`,
            }}
          />
          {/* lit wall behind the moving mask */}
          <AbsoluteFill style={{ opacity: fadeOut, WebkitMaskImage: maskGrad, maskImage: maskGrad }}>
            <Wall />
          </AbsoluteFill>
        </>
      )}

      {/* fully lit, settles to true stillness */}
      <AbsoluteFill style={{ opacity: brighten }}>
        <Wall />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
