// scanline-annotate-focus (effects) on a real screenshot. Form used here: the scan line travels LEFT -> RIGHT across the page
// (the other reels sweep top -> bottom) and the page is framed at css zoom 1.2.
// Kept from the demo: scan t 0.06 -> 0.66 with NO easing, line fade 0.04-0.09 / 0.66-0.71, trigger when the line passes the
// bbox far edge (ft = 0.06 + ((edge + pad)/travel) * 0.60), min gap 0.05 between brackets, 4 L corners scale 1.75 -> 1 with outBack
// over 0.13, opacity min(1, a*1.6), focus flash fill peak 0.07 (ft+0.04..+0.09 up, ..+0.22 down), tag ft+0.05..+0.16 outCubic
// with translateY 4 -> 0, live counter (counts fired brackets), end swap 0.74-0.80. Timeline is the tuned 138 f, the rest holds.
// Changed: demo labels are words; copy rule allows none, so each bracket gets its number 01..0N; lime on near-black.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../../../Motion';
import { LIME, MONO, PAGE_Z, Pill, Shot, Stage } from './common';

export type Target = { x: number; y: number; w: number; h: number };
const DEMO_D = 138, PAD = 100, TRAVEL = 1440 + 2 * PAD; // scan x runs -100 -> 1540 on the 1440 page

const ftOf = (targets: Target[]) => {
  const ts = targets.map((x) => ({ ...x, ft: 0 }));
  let prev = -1;
  for (const x of [...ts].sort((a, b) => a.x + a.w - (b.x + b.w))) {
    x.ft = Math.max(0.06 + ((x.x + x.w + PAD) / TRAVEL) * 0.6, prev + 0.05);
    prev = x.ft;
  }
  return ts;
};
/** shot-local frames at which each bracket fires (for sfx pins) */
export const scanFireFrames = (targets: Target[]) => ftOf(targets).map((x) => Math.round(x.ft * DEMO_D));

export const Scan: React.FC<{ step: number; file: string; targets: Target[]; continuing?: boolean }> = ({ step, file, targets, continuing }) => {
  const f = useCurrentFrame();
  const t = f / DEMO_D;
  const tg = ftOf(targets);
  const lx = lerp(seg(t, 0.06, 0.66), -PAD, 1440 + PAD);
  const lineOpacity = seg(t, 0.04, 0.09) * (1 - seg(t, 0.66, 0.71));
  const fired = tg.reduce((a, x) => a + (seg(t, x.ft, x.ft + 0.11, E.outCubic) > 0 ? 1 : 0), 0);
  const done = seg(t, 0.74, 0.8);
  const B = '5px solid #f2f3f5';
  const corners: React.CSSProperties[] = [
    { left: 0, top: 0, borderTop: B, borderLeft: B }, { right: 0, top: 0, borderTop: B, borderRight: B },
    { left: 0, bottom: 0, borderBottom: B, borderLeft: B }, { right: 0, bottom: 0, borderBottom: B, borderRight: B },
  ];
  return (
    <Stage>
      <AbsoluteFill>
        <div style={{ position: 'absolute', left: 96, top: 0, width: 1728, height: 1080, overflow: 'hidden', borderRadius: 31, boxShadow: '0 0 0 3.6px rgba(217,255,0,0.35), 0 0 144px rgba(217,255,0,0.12)' }}>
          <Shot file={file} style={{ zoom: PAGE_Z }}>
            {/* scan line: gradient trail to the left + bright core, clipped to the screenshot */}
            <div style={{ position: 'absolute', top: 0, left: 0, width: 160, height: '100%', background: 'linear-gradient(90deg,transparent,rgba(217,255,0,.07) 45%,rgba(217,255,0,.02) 96%,transparent)', transform: `translateX(${lx - 160}px) scaleX(-1)`, opacity: lineOpacity }}>
              <div style={{ position: 'absolute', left: 0, top: 0, height: '100%', width: 5, background: 'rgba(244,255,200,.92)', boxShadow: `0 0 24px ${LIME}, 0 0 60px rgba(217,255,0,.35)` }} />
            </div>
            {tg.map((x, i) => {
              const a = seg(t, x.ft, x.ft + 0.11, E.outCubic);
              const s = lerp(E.outBack(seg(t, x.ft, x.ft + 0.13)), 1.75, 1);
              const fillO = 0.07 * seg(t, x.ft + 0.04, x.ft + 0.09) * (1 - seg(t, x.ft + 0.09, x.ft + 0.22));
              const la = seg(t, x.ft + 0.05, x.ft + 0.16, E.outCubic);
              const arm = Math.min(30, Math.min(x.w, x.h) / 3);
              return (
                <React.Fragment key={i}>
                  <div style={{ position: 'absolute', left: x.x, top: x.y, width: x.w, height: x.h, opacity: Math.min(1, a * 1.6), transform: `scale(${a > 0 ? s : 1.75})` }}>
                    {corners.map((c, k) => <div key={k} style={{ position: 'absolute', width: arm, height: arm, boxSizing: 'content-box', ...c }} />)}
                    <div style={{ position: 'absolute', inset: 4, background: '#fff', opacity: fillO }} />
                  </div>
                  <div style={{ position: 'absolute', left: x.h >= 100 ? x.x + 14 : x.x, top: x.h >= 100 ? x.y + 12 : Math.max(4, x.y - 30), font: `700 22px ${MONO}`, letterSpacing: 5, color: LIME, textShadow: '0 0 10px #000, 0 0 3px #000', opacity: la, transform: `translateY(${lerp(la, 4, 0)}px)` }}>{`0${[...tg].sort((a, b) => a.ft - b.ft).indexOf(x) + 1}`}</div>
                </React.Fragment>
              );
            })}
          </Shot>
        </div>
        <div style={{ position: 'absolute', left: '50%', top: 30, transform: 'translateX(-50%)', font: `700 28px ${MONO}`, letterSpacing: 8, color: done >= 1 ? LIME : '#c9cdd6', opacity: seg(t, 0.03, 0.08), whiteSpace: 'nowrap', textShadow: '0 0 14px #000' }}>
          {`0${fired} / 0${targets.length}`}
        </div>
      </AbsoluteFill>
      <Pill i={step} from={continuing ? null : 4} />
    </Stage>
  );
};

// bounding boxes in css px of the 1440x900 screenshot (measured on the 2000x1250 preview, x0.72)
export const TG_OVERVIEW: Target[] = [
  { x: 120, y: 118, w: 372, h: 84 },   // "Library" title block in the banner
  { x: 934, y: 56, w: 476, h: 206 },   // banner art
  { x: 97, y: 273, w: 446, h: 38 },    // filter chips
  { x: 1058, y: 273, w: 352, h: 38 },  // sort + search
  { x: 570, y: 400, w: 366, h: 110 },  // empty state
];
export const TG_SEARCH: Target[] = [
  { x: 1058, y: 273, w: 122, h: 38 },  // sort select
  { x: 1182, y: 273, w: 230, h: 38 },  // search box
  { x: 99, y: 324, w: 211, h: 211 },   // first card
  { x: 978, y: 324, w: 211, h: 211 },  // fifth card (audio)
  { x: 1198, y: 324, w: 213, h: 211 }, // last card
];
export const TG_QUICK: Target[] = [
  { x: 101, y: 327, w: 140, h: 44 },   // action icons on the card
  { x: 476, y: 331, w: 48, h: 24 },    // video badge
  { x: 988, y: 418, w: 194, h: 64 },   // audio player
  { x: 97, y: 273, w: 446, h: 38 },    // filter chips
  { x: 8, y: 838, w: 60, h: 58 },      // library nav
];
