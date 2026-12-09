// spectrum-morph-ui (rhythm). Kept (SpectrumMorphUi.tsx): 28 bars, 720px line 8px high, bars grow UP from the line's bottom edge, gap 0<->6px, split 8f out-cubic, 64f of dancing (two bars),
// collapse 12f out-cubic back to a pixel-exact line (bars unmounted, plain line mounted), AMP 92, 4f "gear shift" jitter, +0.5px bar width when gap<1, title fade 0-10, >= 39f of stillness after collapse.
// Changed vs the first reels' version: the line is the underline of a centered "Result" title sitting at the BOTTOM of a full-bleed result clip (bars rise in front of the video); bar heights are
// a real FFT of the film's BGM (card: fake FFT must not ship) with the card's 4f jitter on top; split moved to f30 (beat 2). Result B shows the second clip in a framed player over the step-7 screenshot.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { useAudioData, visualizeAudio } from '@remotion/media-utils';
import { BRAND, beatF, bgmStartFrame } from '../../../beat';
import { ResultClip } from '../../StudioFilm';
import { BG, ChapterPill, LIME, RESULTS, STEPS, Shot, cl, neon } from './common';

const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };
const LINE_W = 720, LINE_H = 8, LINE_X = 600, LINE_BOTTOM = 972, N = 28, GAP = 6, SPLIT = 30, AMP = 92, C0 = SPLIT + 64, C1 = C0 + 12;

export const ResultSpectrum: React.FC<{ startBeat: number }> = ({ startBeat }) => {
  const f = useCurrentFrame();
  const audio = useAudioData(staticFile('audio/bgm.mp3'));
  const o3 = Easing.out(Easing.cubic);
  const titleOp = interpolate(f, [0, 10], [0, 1], cl);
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
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <ResultClip name={RESULTS[0]} style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, filter: 'brightness(0.78)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 560, background: 'linear-gradient(rgba(5,7,11,0), rgba(5,7,11,0.92))' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 690, textAlign: 'center', opacity: titleOp, fontFamily: BRAND.font, fontWeight: 900, fontSize: 130, color: '#fff', letterSpacing: -3, lineHeight: 1, textShadow: '0 6px 30px rgba(0,0,0,.6)' }}>Result</div>
      {!active && <div style={{ position: 'absolute', left: LINE_X, top: LINE_BOTTOM - LINE_H, width: LINE_W, height: LINE_H, background: LIME, borderRadius: 4, opacity: titleOp }} />}
      {active && Array.from({ length: N }).map((_, i) => {
        const jitter = 0.7 + 0.3 * h(i * 13 + Math.floor(f / 4));
        const bh = LINE_H + AMP * mags[i] * jitter * amp;
        return <div key={i} style={{ position: 'absolute', left: LINE_X + i * (barW + gap), top: LINE_BOTTOM - bh, width: barW + (gap < 1 ? 0.5 : 0), height: bh, background: LIME, borderRadius: 3 }} />;
      })}
    </AbsoluteFill>
  );
};

export const ResultPlayer: React.FC = () => {
  const f = useCurrentFrame();
  const file = STEPS[STEPS.length - 1].file;
  const o = interpolate(f, [0, 16], [0, 1], { ...cl, easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 96, top: 0, filter: 'brightness(0.3)' }}><Shot file={file} k={1.2} /></div>
      <div style={{ position: 'absolute', left: 960 - 560, top: 150 + (1 - o) * 60, width: 1120, height: 630, opacity: o, borderRadius: 20, overflow: 'hidden', boxShadow: neon(0.4) }}>
        <ResultClip name={RESULTS[1]} style={{ width: 1120, height: 630 }} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 850, textAlign: 'center', opacity: o, fontFamily: BRAND.font, fontWeight: 900, fontSize: 96, color: '#fff', letterSpacing: -2 }}>Result</div>
      <ChapterPill n={STEPS.length} at={4} />
    </AbsoluteFill>
  );
};
