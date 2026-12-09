// assemble-then-type-flyin (fresh protagonist). Design space 480x270 via DesignStage, 156f timeline t = f/155 (not stretched; last frames are the still hold).
// Kept (AssembleThenTypeFlyin demo): 6 skeleton pieces with ft 0.04/0.07/0.10/0.13/0.17/0.20, seg(ft, ft+0.14, outBack), from offsets 60-220 + rot +-8deg,
// motion blur <=2px cleared at a>0.97; text blocks start 0.34 -> 0.76 (headline first, small labels last); per-char 3D with seeded rand(k) dx +-170 /
// dy +-130 / dz -120..-420 / rotX +-170 / rotY +-190 / rotZ +-120, perspective(600px) inside each char's own transform, seg(ft, ft+.13, outCubic), a>=1 -> transform none;
// step = clamp((0.94 - start - 0.13)/n, 0.002, 0.012); chars are inline-block spans in normal flow (spaces as nbsp); dark grid underlay.
// Changed: the skeleton pieces are six real crops of the step's screenshot (they land edge to edge and rebuild the real frame), the text stage types
// only allowed copy: step number, step label (large first), studio name, "n / 8", smartvid.app, tagline. Skin: bg #05070b, lime, Inter 900.
import React from 'react';
import { BRAND } from '../../../beat';
import { useCurrentFrame } from 'remotion';
import { DesignStage, E, lerp, rand, seg } from '../../../Motion';
import { Crop, Grid, NAME, STEPS, K } from './common';

type Tile = { rect: [number, number, number, number]; from: [number, number]; rot: number; ft: number };
const FR = [
  { from: [0, -60], rot: 0, ft: 0.04 }, { from: [80, -40], rot: 4, ft: 0.07 }, { from: [-140, -30], rot: -8, ft: 0.1 },
  { from: [220, 30], rot: 6, ft: 0.13 }, { from: [-70, 120], rot: -4, ft: 0.17 }, { from: [130, 60], rot: 5, ft: 0.2 },
] as const;
const RECTS: Record<'A' | 'B', [number, number, number, number][]> = {
  A: [[0, 0, 135, 900], [135, 0, 1305, 110], [135, 110, 495, 790], [630, 110, 810, 420], [630, 530, 405, 370], [1035, 530, 405, 370]],
  B: [[0, 0, 1440, 100], [0, 100, 135, 800], [135, 100, 1305, 360], [135, 460, 500, 440], [635, 460, 402, 440], [1037, 460, 403, 440]],
};
const tiles = (v: 'A' | 'B'): Tile[] => RECTS[v].map((rect, i) => ({ rect, ...FR[i] } as Tile));

const DK = 0.24; // design px per css px of the screenshot (0.24 x 4 = 0.96 stage px)
const IX = 67.25, IY = 42.5;

type Blk = { x?: number; r?: number; y: number; size: number; w: number; color: string; ls: number; start: number; text: string };
const mkBlocks = (n: number): Blk[] => {
  const label = STEPS[n - 1].label;
  return [
    { x: 52, y: 5, size: 17, w: 900, color: '#f2f5fa', ls: 0, start: 0.34, text: label },
    { x: 22, y: 5, size: 17, w: 900, color: BRAND.lime, ls: 0, start: 0.4, text: String(n) },
    { x: IX, y: 31, size: 5.6, w: 800, color: '#aab2bf', ls: 1.4, start: 0.58, text: NAME.toUpperCase() },
    { r: 480 - IX, y: 31, size: 5.6, w: 800, color: '#aab2bf', ls: 1.4, start: 0.64, text: `${n} / ${STEPS.length}` },
    { r: 480 - IX, y: 261, size: 5.4, w: 800, color: '#7d8593', ls: 1.4, start: 0.7, text: 'smartvid.app' },
    { x: IX, y: 261, size: 5.4, w: 800, color: BRAND.lime, ls: 1.4, start: 0.76, text: 'Every creative tool, one place.' },
  ];
};
const params = (n: number, base: number) => Array.from({ length: n }, (_, i) => { const k = base + i; return { dx: (rand(k) - 0.5) * 340, dy: (rand(k + 50) - 0.5) * 260, dz: -120 - rand(k + 99) * 300, rx: (rand(k + 7) - 0.5) * 340, ry: (rand(k + 13) - 0.5) * 380, rz: (rand(k + 23) - 0.5) * 240 }; });
const CHAR_P: Record<number, ReturnType<typeof params>[]> = {};
const getP = (n: number) => (CHAR_P[n] ??= mkBlocks(n).map((b, bi) => params(b.text.length, n * 1000 + bi * 100)));

export const Assemble: React.FC<{ n: number; file: string; variant: 'A' | 'B' }> = ({ n, file, variant }) => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / 155);
  const blocks = mkBlocks(n);
  const P = getP(n);
  const shellStyle = ({ from, rot, ft }: Tile): React.CSSProperties => {
    const a = seg(t, ft, ft + 0.14, E.outBack);
    const sp = a > 0 && a < 0.97 ? 1 - a : 0;
    return { position: 'absolute', opacity: t >= ft ? Math.min(1, seg(t, ft, ft + 0.05) * 1.5) : 0, transform: `translate(${lerp(a, from[0], 0)}px,${lerp(a, from[1], 0)}px) rotate(${lerp(a, rot, 0)}deg)`, filter: sp > 0.03 ? `blur(${sp * 2}px)` : 'none' };
  };
  const frameO = seg(t, 0.3, 0.4);
  return (
    <DesignStage bg={BRAND.bg}>
      <div style={{ position: 'absolute', inset: 0, background: BRAND.bg, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, opacity: 0.5, background: 'repeating-linear-gradient(0deg,transparent 0 23px,rgba(255,255,255,.03) 23px 24px),repeating-linear-gradient(90deg,transparent 0 23px,rgba(255,255,255,.03) 23px 24px)' }} />
        {tiles(variant).map((tl, i) => {
          const [x, y, w, h] = tl.rect;
          return (
            <div key={i} style={{ ...shellStyle(tl), left: IX + x * DK, top: IY + y * DK, width: w * DK + 0.3, height: h * DK + 0.3 }}>
              <Crop file={file} x={x} y={y} w={w + 1.2} h={h + 1.2} k={DK} />
            </div>
          );
        })}
        <div style={{ position: 'absolute', left: IX - 0.5, top: IY - 0.5, width: 1440 * DK + 1, height: 900 * DK + 1, border: `0.5px solid ${BRAND.lime}`, borderRadius: 1.5, opacity: frameO * 0.55, boxShadow: `0 0 6px ${BRAND.lime}66`, pointerEvents: 'none' }} />
        {blocks.map((b, bi) => {
          const len = b.text.length;
          const step = Math.min(0.012, Math.max(0.002, (0.94 - b.start - 0.13) / len));
          return (
            <div key={bi} style={{ position: 'absolute', top: b.y, ...(b.x != null ? { left: b.x } : { right: b.r }), font: `${b.w} ${b.size}px Inter, system-ui, sans-serif`, color: b.color, letterSpacing: b.ls, whiteSpace: 'nowrap' }}>
              {Array.from(b.text, (ch, k) => {
                const c = P[bi][k];
                const ft = b.start + k * step;
                const a = seg(t, ft, ft + 0.13, E.outCubic);
                return (
                  <span key={k} style={{ display: 'inline-block', opacity: a > 0 ? Math.min(1, a * 1.8) : 0, transform: a >= 1 ? 'none' : `perspective(600px) translate3d(${lerp(a, c.dx, 0)}px,${lerp(a, c.dy, 0)}px,${lerp(a, c.dz, 0)}px) rotateX(${lerp(a, c.rx, 0)}deg) rotateY(${lerp(a, c.ry, 0)}deg) rotateZ(${lerp(a, c.rz, 0)}deg)` }}>{ch === ' ' ? ' ' : ch}</span>
                );
              })}
            </div>
          );
        })}
      </div>
    </DesignStage>
  );
};
void K; void Grid;
