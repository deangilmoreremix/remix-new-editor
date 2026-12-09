// typewriter-moves, form A (terminal-typewriter), opening on step 1.
// Kept (TerminalTypewriter demo): 2f/char frame-deterministic substring, square caret f%12<6, type -> 12f pause -> enter, whole scene Easing.in(cubic)
// 6f push 1 -> 3.2 with origin pinned on the command line, blur 10px over the last 2f, hard cut (terminal unmounts), next scene 1.06 -> 1 settle 4f,
// then a true still. Window 1100x620, title bar 52, pad 34 as in the demo.
// Changed: command = "Timeline Editor" (studio name), window skin (#0b0e13, lime neon outline, lime prompt), Inter 900; the scene it cuts to is the real
// overview screenshot placed on the standard stage. Timeline shifted: typing f10-40, enter f52, cut f58, settle f62 (demo 58/64/68, command 18 chars -> 15).
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ChapterPill, FILL, F, Grid, NAME, SX, SY, K, Shot } from './common';

const T = { typeStart: 10, enter: 52, pushEnd: 58, settleEnd: 62 };
const TW = 1100, TH = 620, TL = (1920 - TW) / 2, TT = (1080 - TH) / 2, TITLEBAR = 52, PAD = 34;
const FOCUS_X = 960, FOCUS_Y = 490;
const mono = 'Inter, system-ui, sans-serif';

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const chars = Math.min(NAME.length, Math.max(0, Math.floor((f - T.typeStart) / 2)));
  const cursorOn = f % 12 < 6;
  const push = interpolate(f, [T.enter, T.pushEnd], [1, 3.2], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) });
  const blur = interpolate(f, [T.pushEnd - 2, T.pushEnd], [0, 10], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const cut = f >= T.pushEnd;
  const settle = interpolate(f, [T.pushEnd, T.settleEnd], [1.06, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  return (
    <div style={FILL}>
      {!cut ? (
        <div style={{ width: 1920, height: 1080, transform: `scale(${push})`, transformOrigin: `${FOCUS_X}px ${FOCUS_Y}px`, ...(blur > 0 ? { filter: `blur(${blur}px)` } : {}) }}>
          <Grid />
          <div style={{ position: 'absolute', left: TL, top: TT, width: TW, height: TH, background: '#0b0e13', borderRadius: 22, border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 50px ${BRAND.lime}44, 0 24px 64px rgba(0,0,0,.5)`, overflow: 'hidden' }}>
            <div style={{ height: TITLEBAR, background: '#10141b', borderBottom: '1px solid #1d232d', display: 'flex', alignItems: 'center', gap: 12, padding: '0 22px', boxSizing: 'border-box' }}>
              {['#2a313d', '#2a313d', BRAND.lime].map((c, i) => <div key={i} style={{ width: 16, height: 16, borderRadius: 8, background: c }} />)}
            </div>
            <div style={{ padding: PAD, fontFamily: mono, fontWeight: 900, fontSize: 70, color: '#fff', lineHeight: 1.5, marginTop: 120 }}>
              <div style={{ display: 'flex', alignItems: 'center', whiteSpace: 'pre' }}>
                <span style={{ color: BRAND.lime }}>{'›  '}</span>
                <span>{NAME.substring(0, chars)}</span>
                <span style={{ display: 'inline-block', width: 30, height: 70, marginLeft: 6, background: BRAND.lime, opacity: cursorOn ? 1 : 0 }} />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ width: 1920, height: 1080, transform: `scale(${settle})`, transformOrigin: '960px 540px' }}>
          <Grid />
          <div style={{ position: 'absolute', left: SX, top: SY, borderRadius: 14, overflow: 'hidden', boxShadow: `0 0 0 2px ${BRAND.lime}88, 0 0 40px ${BRAND.lime}33` }}><Shot file={F(0)} k={K} /></div>
          <ChapterPill n={1} at={4} />
        </div>
      )}
    </div>
  );
};
