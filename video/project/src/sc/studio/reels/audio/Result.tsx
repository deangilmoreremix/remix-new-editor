import React from 'react';
import { AbsoluteFill, Easing, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ResultClip } from '../../StudioFilm';
import { BG, CL, LIME, ScreenCrop } from './common';

// chip-lift-to-user-pill (variant: 4x3 wall of real screenshot tiles instead of chips; the pill grows into the result clip).
// Demo kept (t = f/150 timeline, shifted +8f): hard 3-step invert 0.04->0.085 (steps 0 / .5 / 1, NO easing), others fade by Manhattan distance
// d0 = 0.10 + dist*0.022, each 0.075, opacity 1->0 + scale 1->0.9; left-edge anchored growth g = seg(.26,.44,outCubic); label typed on g
// (0.18 + i*0.062 each 0.05, rise 2->0); dot on g .85->1 outBack; 1px-style connector .47->.57 outQuad (here 3px lime), badge .56->.63 scale .8->1.
const T = 150, SH = 8;
const COLS = 4, ROWS = 3, TW = 300, TH = 170, GX = 24, GY = 22;
const GL = (1920 - (COLS * TW + (COLS - 1) * GX)) / 2 - 150, GT = (1080 - (ROWS * TH + (ROWS - 1) * GY)) / 2;
const TARGET = { c: 1, r: 1 };
type Tile = { file: string; x: number; y: number };
const TILES: Tile[] = [
  { file: 'waveform-player-and-audio-editor', x: 125, y: 480 }, { file: 'duration', x: 130, y: 490 }, { file: 'style-music', x: 130, y: 150 }, { file: 'overview', x: 108, y: 96 },
  { file: 'history-and-job-recovery', x: 108, y: 451 }, { file: 'waveform-player-and-audio-editor', x: 125, y: 376 }, { file: 'style-music', x: 130, y: 600 }, { file: 'voice-and-speed-speech', x: 130, y: 470 },
  { file: 'prompt', x: 130, y: 440 }, { file: 'audio-upload-and-drag-and-drop', x: 130, y: 430 }, { file: 'history-and-job-recovery', x: 108, y: 250 }, { file: 'overview', x: 0, y: 55 },
];
const seg = (t: number, a: number, b: number, e: (x: number) => number = (x) => x) => e(Math.min(1, Math.max(0, (t - a) / (b - a))));
const oc = Easing.out(Easing.cubic);
const LABEL = 'Result';

export const ResultChip: React.FC<{ a: string; b: string }> = ({ a, b }) => {
  const f = useCurrentFrame();
  const t = Math.max(0, f - SH) / T;
  const inv = seg(t, 0.04, 0.085);
  const step = inv < 0.34 ? 0 : inv < 0.67 ? 0.5 : 1;
  const g = seg(t, 0.26, 0.44, oc);
  const PW0 = TW, PW1 = 860, PH1 = 484;
  const tx = GL + TARGET.c * (TW + GX), ty = GT + TARGET.r * (TH + GY);
  const pw = PW0 + (PW1 - PW0) * g;
  const ph = TH + (PH1 - TH) * g;
  const pty = ty - (PH1 - TH) * g * 0.5;
  const line = seg(t, 0.47, 0.57, Easing.out(Easing.quad));
  const badge = seg(t, 0.56, 0.63, oc);
  const dot = seg(g, 0.85, 1, Easing.out(Easing.back(2)));
  const BD = 230, LINE = 100;
  const bx = tx + PW1 + LINE;
  const clipOn = g > 0.02;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {TILES.map((tl, k) => {
        const c = k % COLS, r = Math.floor(k / COLS);
        if (c === TARGET.c && r === TARGET.r) return null;
        const dist = Math.abs(c - TARGET.c) + Math.abs(r - TARGET.r);
        const p = seg(t, 0.1 + dist * 0.022, 0.1 + dist * 0.022 + 0.075, Easing.out(Easing.quad));
        if (p >= 1) return null;
        return (
          <div key={k} style={{ position: 'absolute', left: GL + c * (TW + GX), top: GT + r * (TH + GY), width: TW, height: TH, opacity: 1 - p, transform: `scale(${1 - 0.1 * p})`, borderRadius: 16, overflow: 'hidden', boxShadow: `0 0 0 2px ${LIME}55` }}>
            <ScreenCrop file={tl.file} x={tl.x} y={tl.y} w={TW} h={TH} scale={1} left={0} top={0} />
          </div>
        );
      })}
      {/* target tile: 3-step hard invert, then grows left-anchored into the result pill */}
      <div style={{ position: 'absolute', left: tx, top: pty, width: pw, height: ph, borderRadius: 16 + 14 * g, overflow: 'hidden', boxShadow: `0 0 0 3px ${LIME}, 0 0 ${24 + 20 * g}px ${LIME}66`, background: '#0b0e14' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, opacity: 1 - g }}>
          <ScreenCrop file={TILES[5].file} x={TILES[5].x} y={TILES[5].y} w={TW} h={TH} scale={1} left={0} top={0} />
        </div>
        {clipOn && <Sequence from={Math.round(SH + 0.3 * T)} layout="none"><div style={{ position: 'absolute', inset: 0, opacity: g }}><ResultClip name={a} style={{ width: pw, height: ph }} /></div></Sequence>}
        <div style={{ position: 'absolute', inset: 0, background: LIME, opacity: step * (1 - Math.min(1, g * 4)) }} />
      </div>
      {/* typed label + dot */}
      <div style={{ position: 'absolute', left: tx + 24, top: pty + 22, display: 'flex', fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff', textShadow: '0 2px 12px rgba(0,0,0,0.8)', background: 'rgba(5,7,11,0.7)', borderRadius: 999, padding: g > 0.18 ? '8px 22px' : 0, opacity: g > 0.18 ? 1 : 0 }}>
        {LABEL.split('').map((ch, i) => { const q = seg(g, 0.18 + i * 0.062, 0.18 + i * 0.062 + 0.05); return <span key={i} style={{ opacity: q, transform: `translateY(${(1 - q) * 2}px)` }}>{ch}</span>; })}
      </div>
      <div style={{ position: 'absolute', left: tx + pw - 40, top: pty + 24, width: 18, height: 18, borderRadius: 9, background: LIME, boxShadow: `0 0 14px ${LIME}`, transform: `scale(${dot})`, opacity: dot > 0 ? 1 : 0 }} />
      {/* connector + badge */}
      <div style={{ position: 'absolute', left: tx + PW1, top: GT + (3 * TH + 2 * GY) / 2 - 1.5, width: LINE * line, height: 3, background: LIME }} />
      <div style={{ position: 'absolute', left: bx, top: GT + (3 * TH + 2 * GY) / 2 - BD / 2, width: BD, height: BD, borderRadius: '50%', overflow: 'hidden', transform: `scale(${0.8 + 0.2 * badge})`, opacity: badge, boxShadow: `0 0 0 3px ${LIME}, 0 0 30px ${LIME}55` }}>
        {badge > 0 && <Sequence from={Math.round(SH + 0.56 * T)} layout="none"><ResultClip name={b} style={{ width: BD, height: BD }} /></Sequence>}
      </div>
    </AbsoluteFill>
  );
};
export const resultSfx = () => [{ at: SH + 6, src: 'click-camera', vol: 0.5 }, { at: SH + 40, src: 'swoosh-quick', vol: 0.25 }, { at: SH + 140, src: 'sparkle-touch', vol: 0.3 }];
