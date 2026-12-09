import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { GuideImg } from '../../StudioFilm';
import { BG, CL, FILES, LIME, PX, Pill, S, STUDIO_ID, Patch, PageBox, clamp01 } from './common';

// skeleton-reveal (fresh protagonist). Demo kept: marker doodle that "boils" (new seed every 5f), one-beat swap (8f ease-in retreat -14% +
// spring(16,160) skeleton in), skeleton rows slide in staggered 6f, push-in 1 -> ~1.34 inOut-cubic, grey bars "develop" into the REAL
// content row by row (12f each, stagger), last item half a beat late. The surface is the real screenshot: every band is covered by a skeleton
// (grey bars) that dissolves to the real pixels; the sidebar is a band too, so the app is "grey" before it is "real".
export type Band = { x: number; y: number; w: number; h: number; r?: number; wipe?: boolean; late?: number };
export type SkelCfg = { file: string; bands: Band[]; focus: [number, number]; z1: number; doodle?: boolean; gap?: number; patches?: { x: number; y: number; w: number; h: number }[] };

const mul = (a: number) => () => { let t = (a += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const wob = (x1: number, y1: number, x2: number, y2: number, seed: number, amp = 5, n = 9) => {
  const r = mul(seed); const pts: string[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push(`${i ? 'L' : 'M'} ${x1 + (x2 - x1) * t + (r() - 0.5) * amp * 2} ${y1 + (y2 - y1) * t + (r() - 0.5) * amp * 2}`); }
  return pts.join(' ');
};
const blob = (x: number, y: number, w: number, h: number, seed: number, amp = 7, rr = 50) => {
  const r = mul(seed); const j = () => (r() - 0.5) * amp * 2;
  return `M ${x + rr + j()} ${y + j()} L ${x + w / 2 + j()} ${y + j()} L ${x + w - rr + j()} ${y + j()} Q ${x + w + j()} ${y + j()} ${x + w + j()} ${y + rr + j()} L ${x + w + j()} ${y + h / 2 + j()} L ${x + w + j()} ${y + h - rr + j()} Q ${x + w + j()} ${y + h + j()} ${x + w - rr + j()} ${y + h + j()} L ${x + w / 2 + j()} ${y + h + j()} L ${x + rr + j()} ${y + h + j()} Q ${x + j()} ${y + h + j()} ${x + j()} ${y + h - rr + j()} L ${x + j()} ${y + h / 2 + j()} L ${x + j()} ${y + rr + j()} Q ${x + j()} ${y + j()} ${x + rr + j()} ${y + j()}`;
};
const h1 = (i: number) => { const x = Math.sin(i * 91.7 + 13.3) * 43758.5453; return x - Math.floor(x); };

/** Doodle: thick round-cap lime marker strokes of the page layout (screen coords), boiling every 5f. */
const Doodle: React.FC<{ boil: number; bands: Band[] }> = ({ boil, bands }) => {
  const sd = boil * 977;
  const st = { fill: 'none' as const, stroke: LIME, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, strokeWidth: 12, opacity: 0.9 };
  return (
    <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
      {bands.map((b, i) => {
        const x = PX + b.x * S, y = b.y * S, w = b.w * S, h = b.h * S;
        if (w < 120) return <path key={i} d={wob(x + w / 2, y + 10, x + w / 2, y + h - 10, sd + i * 7, 6)} {...st} />;
        return <g key={i}><path d={blob(x, y, w, h, sd + i * 13, 7, Math.min(60, h / 2.5))} {...st} />{h > 120 ? <path d={wob(x + 40, y + h * 0.4, x + w * (0.35 + 0.3 * h1(i)), y + h * 0.4, sd + i * 5 + 2, 5)} {...st} strokeWidth={10} /> : null}</g>;
      })}
    </svg>
  );
};

const Cover: React.FC<{ b: Band; dev: number; i: number; slide: number }> = ({ b, dev, i, slide }) => {
  const f = useCurrentFrame();
  if (dev >= 1) return null;
  const lines = Math.max(1, Math.min(5, Math.floor((b.h - 14) / 24)));
  const sh = ((f * 9 + i * 120) % (b.w + 260)) - 130;
  return (
    <div style={{ position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h, borderRadius: b.r ?? 14, overflow: 'hidden', background: '#0d1118', opacity: b.wipe ? 1 : 1 - dev, clipPath: b.wipe ? `inset(0 0 0 ${dev * 100}%)` : undefined }}>
      <div style={{ position: 'absolute', inset: 0, transform: `translateY(${slide}px)` }}>
      {b.w < 120 ? [0, 1, 2, 3, 4, 5, 6, 7].map((k) => <div key={k} style={{ position: 'absolute', left: 14, top: 14 + k * 62, width: 40, height: 40, borderRadius: 10, background: '#1b222d' }} />) : (
        <>
          {b.h > 70 && <div style={{ position: 'absolute', left: 14, top: 14, width: 44, height: 44, borderRadius: 10, background: '#1b222d' }} />}
          {Array.from({ length: lines }).map((_, k) => (
            <div key={k} style={{ position: 'absolute', left: b.h > 70 ? 70 : 14, top: 16 + k * 24, height: 12, borderRadius: 6, background: k === 0 ? '#222a37' : '#171d27', width: `${Math.max(20, 38 + h1(i * 9 + k) * 46)}%` }} />
          ))}
        </>
      )}
      </div>
      <div style={{ position: 'absolute', top: 0, bottom: 0, left: sh, width: 130, background: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.06), rgba(255,255,255,0))' }} />
    </div>
  );
};

export const SkeletonReveal: React.FC<{ i: number; cfg: SkelCfg }> = ({ i, cfg }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { file, bands, focus, z1, doodle } = cfg;
  const gap = cfg.gap ?? 9;
  const SWAP = doodle ? 24 : 0;
  const zs = doodle ? 44 : 8, ze = doodle ? 112 : 88;
  const t0 = doodle ? 58 : 12;
  const zoom = interpolate(f, [zs, ze], [1, z1], { ...CL, easing: Easing.inOut(Easing.cubic) });
  const win = doodle ? spring({ frame: f - SWAP, fps, config: { damping: 16, stiffness: 160, mass: 0.7 } }) : interpolate(f, [0, 8], [0, 1], CL);
  const dOut = interpolate(f, [SWAP, SWAP + 8], [0, 1], { ...CL, easing: Easing.in(Easing.cubic) });
  const dev = (k: number) => { const s = t0 + k * gap + (bands[k].late ?? 0); return interpolate(f, [s, s + 12], [0, 1], { ...CL, easing: Easing.out(Easing.quad) }); };
  const slide = (k: number) => doodle ? interpolate(f, [SWAP + 10 + k * 6, SWAP + 32 + k * 6], [520, 0], { ...CL, easing: Easing.out(Easing.cubic) }) : 0;
  const o = { x: PX + S * focus[0], y: S * focus[1] };
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {f >= SWAP && (
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${zoom})`, transformOrigin: `${o.x}px ${o.y}px` }}>
          <div style={{ position: 'absolute', inset: 0, opacity: Math.min(1, win * 2), transform: `scale(${interpolate(win, [0, 1], [1.08, 1])})` }}>
            <PageBox>
              <GuideImg studio={STUDIO_ID} file={file} style={{ position: 'absolute', left: 0, top: 0 }} />
              {(cfg.patches ?? []).map((p, k) => <Patch key={k} {...p} />)}
              {bands.map((b, k) => <Cover key={k} b={b} dev={dev(k)} i={k} slide={slide(k)} />)}
            </PageBox>
          </div>
        </div>
      )}
      {doodle && f < SWAP + 9 && (
        <AbsoluteFill style={{ background: BG, opacity: 1 - dOut, transform: `scale(${1 - dOut * 0.14})` }}>
          <Doodle boil={Math.floor(f / 5)} bands={bands} />
        </AbsoluteFill>
      )}
      <Pill i={i} from={doodle ? 34 : 4} vis={1 - clamp01((zoom - 1) * 5)} />
    </AbsoluteFill>
  );
};

// ---- per-chapter configs (page css coords = displayed px * 0.72) ----
const SIDE: Band = { x: 0, y: 55, w: 67, h: 845, r: 0 };
export const CFG_OVERVIEW: SkelCfg = { file: FILES[0], doodle: true, focus: [720, 250], z1: 1.18, bands: [SIDE, { x: 108, y: 96, w: 1292, h: 201, r: 28 }, { x: 117, y: 306, w: 1275, h: 292, r: 12 }, { x: 108, y: 638, w: 1292, h: 262, r: 28 }] };
export const CFG_PROMPT: SkelCfg = { file: FILES[1], focus: [720, 560], z1: 1.2, gap: 10, bands: [SIDE, { x: 117, y: 103, w: 1275, h: 289, r: 12 }, { x: 141, y: 502, w: 183, h: 45, r: 12 }, { x: 141, y: 567, w: 1226, h: 97, r: 26 }, { x: 141, y: 742, w: 1226, h: 158, r: 18 }, { x: 135, y: 462, w: 1237, h: 32, r: 12 }] };
export const CFG_VOICE: SkelCfg = { file: FILES[3], focus: [720, 520], z1: 1.22, gap: 8, bands: [{ x: 108, y: 740, w: 1292, h: 160, r: 28 }, { x: 141, y: 182, w: 1226, h: 97, r: 26 }, { x: 141, y: 352, w: 1226, h: 80, r: 18 }, { x: 141, y: 515, w: 1226, h: 220, r: 16 }, SIDE] };
export const CFG_WAVE: SkelCfg = { file: FILES[6], focus: [740, 450], z1: 1.16, gap: 10, bands: [SIDE, { x: 108, y: 150, w: 1292, h: 160, r: 24 }, { x: 108, y: 360, w: 1292, h: 242, r: 24 }, { x: 125, y: 376, w: 1257, h: 92, r: 14, wipe: true }, { x: 108, y: 616, w: 1292, h: 220, r: 24 }, { x: 108, y: 840, w: 1292, h: 60, r: 12 }] };
export const CFG_HISTORY: SkelCfg = { file: FILES[7], focus: [700, 600], z1: 1.2, gap: 8, bands: [SIDE, { x: 108, y: 55, w: 1292, h: 300, r: 24 }, { x: 108, y: 451, w: 202, h: 111, r: 8 }, { x: 326, y: 451, w: 202, h: 111, r: 8 }, { x: 544, y: 451, w: 202, h: 111, r: 8 }, { x: 762, y: 451, w: 202, h: 111, r: 8, late: 7 }, { x: 178, y: 620, w: 452, h: 280, r: 14 }] };
