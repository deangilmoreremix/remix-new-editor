import React from 'react';
import { Img, staticFile } from 'remotion';
import layout from '../live-layout.json';
import { Rect } from './masks';

// Page textures in public/textures/live/<page>-full.png already have every claim string baked out
// (scripts/bake-masks.py; originals are <page>-raw.png and must never be used in a shot).
type Lay = Record<string, { pageH: number }>;
export const pageH = (page: string) => (layout as unknown as Lay)[page].pageH;

/** The whole captured page (1920 x pageH CSS px, 2x texture). */
export const PageTexture: React.FC<{ page: string; style?: React.CSSProperties }> = ({ page, style }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: pageH(page), background: '#05070b', ...style }}>
    <Img src={staticFile(`textures/live/${page}-full.png`)} style={{ position: 'absolute', width: 1920, height: pageH(page) }} />
  </div>
);

/** A rectangle cut from a captured page texture (page CSS px). */
export const Slice: React.FC<{ page: string; rect: Rect; radius?: number; style?: React.CSSProperties }> = ({ page, rect, radius = 0, style }) => (
  <div style={{ position: 'relative', width: rect.w, height: rect.h, overflow: 'hidden', borderRadius: radius, background: '#05070b', ...style }}>
    <Img src={staticFile(`textures/live/${page}-full.png`)} style={{ position: 'absolute', left: -rect.x, top: -rect.y, width: 1920, height: pageH(page), maxWidth: 'none' }} />
  </div>
);
