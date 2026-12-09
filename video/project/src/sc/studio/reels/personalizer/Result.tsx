// spectrum-morph-ui (rhythm). Port of demos/rhythm/spectrum-morph-ui/SpectrumMorphUi.tsx. results is empty, so the shot shows the final step screenshot (Export html).
// Kept: 720x8 underline under the "Result" title, splits at SPLIT into 28 bottom-anchored bars (gap 0<->6 px, 20 px wide), 8 f split, 64 f dance (two bars),
// 12 f collapse back to the EXACT 8 px line (bars un-mounted, line re-mounted: pixel stillness), per-4f jitter, low-end-high envelope, then a true still >= 39 f.
// Changed: bar heights are the REAL spectrum (visualizeAudio on the film's BGM at this shot's global frame, as the card requires); split moved to f44 (beat 3) so
// the screenshot card lands first; underline is lime; the real screenshot crop sits right of the title.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { useAudioData, visualizeAudio } from '@remotion/media-utils';
import { BRAND, beatF, bgmStartFrame } from '../../../beat';
import { Cr, LIME, cl, neon, o3, type R } from './common';
import type { StudioSfx } from '../../StudioFilm';

const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };
const LINE_W = 720, LINE_H = 8, LINE_X = 110, LINE_BOTTOM = 700, N = 28, GAP = 6;
const SPLIT = 44, DANCE = 64, C0 = SPLIT + DANCE, C1 = C0 + 12, AMP = 92;
const CROP: R = [96, 750, 896, 1250];
export const resultSfx = (): StudioSfx[] => [{ at: 2, src: 'transition-soft', vol: 0.3 }, { at: SPLIT, src: 'sparkle-touch', vol: 0.3 }];

export const Result: React.FC<{ startBeat: number; file: string }> = ({ startBeat, file }) => {
  const f = useCurrentFrame();
  const audio = useAudioData(staticFile('audio/bgm.mp3'));
  const titleOp = interpolate(f, [0, 10], [0, 1], cl);
  const cardIn = interpolate(f, [4, 26], [0, 1], { ...cl, easing: o3 });
  const rampIn = interpolate(f, [SPLIT, SPLIT + 8], [0, 1], { easing: o3, ...cl });
  const rampOut = interpolate(f, [C0, C1], [1, 0], { easing: o3, ...cl });
  const amp = rampIn * rampOut;
  const gap = Math.min(interpolate(f, [SPLIT, SPLIT + 8], [0, GAP], { easing: o3, ...cl }), interpolate(f, [C0, C1], [GAP, 0], { easing: o3, ...cl }));
  const barW = (LINE_W - (N - 1) * gap) / N;
  const active = f >= SPLIT && f < C1;
  let mags: number[] = new Array(N).fill(0.3);
  if (audio && active) {
    const vis = visualizeAudio({ audioData: audio, frame: bgmStartFrame(0) + beatF(startBeat) + f, fps: 30, numberOfSamples: 128, optimizeFor: 'speed' });
    mags = Array.from({ length: N }, (_, i) => {
      const a = Math.floor(Math.pow(i / N, 1.5) * 60), b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / N, 1.5) * 60));
      let m = 0; for (let k = a; k < b; k++) m = Math.max(m, vis[k] ?? 0);
      const tilt = 5 + 34 * Math.pow(i / N, 1.1);
      return Math.min(1, Math.pow(m * tilt, 0.75) * (1.05 - 0.3 * (i / N)));
    });
  }
  const s = 960 / (CROP[2] - CROP[0]);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: LINE_X - 6, top: 470, opacity: titleOp, fontFamily: BRAND.font, fontWeight: 900, fontSize: 200, color: '#fff', letterSpacing: -4, lineHeight: 1 }}>Result</div>
      {!active && <div style={{ position: 'absolute', left: LINE_X, top: LINE_BOTTOM - LINE_H, width: LINE_W, height: LINE_H, background: LIME, borderRadius: 4, opacity: titleOp }} />}
      {active && Array.from({ length: N }).map((_, i) => {
        const jitter = 0.7 + 0.3 * h(i * 13 + Math.floor(f / 4));
        const bh = LINE_H + AMP * mags[i] * jitter * amp;
        return <div key={i} style={{ position: 'absolute', left: LINE_X + i * (barW + gap), top: LINE_BOTTOM - bh, width: barW + (gap < 1 ? 0.5 : 0), height: bh, background: LIME, borderRadius: 3 }} />;
      })}
      <div style={{ position: 'absolute', left: 900, top: 230, borderRadius: 26, overflow: 'hidden', boxShadow: neon(0.45, 44), opacity: cardIn, transform: `translateY(${(1 - cardIn) * 40}px)` }}>
        <Cr file={file} r={CROP} s={s} />
      </div>
    </AbsoluteFill>
  );
};
