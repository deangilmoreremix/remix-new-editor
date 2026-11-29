// Port of video-shotcraft card `carousel-3d` (demos/ui-entrance/carousel-3d/Carousel3D.tsx).
// Kept from the demo: 480x270 design coords (DesignStage), N=8 cards at i*360/N, RADIUS=190, ring transform
// rotateY(spin) is the only per-frame variable, card container = rotateY(base) translateZ(RADIUS) every frame (never X/Z),
// front + back faces share one face with back = rotateY(180) and backface-visibility:hidden (+ -webkit-),
// perspective 950px, fixed camera translateZ(${-90 * K}px) rotateX(-8deg) translateY(${-10 * K}px), ground disc 460x460 rotateX(90deg)
// radial at 14% alpha, spin = exactly one revolution over the shot so the last frame meets the first (seamless).
// Changed: faces are real template tiles sliced from the baked Templates page (8 distinct tiles, no repeats), cards are landscape
// 108x66 (tile aspect 348:212, left/top offsets paired), bg #05070b with a soft lime glow (ground disc + backdrop), lime hairline
// that fades in on whichever card faces the camera, a mild depth shade on cards turned away. One revolution per D frames
// (demo: 168f/rev; at ~148f it is ~14% faster, still an integer number of turns). No text overlays.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { BRAND, beatF } from '../beat';
import { DesignStage } from '../Motion';
import { Slice } from '../Slice';

export const CAROUSEL_BEATS = 10; // ~148f
export const CAROUSEL_SFX_HINTS = [
  { at: 0, kind: 'whoosh' as const, note: 'ring is already turning; soft air bed' },
  ...Array.from({ length: 8 }, (_, k) => ({ at: Math.round((k * beatF(CAROUSEL_BEATS)) / 8), kind: 'click' as const, note: 'a tile faces the camera' })),
];

// Demo parameters live in 480x270 design coords; K scales them 1:1 onto a 1920x1080 stage so tile text rasterises at final size.
const K = 4;
const N = 8;
const RADIUS = 190 * K;
const CW = 108 * K;
const CH = 66 * K; // 348:212
const TILE_W = 348;
const TILE_H = 212;
// Template tile indexes in live-layout templates.cards (no tile with count text; titles are real tile art)
const TILES = [
  { x: 460, y: 702 }, // Instagram Reel Generator
  { x: 1180, y: 702 }, // Reaction Thumbnail
  { x: 460, y: 1221 }, // Comic Book Style
  { x: 1540, y: 1740 }, // Disney / Pixar Style
  { x: 820, y: 1221 }, // GTA Loading Screen
  { x: 460, y: 1740 }, // Magazine Cover
  { x: 1540, y: 1221 }, // Ghibli Style
  { x: 100, y: 1445 }, // Cyberpunk Style
];

export const Carousel3D: React.FC<{ D: number }> = ({ D }) => {
  const frame = useCurrentFrame();
  const spin = (frame / D) * 360; // integer number of turns -> frame D == frame 0

  return (
    <DesignStage w={1920} h={1080} bg={BRAND.bg}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          overflow: 'hidden',
          perspective: `${950 * K}px`,
          background: `radial-gradient(ellipse at 50% 55%, rgba(217,255,0,.07) 0%, ${BRAND.bg} 70%)`,
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: 0,
            height: 0,
            transformStyle: 'preserve-3d',
            willChange: 'transform',
            transform: `translateZ(${-90 * K}px) rotateX(-8deg) translateY(${-10 * K}px)`,
          }}
        >
          <div style={{ position: 'absolute', transformStyle: 'preserve-3d', willChange: 'transform', transform: `rotateY(${spin}deg)` }}>
            {TILES.map((tile, i) => {
              const base = (i * 360) / N;
              const az = ((base + spin) * Math.PI) / 180;
              const facing = Math.cos(az); // 1 = nearest the camera
              const hair = Math.min(1, Math.max(0, (facing - 0.88) / 0.1));
              const shade = 0.5 * Math.min(1, Math.max(0, (0.6 - facing) / 1.6));
              const faceStyle: React.CSSProperties = {
                position: 'absolute',
                inset: 0,
                borderRadius: 4 * K,
                overflow: 'hidden',
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                background: '#0b0d12',
                boxShadow: `0 ${12 * K}px ${34 * K}px rgba(0,0,0,.5), 0 0 ${(2 + 6 * hair) * K}px rgba(217,255,0,${0.35 * hair})`,
              };
              const face = (
                <>
                  <div style={{ zoom: CW / TILE_W, width: TILE_W, height: TILE_H }}>
                    <Slice page="templates" rect={{ x: tile.x, y: tile.y, w: TILE_W, h: TILE_H }} />
                  </div>
                  <div style={{ position: 'absolute', inset: 0, background: `rgba(5,7,11,${shade})` }} />
                  <div style={{ position: 'absolute', inset: 0, borderRadius: 4 * K, boxSizing: 'border-box', border: `${0.6 * K}px solid rgba(217,255,0,${0.95 * hair})` }} />
                </>
              );
              return (
                <div
                  key={i}
                  style={{
                    position: 'absolute',
                    left: -CW / 2,
                    top: -CH / 2,
                    width: CW,
                    height: CH,
                    transformStyle: 'preserve-3d',
                    transform: `rotateY(${base}deg) translateZ(${RADIUS}px)`,
                  }}
                >
                  <div style={faceStyle}>{face}</div>
                  <div style={{ ...faceStyle, transform: 'rotateY(180deg)' }}>{face}</div>
                </div>
              );
            })}
          </div>
          <div
            style={{
              position: 'absolute',
              left: -230 * K,
              top: 70 * K,
              width: 460 * K,
              height: 460 * K,
              borderRadius: '50%',
              transform: 'rotateX(90deg)',
              background: 'radial-gradient(circle, rgba(217,255,0,.14) 0%, transparent 62%)',
            }}
          />
        </div>
      </div>
    </DesignStage>
  );
};
