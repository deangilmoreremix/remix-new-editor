// PROCESS (steps 3 and 6): ai-stream-response (interaction), REUSED in a different variant than the lipsync reel.
// Kept (tuned, from demos/interaction/ai-stream-response/StreamResponse.tsx): panel in 0-16, summary wipe 18-30, first evidence row cue 42 (>= 12 f after the summary), cues 42+[0,11,21,30,38,45,51,56][i],
// each row 12 f with y 18 px -> 0, blur 6 px -> 0, bezier(.2,.75,.25,1); status icon 3 f later (pending ring -> running -> done check, 8 f); completion pulse border .25 -> .55 -> .25 over 10 f starting 6 f after the last icon
// (panel level only, no per-row glint); then dead still >= 15 f; camera 1.04 -> 1.0.
// Changed vs the lipsync port (frontal glass panel, bands rising from below): this variant is the card's "dark-field oblique" mood variant: the panel is tilted rotateY -18 -> -14 / rotateX 3 (perspective 1600) on a
// blurred, dimmed copy of the app, bands arrive from the RIGHT-DOWN side along the tilt (x 40 px + y 18 px), the status icons sit on the left rail, the summary is the first real band of the highlighted
// section and the rows are the true bands of the same screenshot at their own slots (7 rows -> demo's 8-row cue table minus the last). Camera is still 1.04 -> 1.0 (readability first).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BASE, LIME, Crop, Shot, Pill, cl } from './common';

const ease = Easing.bezier(0.2, 0.75, 0.25, 1);
const X0 = 362, W = 784;
const CUE = [0, 11, 21, 30, 38, 45, 51, 56];

const StatusIcon: React.FC<{ p: number }> = ({ p }) => {
  const ringO = interpolate(p, [0, 0.45, 0.75], [0.36, 1, 0], cl);
  const checkO = interpolate(p, [0.62, 1], [0, 1], cl);
  const checkS = interpolate(p, [0.62, 1], [0.72, 1], { ...cl, easing: ease });
  return (
    <div style={{ position: 'relative', width: 44, height: 44 }}>
      <div style={{ position: 'absolute', inset: 4, borderRadius: 99, border: '3px solid rgba(183,190,199,.6)', borderTopColor: LIME, opacity: ringO, transform: `rotate(${p * 100}deg)` }} />
      <div style={{ position: 'absolute', inset: 2, borderRadius: 99, background: LIME, opacity: checkO, transform: `scale(${checkS})`, display: 'grid', placeItems: 'center', boxShadow: `0 0 22px ${LIME}44` }}>
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none"><path d="M3.4 8.3 6.6 11l6-6" stroke="#15200d" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>
    </div>
  );
};

export const Stream: React.FC<{ n: number; file: string; sc: number; summary: [number, number]; rows: [number, number][] }> = ({ n, file, sc, summary, rows }) => {
  const f = useCurrentFrame();
  const Y0 = summary[0], Y1 = rows[rows.length - 1][1];
  const panelIn = interpolate(f, [0, 16], [0, 1], { ...cl, easing: ease });
  const sum = interpolate(f, [18, 30], [0, 1], { ...cl, easing: ease });
  const cam = interpolate(f, [0, 100], [1.04, 1], { ...cl, easing: ease });
  const rotY = interpolate(f, [0, 100], [-18, -14], { ...cl, easing: ease });
  const cues = rows.map((_, i) => 42 + CUE[i]);
  const lastIcon = cues[cues.length - 1] + 11;
  const pulse = interpolate(f, [lastIcon + 6, lastIcon + 11, lastIcon + 16], [0.25, 0.55, 0.25], cl);
  const PW = W * sc, PH = (Y1 - Y0) * sc, PAD = 34;
  return (
    <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
      <AbsoluteFill style={{ filter: 'blur(10px) brightness(.28) saturate(.8)', transform: 'scale(1.1)' }}><Shot file={file} k={1.35} style={{ position: 'absolute', left: -240, top: -90 }} /></AbsoluteFill>
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 46%, rgba(5,7,11,.1) 10%, rgba(3,4,6,.9) 90%)' }} />
      <AbsoluteFill style={{ perspective: 1600, perspectiveOrigin: '50% 50%' }}>
        <div style={{ position: 'absolute', left: 960 + 40, top: 566, width: PW, height: PH, transform: `translate(-50%, -50%) scale(${cam}) rotateX(3deg) rotateY(${rotY}deg)`, transformStyle: 'preserve-3d' }}>
          <div style={{ position: 'absolute', left: -PAD - 70, top: -PAD, width: PW + PAD * 2 + 70, height: PH + PAD * 2, borderRadius: 34, background: 'linear-gradient(145deg, #0d0d0e, #090909)', border: `1px solid ${LIME}${Math.round(pulse * 255).toString(16).padStart(2, '0')}`, boxShadow: `0 46px 100px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.06), 0 0 ${60 * (pulse - 0.25)}px ${LIME}66`, opacity: panelIn, transform: `translateY(${12 * (1 - panelIn)}px)` }} />
          <div style={{ position: 'absolute', left: 0, top: 0, opacity: sum, transform: `translateX(${14 * (1 - sum)}px)`, clipPath: `inset(0 ${100 * (1 - sum)}% 0 0)` }}>
            <Crop file={file} x={X0} y={summary[0]} w={W} h={summary[1] - summary[0]} k={sc} />
          </div>
          {rows.map(([y0, y1], r) => {
            const cue = cues[r];
            const body = interpolate(f, [cue, cue + 12], [0, 1], { ...cl, easing: ease });
            const status = interpolate(f, [cue + 3, cue + 11], [0, 1], { ...cl, easing: ease });
            return (
              <React.Fragment key={r}>
                <div style={{ position: 'absolute', left: 0, top: (y0 - Y0) * sc, opacity: body, transform: `translate(${40 * (1 - body)}px, ${18 * (1 - body)}px)`, filter: `blur(${6 * (1 - body)}px)` }}>
                  <Crop file={file} x={X0} y={y0} w={W} h={y1 - y0} k={sc} />
                </div>
                <div style={{ position: 'absolute', left: -78, top: ((y0 + y1) / 2 - Y0) * sc - 22, opacity: body }}><StatusIcon p={status} /></div>
              </React.Fragment>
            );
          })}
        </div>
      </AbsoluteFill>
      <Pill n={n} from={4} f={f} />
    </AbsoluteFill>
  );
};

export const S3 = { file: 'brand-details-fields', sc: 1.2, summary: [118, 196] as [number, number], rows: [[202, 272], [280, 352], [358, 470], [482, 592], [606, 676], [684, 754], [762, 842]] as [number, number][] };
export const S6 = { file: 'tone-of-voice-brand-personality-and-key-messages', sc: 1.6, summary: [268, 332] as [number, number], rows: [[333, 380], [381, 436], [437, 480], [484, 542], [543, 584], [588, 646], [647, 690]] as [number, number][] };
