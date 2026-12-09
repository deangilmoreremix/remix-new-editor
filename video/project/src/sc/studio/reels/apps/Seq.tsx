// Plain beat-cut crop sequence (no recipe effect): each beat-aligned segment is a different real crop with a slow layout-level push (k grows 5%),
// 8f cross-fade between segments.
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { beatF } from '../../../beat';
import { ChapterPill, CropPage, CropSpec } from './common';

export const Seq: React.FC<{ n: number; items: (CropSpec & { beats: number; cy?: number })[]; D: number }> = ({ n, items, D }) => {
  const f = useCurrentFrame();
  const total = items.reduce((a, i) => a + i.beats, 0);
  let b = 0;
  const bounds = items.map((it) => { const s = beatF(b) - beatF(0); b += it.beats; return { it, s: Math.round((s / beatF(total)) * D), e: Math.round((beatF(b) / beatF(total)) * D) }; });
  return (
    <AbsoluteFill style={{ background: '#05070b' }}>
      {bounds.map(({ it, s, e }, i) => {
        const fin = i === 0 ? 1 : interpolate(f, [s, s + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
        const fout = i === bounds.length - 1 ? 1 : interpolate(f, [e, e + 8], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
        if (f < s - 1 || f > e + 9) return null;
        const t = Math.min(1, Math.max(0, (f - s) / (e - s)));
        return <AbsoluteFill key={i} style={{ opacity: Math.min(fin, fout) }}><CropPage c={it} k1={Math.min(it.k * (1 + 0.05 * t), 1860 / it.w)} cy={it.cy} /></AbsoluteFill>;
      })}
      <ChapterPill n={n} at={4} />
    </AbsoluteFill>
  );
};
