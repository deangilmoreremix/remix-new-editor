// text-column-converge (open). Kept (tuned): left word + right word pinned at equal screen margins, hard-cut rotation with uneven holds (16/12/9/8/7/8f, machine rhythm),
// ZERO shrink during the rotation, exactly ONE merge after the last word settles (+10f), 36f inOut-cubic, end position computed from the monospace advance (0.6em + letterSpacing x chars)
// so the two halves meet at exactly one space, no stamp/second correction, italic small line 18f after the merge settles with a 4f hard fade, zero travel. Monospace font required.
// Changed: copy. Left "UPSCALE", right cycles the step labels, last word "SUITE" -> "UPSCALE SUITE" (studio name), small line "smartvid.app". Margins 540/1380 (equal, 1920-1380=540)
// instead of 618: the longest label (UPLOAD AND PEXELS, 17 chars) must not touch the left word. Font 48 (demo 42) for a 1080p reel. 6 rotation words (demo 8) to fit 12 beats; hold after the small line 43f.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { NAME } from './common';

const STEPS_W: { word: string; dur: number }[] = [
  { word: 'OPEN THE STUDIO', dur: 16 }, { word: 'UPLOAD AND PEXELS', dur: 12 }, { word: 'METHOD PICKER', dur: 9 },
  { word: 'SCALE FACTOR', dur: 8 }, { word: 'UPSCALE IMAGE', dur: 7 }, { word: 'RESULT', dur: 8 }, { word: 'SUITE', dur: 999 },
];
const START = 8, L_EDGE = 540, R_EDGE = 1380, FS = 48, LSP = 3, ADV = 0.6 * FS + LSP;
const LINE_W = 13 * ADV, M_LEFT = 960 - LINE_W / 2, M_RIGHT = 960 + LINE_W / 2;
const CV_DUR = 36, CV_DELAY = 10, SUB_DELAY = 18;
const [LEFT, ] = NAME.split(' ').map((s) => s.toUpperCase());

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const t = f - START;
  let acc = 0, idx = 0, st = 0;
  for (let i = 0; i < STEPS_W.length; i++) { if (t >= acc) { idx = i; st = acc; } acc += STEPS_W[i].dur; }
  const isLast = idx === STEPS_W.length - 1;
  const cvT = isLast ? t - st - CV_DELAY : -1;
  const cv = interpolate(cvT, [0, CV_DUR], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const newLeft = interpolate(cv, [0, 1], [L_EDGE, M_LEFT]);
  const wordRight = interpolate(cv, [0, 1], [R_EDGE, M_RIGHT]);
  const subT = cv >= 1 ? cvT - CV_DUR - SUB_DELAY : -1;
  const subOp = interpolate(subT, [0, 4], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const font: React.CSSProperties = { fontFamily: '"SF Mono", Menlo, "DejaVu Sans Mono", monospace', fontWeight: 500, fontSize: FS, letterSpacing: LSP, color: '#f2f2f4', whiteSpace: 'nowrap', lineHeight: 1 };
  if (t < 0) return <AbsoluteFill style={{ background: BRAND.bg }} />;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ ...font, position: 'absolute', left: newLeft, top: 516 }}>{LEFT}</div>
      <div style={{ ...font, position: 'absolute', right: 1920 - wordRight, top: 516 }}>{STEPS_W[idx].word}</div>
      <div style={{ ...font, fontStyle: 'italic', color: BRAND.lime, position: 'absolute', left: M_LEFT, top: 516 + FS + 16, opacity: subOp }}>smartvid.app</div>
    </AbsoluteFill>
  );
};
