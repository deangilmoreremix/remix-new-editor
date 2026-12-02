import React from 'react';
import { AbsoluteFill, Easing, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { GuideImg, ResultClip } from '../../StudioFilm';
import { BG, CL, F, LIME, PX, STUDIO_ID } from './common';

// hashtag-to-pill-materialize (demo kept): type "#word" centred with a solid, never-blinking cursor (4-6f per char, seeded jitter) ->
// ONE-frame hard cut to a big borderless pill (3f 1.03 -> 1 settle only) -> hold ~18f -> a single bezier(0.5,0,0.25,1) shrink-and-move
// (~0.55x, 14f, position and scale on the same curve, transformOrigin 0 0 + translate first) -> ONE-frame hard cut that reveals the finished page.
// Two hard cuts framing one slide. Everything is shifted +7f so the reveal lands exactly on beat 6.
const TEXT = '#Result', WORD = 'Result';
const FS = 126;
const mulberry32 = (seed: number) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const TYPE_START = 12;
const TYPE_AT: number[] = (() => { const r = mulberry32(20260717); const at: number[] = []; let f = TYPE_START; for (let i = 0; i < TEXT.length; i++) { at.push(f); f += 4 + Math.floor(r() * 3); } return at; })();
export const R = { MORPH: 55, MOVE0: 73, MOVE1: 87, REVEAL: 90 };
const HERO = { x: 960, y: 540 };
const PILL_W = 820, PILL_H = 236, END_SCALE = 0.554;
const SLOT = { x: PX + 1.2 * 335, y: 640 }; // lands in the empty chat column of the result page, clear of logo and title
const FONT = BRAND.font;

const Icon: React.FC<{ size: number; color: string }> = ({ size, color }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block' }}>
    <circle cx="24" cy="24" r="20" fill="none" stroke={color} strokeWidth="4.5" />
    <polygon points="19,14.5 34.5,24 19,33.5" fill={color} />
  </svg>
);
const Pill: React.FC<{ bg: string; ic: string; tc: string }> = ({ bg, ic, tc }) => (
  <div style={{ width: PILL_W, height: PILL_H, borderRadius: PILL_H / 2, background: bg, display: 'flex', alignItems: 'center', paddingLeft: 96, boxSizing: 'border-box', gap: 62 }}>
    <Icon size={104} color={ic} />
    <span style={{ fontFamily: FONT, fontWeight: 900, fontSize: FS, color: tc, letterSpacing: 1 }}>{WORD}</span>
  </div>
);

const PREVIEW = { x: PX + 1.2 * 618, y: 1.2 * 368, w: 1.2 * 744, h: 1.2 * 419 }; // the page's own preview window (px measured on the guide frame)
// micro-tool clip: its generated dropdown lists model names; cover that block (near-black sampled from the clip's panel) in page-relative %.
const COVER: Record<string, { l: number; t: number; w: number; h: number }> = { 'micro-tool-app-motion': { l: 67, t: 28, w: 22, h: 21 } };
const ResultPage: React.FC<{ clip: string; clipFrom: number }> = ({ clip, clipFrom }) => (
  <>
    <GuideImg studio={STUDIO_ID} file={F.saved} style={{ position: 'absolute', left: PX, top: 0, width: 1728, height: 1080 }} />
    <Sequence from={clipFrom}>
      <div style={{ position: 'absolute', left: PREVIEW.x, top: PREVIEW.y, width: PREVIEW.w, height: PREVIEW.h, borderRadius: 6, overflow: 'hidden', boxShadow: `0 0 0 2px ${LIME}, 0 0 34px ${LIME}55` }}><ResultClip name={clip} style={{ width: '100%', height: '100%' }} />{COVER[clip] ? <div style={{ position: 'absolute', left: `${COVER[clip].l}%`, top: `${COVER[clip].t}%`, width: `${COVER[clip].w}%`, height: `${COVER[clip].h}%`, background: '#11131b', borderRadius: 4 }} /> : null}</div>
    </Sequence>
  </>
);

export const ResultA: React.FC<{ clip: string }> = ({ clip }) => {
  const f = useCurrentFrame();
  const typed = TEXT.slice(0, TYPE_AT.filter((t) => f >= t).length);
  const t = interpolate(f, [R.MOVE0, R.MOVE1], [0, 1], { ...CL, easing: Easing.bezier(0.5, 0, 0.25, 1) });
  const px = HERO.x + (SLOT.x - HERO.x) * t, py = HERO.y + (SLOT.y - HERO.y) * t, ps = 1 + (END_SCALE - 1) * t;
  const settle = interpolate(f, [R.MORPH, R.MORPH + 3], [1.03, 1], { ...CL, easing: Easing.out(Easing.quad) });
  const revealed = f >= R.REVEAL;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {revealed && <ResultPage clip={clip} clipFrom={R.REVEAL} />}
      {f < R.MORPH && (
        <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <span style={{ fontFamily: FONT, fontWeight: 900, fontSize: FS, color: '#fff', letterSpacing: 1, whiteSpace: 'pre' }}>{typed}</span>
            <span style={{ display: 'inline-block', width: 8, height: 146, background: LIME, marginLeft: 8, borderRadius: 2 }} />
          </div>
        </AbsoluteFill>
      )}
      {f >= R.MORPH && (
        <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${px}px, ${py}px) scale(${ps * settle})`, zIndex: 20 }}>
          <div style={{ transform: 'translate(-50%, -50%)' }}>
            {revealed ? <Pill bg={LIME} ic="#05070b" tc="#05070b" /> : <Pill bg="#232730" ic={LIME} tc="#ffffff" />}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
export const ResultB: React.FC<{ clip: string }> = ({ clip }) => (
  <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
    <ResultPage clip={clip} clipFrom={0} />
    <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${SLOT.x}px, ${SLOT.y}px) scale(${END_SCALE})`, zIndex: 20 }}>
      <div style={{ transform: 'translate(-50%, -50%)' }}><Pill bg={LIME} ic="#05070b" tc="#05070b" /></div>
    </div>
  </AbsoluteFill>
);
export const resultSfxA = () => [
  { at: TYPE_START, src: 'keyboard', vol: 0.28, dur: 34 },
  { at: R.MORPH, src: 'transition-snap', vol: 0.34 },
  { at: R.MOVE0, src: 'swoosh-quick', vol: 0.24 },
  { at: R.REVEAL, src: 'hit-weak', vol: 0.4 },
  { at: R.REVEAL, src: 'sparkle', vol: 0.25 },
];
