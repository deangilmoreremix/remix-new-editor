// Port of demos/ui-entrance/runway-ground-skim/RunwayGroundSkim.tsx (v6, card runway-ground-skim).
// Kept from the demo (all tuned): START0 6f, GAP 1.5f (+ seeded jitter <= 1.2f), FALL 9f with distance ~ t^2, zero rebound,
// hover heights 560 + (i%3)*160, in-air brighten 1.35x, rise rotX 66 -> 0 over f38-94 (easeRise), camera z -620 -> -320 -> far,
// perspective 1050, perspectiveOrigin 30% -> 50%, anchor 58% -> 50%, haze/vignette/near-blur layers fading with the rise.
// Changed: the grey fake dashboard -> real slices of the Image Studio texture (rail, banner, composer, steps, gallery heading,
// chips, first row of gallery tiles) landing in their real slots on an empty ground; the real typing recording plays in the
// composer prompt row only; ink/purple skin -> app dark + lime. Ground is the page scaled by K so the demo's camera numbers hold.
import React from 'react';
import { AbsoluteFill, Easing, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { Slice } from '../Slice';
import { Rect } from '../masks';
import { BRAND } from '../beat';

export const RUNWAY_BEATS = 8; // ~118f: demo timeline (118f) with the landed hold stretched only if D is longer
export const RUNWAY_SFX_HINTS = [
  { at: 6, kind: 'whoosh', note: 'first slices start to fall' },
  { at: 22, kind: 'impact', note: 'rain of slices touches down (mid-fall cluster)' },
  { at: 40, kind: 'riser', note: 'page tilts up to face the camera' },
  { at: 94, kind: 'sparkle', note: 'page settled, typing finished' },
];

const DEMO_END = 118;
const easeRise = Easing.bezier(0.42, 0, 0.16, 1);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const mulberry32 = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ---- real Image Studio page geometry (page CSS px) ----
const PAGE = 'image';
const K = 2.4; // page px -> ground units (the demo's ground is 4600 wide; ours 1920*K = 4608)
const Y0 = 56; // below the header bar (logo / Sign In are skipped)
const Y1 = 1196; // bottom of the gallery tile title/author rows
const PAD = 26; // ground margin around the page region
const GW = (1920 + 2 * PAD) * K;
const GH = (Y1 - Y0 + 2 * PAD) * K;

const RAIL: Rect = { x: 0, y: Y0, w: 70, h: Y1 - Y0 };
const BANNER: Rect = { x: 88, y: 76, w: 1812, h: 272 };
const COMPOSER: Rect = { x: 88, y: 356, w: 1812, h: 194 };
const STEPS: Rect[] = [
  { x: 88, y: 572, w: 904, h: 78 },
  { x: 996, y: 572, w: 904, h: 78 },
  { x: 88, y: 654, w: 904, h: 78 },
  { x: 996, y: 654, w: 904, h: 78 },
];
const HEAD: Rect = { x: 88, y: 778, w: 520, h: 56 };
const CHIPS: Rect = { x: 88, y: 842, w: 1812, h: 66 };
const TILE_X = [97, 355, 614, 872, 1130, 1388, 1647];
const TILES: Rect[] = TILE_X.map((x) => ({ x: x - 2, y: 928, w: 248, h: Y1 - 928 }));

// prompt row of the recording (page px; the recording is a 1920x1080 page capture laid out like the texture): ONLY this strip is shown
const VID: Rect = { x: 440, y: 368, w: 1370, h: 72 };
const VID_START = 39; // frame the recording enters; typing starts ~1.4 s into it, finishes before f~103 at 2.4x
const VID_RATE = 2.4;
const VID_SEEK_F = 40; // trimBefore (source frames)

const fadeBottom = (px: number, h: number): React.CSSProperties => ({
  WebkitMaskImage: `linear-gradient(180deg, #000 ${h - px}px, transparent ${h}px)`,
  maskImage: `linear-gradient(180deg, #000 ${h - px}px, transparent ${h}px)`,
});

const sl = (r: Rect, radius = 0, style?: React.CSSProperties) => <Slice page={PAGE} rect={r} radius={radius} style={style} />;

// the capture's claim mask leaves a dark block under the banner title: re-cover it with banner pixels from just below it
// the baked claim masks now use tight padding, so the banner and step 1 are plain real slices (no repaint, no typeset text)
const Banner: React.FC = () => sl(BANNER, 26) as React.ReactElement;

const Composer: React.FC = () => (
  <div style={{ position: 'relative', width: COMPOSER.w, height: COMPOSER.h }}>
    {sl(COMPOSER, 26)}
    <Sequence from={VID_START} layout="none">
      <div style={{ position: 'absolute', left: VID.x - COMPOSER.x, top: VID.y - COMPOSER.y, width: VID.w, height: VID.h, overflow: 'hidden', background: '#0f0f10' }}>
        <OffthreadVideo
          src={staticFile('cap/s04-typing.mp4')}
          muted
          playbackRate={VID_RATE}
          trimBefore={VID_SEEK_F}
          style={{ position: 'absolute', left: -VID.x, top: -VID.y, width: 1920, height: 1080, maxWidth: 'none' }}
        />
      </div>
    </Sequence>
  </div>
);

type Item = { rect: Rect; node: React.ReactNode; fade?: number };
// UI position order, row-major left -> right (demo rule)
const ITEMS: Item[] = [
  { rect: RAIL, node: sl(RAIL, 0), fade: 70 },
  { rect: BANNER, node: <Banner /> },
  { rect: COMPOSER, node: <Composer /> },
  { rect: STEPS[0], node: sl(STEPS[0], 22) },
  { rect: STEPS[1], node: sl(STEPS[1], 22) },
  { rect: STEPS[2], node: sl(STEPS[2], 22) },
  { rect: STEPS[3], node: sl(STEPS[3], 22) },
  { rect: HEAD, node: sl(HEAD) },
  { rect: CHIPS, node: sl(CHIPS) },
  ...TILES.map((r): Item => ({ rect: r, node: sl(r, 14), fade: 64 })),
];

const gx = (r: Rect) => (r.x + PAD) * K;
const gy = (r: Rect) => (r.y - Y0 + PAD) * K;

export const RunwayGroundSkim: React.FC<{ D: number }> = ({ D }) => {
  const f = useCurrentFrame();
  const frame = D < DEMO_END ? (f * DEMO_END) / D : f;
  const rand = mulberry32(20260718);
  const jit = ITEMS.map(() => rand() * 1.2); // <= 1.2f jitter, order never flips

  const START0 = 6, GAP = 1.5, FALLF = 9;
  const lifts = ITEMS.map((_, i) => {
    const t = frame - (START0 + i * GAP + jit[i]);
    const H = 560 + (i % 3) * 160;
    if (t <= 0) return H;
    const p = t / FALLF;
    if (p < 1) return H * (1 - p * p); // gravity: distance ~ t^2
    return 0; // lands and stops: zero rebound
  });

  const riseP = interpolate(frame, [38, 94], [0, 1], { easing: easeRise, ...clamp });
  const landP = interpolate(frame, [0, 34], [0, 1], { easing: Easing.bezier(0.3, 0.1, 0.6, 0.9), ...clamp });
  const rx = interpolate(landP, [0, 1], [72, 66]) - 66 * riseP;
  const Z_END = -1950; // ground (GW wide) fits the frame with a margin when facing the camera
  const z = interpolate(landP, [0, 1], [-620, -320]) + riseP * (Z_END - -320);
  const bright = interpolate(frame, [0, 32, 86], [0.32, 0.8, 1.0], clamp);
  const anchorTop = 58 - riseP * 8;
  const perspY = 30 + riseP * 20;

  const cam = (children: React.ReactNode, extra?: React.CSSProperties) => (
    <AbsoluteFill style={{ perspective: 1050, perspectiveOrigin: `50% ${perspY}%`, ...extra }}>
      <div style={{
        position: 'absolute', left: '50%', top: `${anchorTop}%`, width: 0, height: 0,
        transformStyle: 'preserve-3d',
        transform: `translateZ(${z}px) rotateX(${rx}deg)`,
      }}>
        {children}
      </div>
    </AbsoluteFill>
  );

  const scene = (
    <div style={{ position: 'absolute', transformStyle: 'preserve-3d', transform: `translate(${-GW / 2}px, ${-GH / 2}px)` }}>
      {/* ground: empty runway with faint slot outlines + lime neon edge */}
      <div style={{ filter: `brightness(${bright})` }}>
        <div style={{
          width: GW, height: GH, background: '#05070b', borderRadius: 60, position: 'relative', overflow: 'hidden',
          boxShadow: '0 0 0 5px rgba(217,255,0,0.55), 0 0 90px 10px rgba(217,255,0,0.18)',
        }}>
          {ITEMS.map((it, i) => lifts[i] > 0 ? (
            <div key={i} style={{
              position: 'absolute', left: gx(it.rect), top: gy(it.rect), width: it.rect.w * K, height: it.rect.h * K,
              border: '3px solid rgba(255,255,255,0.07)', borderRadius: 40, boxSizing: 'border-box',
            }} />
          ) : null)}
        </div>
      </div>
      {/* soft ground shadows */}
      {ITEMS.map((it, i) => {
        const h = lifts[i];
        if (h < 2) return null;
        return (
          <div key={'sh' + i} style={{
            position: 'absolute', left: gx(it.rect) + 20, top: gy(it.rect) + 14, width: it.rect.w * K - 40, height: it.rect.h * K,
            transform: `translateZ(1px) translate(${h * 0.08}px, ${h * 0.12}px) scale(${1 + h * 0.0004})`,
            background: 'rgba(0,0,0,0.9)', borderRadius: 40,
            filter: `blur(${10 + h * 0.03}px)`,
            opacity: Math.max(0.12, 0.38 - h * 0.0003),
          }} />
        );
      })}
      {/* airborne slices: same orientation as the ground, lifted on Z; spotlit while in the air */}
      {ITEMS.map((it, i) => {
        const h = lifts[i];
        const airLit = h > 2 ? Math.max(1.35, bright) : bright;
        return (
          <div key={'c' + i} style={{
            position: 'absolute', left: gx(it.rect), top: gy(it.rect),
            width: it.rect.w, height: it.rect.h,
            transform: `translateZ(${h}px) scale(${K})`, transformOrigin: '0 0',
            filter: `brightness(${airLit})`,
            ...(it.fade ? fadeBottom(it.fade, it.rect.h) : {}),
          }}>
            {it.node}
          </div>
        );
      })}
    </div>
  );

  const airOp = 1 - riseP;

  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <AbsoluteFill style={{
        background: `radial-gradient(ellipse 60% 14% at 50% 40%, rgba(217,255,0,${(0.12 + landP * 0.08) * airOp}), transparent 75%)`,
      }} />
      {cam(scene)}
      {airOp > 0.02 && (
        <AbsoluteFill style={{
          filter: 'blur(10px) brightness(0.88)', opacity: airOp,
          WebkitMaskImage: 'linear-gradient(180deg, transparent 60%, rgba(0,0,0,0.7) 84%, black 98%)',
          maskImage: 'linear-gradient(180deg, transparent 60%, rgba(0,0,0,0.7) 84%, black 98%)',
        }}>
          {cam(scene)}
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{
        background: 'linear-gradient(180deg, rgba(3,4,6,0.9) 0%, rgba(3,4,6,0.35) 16%, transparent 32%)',
        opacity: airOp, pointerEvents: 'none',
      }} />
      <AbsoluteFill style={{
        background: 'radial-gradient(ellipse 95% 90% at 50% 55%, transparent 50%, rgba(2,3,5,0.55) 85%, rgba(1,2,3,0.88) 100%)',
        opacity: 1 - riseP * 0.55, pointerEvents: 'none',
      }} />
    </AbsoluteFill>
  );
};
