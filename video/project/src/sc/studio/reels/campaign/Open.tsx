// word-relay-filmstrip (opening) ported from demos/typography/word-relay-filmstrip/WordRelayFilmstrip.tsx.
// Kept (all tuned): cards 940x530 at x=106, gap 105 (STEP 635), top of the centre card y=275 (centre y=540), the left column is STILL except for one
// ease-in-out cubic scroll of exactly one card per switch (16 f), SWITCHES 14/62/108, word relay: old word greys over 14 f and fades out in the first 8 f of the switch,
// new word fades in from switch+7 to +16 (no overlap, no ghost), the word block's vertical centre = centre of the current card (y=540), alternating light/dark cards.
// Changed: grey placeholder cards -> real crops of the studio screenshots (the light/dark alternation is a white mat around every second crop, because the app is dark),
// Didot serif on cream -> Inter 900 on #05070b (constant line = studio name, relay line = the step labels, lime -> grey), shot stretched to 10 beats (final hold only).
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, R4, STEPS, clamp, stepLabel } from './common';
import { studioById } from '../../data';

const CARD_W = 940, CARD_H = 530, GAP = 105, STEP = CARD_H + GAP;
const SWITCHES = [14, 62, 108], SW_DUR = 16;
const NAME = studioById('campaign').name;
const WORDS = [stepLabel(1), stepLabel(2), stepLabel(3)];
// card 0 is the lead-in (finished campaign); card i+1 matches word i
const CARDS: { file: string; r: R4 }[] = [
  { file: 'view-campaign', r: [376, 86, 1176, 537] },
  { file: 'overview', r: [340, 110, 1140, 561] },
  { file: 'campaign-goal', r: [340, 110, 1140, 561] },
  { file: 'platform-chips', r: [340, 440, 1140, 891] },
  { file: 'generate-concepts', r: [340, 60, 1140, 511] },
  { file: 'select-a-concept', r: [340, 400, 1140, 851] },
];
const smooth = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number[], b: number[], m: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * m)).join(',')})`;

export const Open: React.FC = () => {
  const frame = useCurrentFrame();
  let stepF = 0;
  SWITCHES.forEach((s) => {
    const p = interpolate(frame, [s, s + SW_DUR], [0, 1], clamp);
    stepF += p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  });
  const scroll = stepF * STEP;
  const total = CARDS.length * STEP;
  const cards: React.ReactNode[] = [];
  for (let rep = -1; rep < 2; rep++) {
    CARDS.forEach((c, i) => {
      const y = 275 + i * STEP + rep * total - scroll;
      if (y > 1200 || y < -CARD_H - 120) return;
      const light = i % 2 === 1;
      const mat = light ? 16 : 0;
      cards.push(
        <div key={`${rep}-${i}`} style={{ position: 'absolute', top: y, left: 106, width: CARD_W, height: CARD_H, borderRadius: 12, overflow: 'hidden', background: light ? '#f4f5f7' : '#0a0c10', boxShadow: '0 12px 40px rgba(0,0,0,0.5)', border: light ? 'none' : '1px solid rgba(217,255,0,0.25)' }}>
          <div style={{ position: 'absolute', left: mat, top: mat }}>
            <Crop file={c.file} r={c.r} k={(CARD_W - mat * 2) / (c.r[2] - c.r[0])} radius={light ? 6 : 0} />
          </div>
        </div>,
      );
    });
  }
  const wordStyle: React.CSSProperties = { fontFamily: BRAND.font, fontWeight: 900, fontSize: 72, lineHeight: '86px', textAlign: 'right', whiteSpace: 'nowrap', letterSpacing: -1 };
  const wordNodes = WORDS.map((w, i) => {
    const sIn = SWITCHES[i];
    const sOut = i + 1 < SWITCHES.length ? SWITCHES[i + 1] : null;
    const pInEff = i === 0 ? interpolate(frame, [sIn, sIn + 12], [0, 1], clamp) : interpolate(frame, [sIn + 7, sIn + SW_DUR], [0, 1], clamp);
    if (pInEff <= 0) return null;
    const grey = sOut ? interpolate(frame, [sOut - 14, sOut - 2], [0, 1], clamp) : 0;
    const pOut = sOut ? interpolate(frame, [sOut, sOut + 8], [1, 0], clamp) : 1;
    const op = smooth(pInEff) * smooth(pOut);
    if (op <= 0) return null;
    return <div key={w} style={{ ...wordStyle, position: 'absolute', right: 0, top: 0, color: mix([217, 255, 0], [112, 118, 128], smooth(grey)), opacity: op }}>{w}</div>;
  });
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0 }}>{cards}</div>
      {/* block = 86 + 86 px, centre y = 540 = centre of the current card */}
      <div style={{ position: 'absolute', right: 120, top: 540 - 86 }}>
        <div style={{ ...wordStyle, color: '#fff' }}>{NAME}</div>
        <div style={{ position: 'relative', height: 86 }}>{wordNodes}</div>
      </div>
      <AbsoluteFill style={{ background: '#000', opacity: interpolate(frame, [0, 6], [1, 0], clamp), pointerEvents: 'none' }} />
    </AbsoluteFill>
  );
};
void STEPS;
