// scanline-annotate-focus ported from demos/effects/scanline-annotate-focus/ScanlineAnnotateFocus.tsx.
// Demo design grid is 480x270 shown x4; here the screenshot is drawn 1:1 (1440x900) so sizes are the demo values x4
// (arm 9 -> 36, border 1.5 -> 6, trail 40 -> 160 ...). Kept: linear scan t 0.06 -> 0.66 (no easing), trigger = scan line passing the
// bbox bottom edge (ft = 0.06 + ((y+h+pad)/travel)*0.60) with min gap 0.05, bracket scale 1.75 -> 1 with outBack over 0.13,
// focus flash fill 0.07, label 0.05 after the bracket (outCubic, translateY 4 -> 0), live counter, COMPLETE swap at 0.74-0.80.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { GuideImg } from '../../StudioFilm';
import { BG, ID, IMG_X, IMG_Y, LIME, MONO, Pill, stepLabel } from './common';

export type Target = { x: number; y: number; w: number; h: number; lx?: number; ly?: number };
const W = 1440, H = 900;
const TRAVEL = 1100, PAD = 100; // scan line runs y = -100 -> 1000 (demo: -30 -> 300 of 270)
const DEMO_D = 138;

const CORNERS = (b: string): React.CSSProperties[] => [
  { left: 0, top: 0, borderTop: b, borderLeft: b }, { right: 0, top: 0, borderTop: b, borderRight: b },
  { left: 0, bottom: 0, borderBottom: b, borderLeft: b }, { right: 0, bottom: 0, borderBottom: b, borderRight: b },
];

export const ScanAnnotate: React.FC<{ step: number; file: string; targets: Target[] }> = ({ step, file, targets }) => {
  const f = useCurrentFrame();
  const t = f / DEMO_D; // tuned 138f timeline; the shot is a little longer, the end state simply holds
  const tg = (() => {
    const ts = targets.map((x) => ({ ...x, ft: 0 }));
    let prev = -1;
    for (const x of [...ts].sort((a, b) => a.y + a.h - (b.y + b.h))) {
      x.ft = Math.max(0.06 + ((x.y + x.h + PAD) / TRAVEL) * 0.6, prev + 0.05);
      prev = x.ft;
    }
    return ts;
  })();
  const ly = lerp(seg(t, 0.06, 0.66), -PAD, H + PAD);
  const lineOpacity = seg(t, 0.04, 0.09) * (1 - seg(t, 0.66, 0.71));
  const fired = tg.reduce((a, x) => a + (seg(t, x.ft, x.ft + 0.11, E.outCubic) > 0 ? 1 : 0), 0);
  const done = seg(t, 0.74, 0.8);
  const imgIn = Math.min(1, f / 6);
  const B = '6px solid #f2f3f5';
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', left: IMG_X, top: IMG_Y, width: W, height: H }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 22, overflow: 'hidden', opacity: imgIn, boxShadow: '0 0 0 2px rgba(217,255,0,0.4)' }}>
          <GuideImg studio={ID} file={file} />
          {/* scan line: gradient trail + bright core, clipped to the screenshot */}
          <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: 160, background: 'linear-gradient(180deg,transparent,rgba(217,255,0,.07) 55%,rgba(217,255,0,.02) 96%,transparent)', transform: `translateY(${ly - 160}px)`, opacity: lineOpacity }}>
            <div style={{ position: 'absolute', bottom: 0, left: 0, width: '100%', height: 6, background: 'rgba(244,255,200,.92)', boxShadow: `0 0 28px ${LIME}, 0 0 72px rgba(217,255,0,.35)` }} />
          </div>
        </div>
        {tg.map((x, i) => {
          const a = seg(t, x.ft, x.ft + 0.11, E.outCubic);
          const s = lerp(E.outBack(seg(t, x.ft, x.ft + 0.13)), 1.75, 1);
          const fillO = 0.07 * seg(t, x.ft + 0.04, x.ft + 0.09) * (1 - seg(t, x.ft + 0.09, x.ft + 0.22));
          const la = seg(t, x.ft + 0.05, x.ft + 0.16, E.outCubic);
          const arm = Math.min(36, Math.min(x.w, x.h) / 3);
          const labelLeft = x.x + x.w + 70 < W;
          return (
            <React.Fragment key={i}>
              <div style={{ position: 'absolute', left: x.x, top: x.y, width: x.w, height: x.h, opacity: Math.min(1, a * 1.6), transform: `scale(${a > 0 ? s : 1.75})` }}>
                {CORNERS(B).map((c, k) => <div key={k} style={{ position: 'absolute', width: arm, height: arm, boxSizing: 'content-box', ...c }} />)}
                <div style={{ position: 'absolute', inset: 4, background: '#fff', opacity: fillO }} />
              </div>
              <div style={{ position: 'absolute', left: x.lx ?? (labelLeft ? x.x + x.w + 16 : x.x - 62), top: x.ly ?? x.y - 2, font: `700 26px ${MONO}`, letterSpacing: 6, color: LIME, textShadow: '0 0 12px rgba(0,0,0,.9)', opacity: la, transform: `translateY(${lerp(la, 4, 0)}px)` }}>
                {`0${i + 1}`}
              </div>
            </React.Fragment>
          );
        })}
        <div style={{ position: 'absolute', left: '50%', top: 22, transform: 'translateX(-50%)', font: `700 28px ${MONO}`, letterSpacing: 8, color: done >= 1 ? LIME : '#c9cdd6', opacity: seg(t, 0.03, 0.08), whiteSpace: 'nowrap', textShadow: '0 0 14px rgba(0,0,0,.9)' }}>
          {done >= 1 ? stepLabel(step) : `0${fired} / 0${targets.length}`}
        </div>
      </div>
      <Pill step={step} f={f} a={0} b={8} />
    </AbsoluteFill>
  );
};

// real bounding boxes, measured on the 2000x1250 preview of each 2880x1800 texture (x0.72 -> css px)
export const QUICK_TARGETS: Target[] = [
  { x: 98, y: 78, w: 118, h: 36 },    // Director title in the banner
  { x: 1130, y: 248, w: 300, h: 108 }, // QUICK ACTIONS header + first action (highlighted control)
  { x: 80, y: 292, w: 262, h: 108 },  // first agents row
  { x: 372, y: 256, w: 740, h: 414, lx: 392, ly: 276 }, // video canvas
  { x: 428, y: 700, w: 600, h: 82 },  // chat shortcut chips
  { x: 372, y: 833, w: 652, h: 54, lx: 380, ly: 790 },  // command bar
];
export const BROLL_TARGETS: Target[] = [
  { x: 1134, y: 258, w: 296, h: 64 }, // Detect Scenes
  { x: 1134, y: 328, w: 296, h: 64 }, // Add Subtitles
  { x: 1134, y: 398, w: 296, h: 64 }, // Dub Video
  { x: 1134, y: 468, w: 296, h: 64 }, // Add B-Roll
  { x: 1130, y: 536, w: 302, h: 72 }, // Browse B-Roll (highlighted)
  { x: 1134, y: 622, w: 296, h: 62 }, // Voiceover
];
