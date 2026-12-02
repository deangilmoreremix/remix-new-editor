// RESULT A: spectrum-morph-ui (rhythm). The title underline splits into 28 bars that dance on the REAL music (visualizeAudio on the film's
// bgm, bins mapped low -> high across the bars), then collapse back into the exact 8px line. Result clip 1 plays beside it the whole shot.
// RESULT B: the finished result in the app's own player: result screenshot full page with result clip 2 playing in the player slot.
// Kept (SpectrumMorphUi.tsx): 28 bars, 720px line 8px high, gap 0 <-> 6px, bars grow UP from the line's bottom edge, split at 25f over 8f out-cubic,
// two bars of dancing = 64f, collapse 12f out-cubic back to a pixel-exact line (bars unmounted, plain line mounted), AMP 92, jitter step every 4f,
// +0.5px bar width when gap < 1, title fade 0..10, >= 39f of true stillness after the collapse (shot is 148f, still from 101).
// Changed: skin (lime line + bars, white Inter 900 title "Result" 200px so its width matches the 720 line); bar heights come from a real FFT of
// the bgm (the card forbids fake FFT on a finished cut) with a 0.4..1 seed jitter kept only as the card's 4f "gear shift" on top of the real value;
// the clip frame sits to the right with a lime neon outline.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { useAudioData, visualizeAudio } from '@remotion/media-utils';
import { BRAND, bgmStartFrame, beatF } from '../../../beat';
import { ResultClip, type StudioSfx } from '../../StudioFilm';
import { BASE, GuideImgAt, LIME, ResultPill, cl, neon, outCubic } from './common';
import { studioById } from '../../data';

const R = studioById('lipsync').results;
const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };
const LINE_W = 720, LINE_H = 8, LINE_X = 110, LINE_BOTTOM = 668, N_BARS = 28, GAP_MAX = 6;
const SPLIT = 25, SPLIT_DUR = 8, DANCE = 64, COLLAPSE_START = SPLIT + DANCE, COLLAPSE_END = COLLAPSE_START + 12, AMP = 92;
export const resultASfx = (): StudioSfx[] => [{ at: 2, src: 'transition-soft', vol: 0.3 }];
export const resultBSfx = (): StudioSfx[] => [{ at: 6, src: 'sparkle', vol: 0.28, dur: 60 }];

export const ResultSpectrum: React.FC<{ startBeat: number }> = ({ startBeat }) => {
  const f = useCurrentFrame();
  const audio = useAudioData(staticFile('audio/bgm.mp3'));
  const titleOp = interpolate(f, [0, 10], [0, 1], cl);
  const clipIn = interpolate(f, [0, 14], [0, 1], { ...cl, easing: outCubic });
  const o3 = Easing.out(Easing.cubic);
  const rampIn = interpolate(f, [SPLIT, SPLIT + SPLIT_DUR], [0, 1], { easing: o3, ...cl });
  const rampOut = interpolate(f, [COLLAPSE_START, COLLAPSE_END], [1, 0], { easing: o3, ...cl });
  const amp = rampIn * rampOut;
  const gapIn = interpolate(f, [SPLIT, SPLIT + SPLIT_DUR], [0, GAP_MAX], { easing: o3, ...cl });
  const gapOut = interpolate(f, [COLLAPSE_START, COLLAPSE_END], [GAP_MAX, 0], { easing: o3, ...cl });
  const gap = Math.min(gapIn, gapOut);
  const barW = (LINE_W - (N_BARS - 1) * gap) / N_BARS;
  const barsActive = f >= SPLIT && f < COLLAPSE_END;
  let mags: number[] = new Array(N_BARS).fill(0.3);
  if (audio && barsActive) {
    const vis = visualizeAudio({ audioData: audio, frame: bgmStartFrame(0) + beatF(startBeat) + f, fps: 30, numberOfSamples: 128, optimizeFor: 'speed' });
    mags = Array.from({ length: N_BARS }, (_, i) => {
      const a = Math.floor(Math.pow(i / N_BARS, 1.5) * 60), b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / N_BARS, 1.5) * 60));
      let m = 0; for (let k = a; k < b; k++) m = Math.max(m, vis[k] ?? 0);
      const tilt = 5 + 34 * Math.pow(i / N_BARS, 1.1); // whiten the bass-heavy spectrum so all 28 bars move
      return Math.min(1, Math.pow(m * tilt, 0.75) * (1.05 - 0.3 * (i / N_BARS)));
    });
  }
  return (
    <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: LINE_X - 6, top: 360, opacity: titleOp, fontFamily: BRAND.font, fontWeight: 900, fontSize: 200, color: '#fff', letterSpacing: -4, lineHeight: 1 }}>Result</div>
      {!barsActive && <div style={{ position: 'absolute', left: LINE_X, top: LINE_BOTTOM - LINE_H, width: LINE_W, height: LINE_H, background: LIME, borderRadius: 4, opacity: titleOp }} />}
      {barsActive && Array.from({ length: N_BARS }).map((_, i) => {
        const jitter = 0.7 + 0.3 * h(i * 13 + Math.floor(f / 4));
        const barH = LINE_H + AMP * mags[i] * jitter * amp;
        return <div key={i} style={{ position: 'absolute', left: LINE_X + i * (barW + gap), top: LINE_BOTTOM - barH, width: barW + (gap < 1 ? 0.5 : 0), height: barH, background: LIME, borderRadius: 3 }} />;
      })}
      <div style={{ position: 'absolute', left: 900, top: 250, width: 960, height: 540, borderRadius: 26, overflow: 'hidden', boxShadow: neon(0.45, 44), opacity: clipIn, transform: `scale(${0.95 + 0.05 * clipIn})` }}>
        <ResultClip name={R[0]} style={{ width: 960, height: 540 }} />
      </div>
    </AbsoluteFill>
  );
};

export const ResultPlayer: React.FC = () => {
  const f = useCurrentFrame();
  const pageIn = interpolate(f, [0, 10], [0, 1], cl);
  const clipIn = interpolate(f, [6, 20], [0, 1], { ...cl, easing: outCubic });
  return (
    <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, opacity: pageIn }}><GuideImgAt file="result-actions" left={96} top={0} scale={1.2} /></div>
      {/* the player slot of the real screenshot (page x 275..1230, y 175..716 at scale 1.2, 96px left offset) */}
      <div style={{ position: 'absolute', left: 96 + 275 * 1.2 - 4, top: 175 * 1.2 - 4, width: 955 * 1.2 + 8, height: 541 * 1.2 + 8, borderRadius: 30, overflow: 'hidden', opacity: clipIn, transform: `scale(${0.96 + 0.04 * clipIn})`, boxShadow: `0 0 0 2px ${LIME}88, 0 0 40px ${LIME}44` }}>
        <ResultClip name={R[1]} style={{ width: 955 * 1.2 + 8, height: 541 * 1.2 + 8 }} />
      </div>
      <ResultPill from={2} />
    </AbsoluteFill>
  );
};
void Img;
