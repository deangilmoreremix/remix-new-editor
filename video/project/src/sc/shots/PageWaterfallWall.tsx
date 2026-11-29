// Port of video-shotcraft demo ui-entrance/page-waterfall-wall (VerticalTicker + 3 columns, loop 12/9/14s, middle reversed,
// rotateX 20deg, perspective 1000, scale 1.2, mask 200px, camera push 1 -> 1.06). Surface only is adapted:
// items are the top viewport (0,0,1920,1080) of 12 real app pages.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Slice } from '../Slice';
import { BRAND, beatF } from '../beat';

export const WATERFALL_BEATS = 10;

const BG = BRAND.bg;
const COL_W = 560;
const GAP = 30;
const ITEM_H = Math.round((COL_W * 1080) / 1920); // 315
const FPS = 30;

const PAGES = [
  ['video', 'cinema', 'edit', 'ai-vfx'],
  ['image', 'director', 'character', 'effects'],
  ['avatar', 'workbench', 'templates', 'video-agent'],
];
const LOOPS = [12, 9, 14]; // seconds
const DIRS: (-1 | 1)[] = [-1, 1, -1];

const Item: React.FC<{ page: string }> = ({ page }) => (
  <div
    style={{
      position: 'relative',
      width: COL_W,
      height: ITEM_H,
      borderRadius: 16,
      overflow: 'hidden',
      background: BG,
      boxShadow: '0 12px 40px rgba(0,0,0,0.6), 0 0 28px rgba(217,255,0,0.10)',
    }}
  >
    <div style={{ width: 1920, height: 1080, transform: `scale(${COL_W / 1920})`, transformOrigin: '0 0' }}>
      <Slice page={page} rect={{ x: 0, y: 0, w: 1920, h: 1080 }} />
    </div>
    <div
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius: 16,
        boxShadow: 'inset 0 0 0 1px rgba(217,255,0,0.45), inset 0 0 0 2px rgba(255,255,255,0.08)',
      }}
    />
  </div>
);

const Column: React.FC<{ pages: string[]; loop: number; dir: -1 | 1 }> = ({ pages, loop, dir }) => {
  const frame = useCurrentFrame();
  const loopFrames = loop * FPS;
  const p = (frame % loopFrames) / loopFrames;
  const ty = dir === -1 ? p * -50 : -50 + p * 50;
  return (
    <div style={{ width: COL_W, height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', flexDirection: 'column', transform: `translateY(${ty}%)`, willChange: 'transform' }}>
        {[...pages, ...pages].map((pg, i) => (
          <div key={i} style={{ marginBottom: GAP }}>
            <Item page={pg} />
          </div>
        ))}
      </div>
    </div>
  );
};

export const PageWaterfallWall: React.FC<{ D: number }> = ({ D }) => {
  const frame = useCurrentFrame();
  const push = interpolate(frame, [0, D], [1, 1.06]);
  const fadeIn = interpolate(frame, [0, 3], [0.35, 1], { extrapolateRight: "clamp" }); // crisp beat cut (was an 8f dip from black)
  const MASK = 200;
  return (
    <AbsoluteFill style={{ backgroundColor: BG, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${push})`, opacity: fadeIn }}>
        <AbsoluteFill style={{ overflow: 'hidden' }}>
          <div
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              justifyContent: 'center',
              gap: GAP,
              transform: 'perspective(1000px) rotateX(20deg) scale(1.2)',
              transformOrigin: 'center center',
            }}
          >
            {PAGES.map((pg, i) => (
              <Column key={i} pages={pg} loop={LOOPS[i]} dir={DIRS[i]} />
            ))}
          </div>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: MASK, background: `linear-gradient(to bottom, ${BG} 0%, transparent 100%)`, zIndex: 10 }} />
          <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: MASK, background: `linear-gradient(to top, ${BG} 0%, transparent 100%)`, zIndex: 10 }} />
        </AbsoluteFill>
      </AbsoluteFill>
      {/* skin: lime glow behind/over the wall + depth falloff to dark at the far (top) end */}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          background:
            'radial-gradient(ellipse 55% 45% at 50% 62%, rgba(217,255,0,0.10) 0%, rgba(217,255,0,0) 70%),' +
            `linear-gradient(to bottom, rgba(5,7,11,0.8) 0%, rgba(5,7,11,0.35) 18%, rgba(5,7,11,0) 45%, rgba(5,7,11,0) 100%),` +
            'radial-gradient(ellipse 80% 80% at 50% 55%, rgba(5,7,11,0) 60%, rgba(5,7,11,0.45) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};

export const WATERFALL_D = beatF(WATERFALL_BEATS);
