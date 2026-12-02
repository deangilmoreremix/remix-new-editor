// STEPS 4-5: ai-stream-response (interaction). The real screenshot is the response panel: the app banner lands first as the readable
// "summary", then the control rows (horizontal bands of the SAME screenshot, each at its true y slot) stream in from below one by one,
// each with a status icon that lags the row by 3f (pending ring -> done check); one panel-level lime pulse closes it, then it is dead still.
// Kept (StreamResponse.tsx): panelIn 0..16, summary reveal 18..30 (wipe + 10px rise), first row cue 42 (>= 12f after the summary), row cues
// 42 + [0,11,21,30] (gaps tighten 11 -> 9), each row 12f, y 18px -> 0, blur 6px -> 0, bezier(.2,.75,.25,1), icon progress cue+3 .. cue+11,
// ring opacity .36 -> 1 -> 0 + rotate, check scale .72 -> 1, completion pulse border .25 -> .55 -> .25 over 10f starting 6f after the last
// icon, camera 1.04 -> 1.0 over 100f, hold >= 15f. Panel border lime (demo's green), glass panel kept.
// Changed: backplate = blurred/dimmed real portraits (demo used a stock jpg); 4 rows instead of 7 because the panel only has 4 true bands;
// no "Analysis complete" footer text (copy rules); the toolbar band starts at x=276 so the model chip at its left end is never shown.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import type { StudioSfx } from '../../StudioFilm';
import { BASE, Crop, LIME, Pill, cl, stepOf } from './common';

const ease = Easing.bezier(0.2, 0.75, 0.25, 1);
const SC = 1.25, X0 = 90, W = 1330, OX = (1920 - W * SC) / 2, TOP0 = 215, Y0 = 80;
const ty = (y: number) => TOP0 + (y - Y0) * SC;
const CUES = [42, 53, 63, 72];
// bands of the input card in page coordinates: [y0, y1, x0]
const BANDS: [number, number, number][] = [[300, 366, X0], [366, 466, X0], [466, 512, X0], [512, 600, 276]];
const BANNER = [Y0, 290] as const;
export const streamSfx = (): StudioSfx[] => [
  { at: 18, src: 'transition-soft', vol: 0.3 }, { at: 42, src: 'swoosh-quick', vol: 0.2 }, { at: 63, src: 'swoosh-quick', vol: 0.16 },
  { at: 89, src: 'click-camera', vol: 0.3 },
];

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

export const StreamResponse: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const { file } = stepOf(i);
  const panelIn = interpolate(f, [0, 16], [0, 1], { ...cl, easing: ease });
  const summary = interpolate(f, [18, 30], [0, 1], { ...cl, easing: ease });
  const cam = interpolate(f, [0, 100], [1.04, 1], { ...cl, easing: ease });
  const pulse = interpolate(f, [89, 94, 99], [0.25, 0.55, 0.25], cl);
  const bannerH = (BANNER[1] - BANNER[0]) * SC;
  return (
    <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${cam})` }}>
        <div style={{ position: 'absolute', left: 0, top: 210, filter: 'brightness(.4) saturate(.75) blur(8px)', opacity: 0.8 }}>
          <Crop file="overview" x={780} y={70} w={640} h={220} scale={3} />
        </div>
        <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 46%, rgba(5,7,11,.15) 10%, rgba(3,4,6,.9) 90%)' }} />
        {/* glass panel */}
        <div style={{ position: 'absolute', left: OX - 96, top: ty(BANNER[0]) - 22, width: W * SC + 96 + 22, height: (600 - Y0) * SC + 44, borderRadius: 34, background: 'linear-gradient(145deg, rgba(25,29,32,.985), rgba(10,12,14,.99))', border: `1px solid ${LIME}${Math.round(pulse * 255).toString(16).padStart(2, '0')}`, boxShadow: `0 46px 100px rgba(0,0,0,.58), inset 0 1px 0 rgba(255,255,255,.06), 0 0 ${40 * (pulse - 0.25)}px ${LIME}66`, opacity: panelIn, transform: `translateY(${12 * (1 - panelIn)}px) scale(${0.985 + 0.015 * panelIn})` }} />
        {/* summary: the banner wipes in first */}
        <div style={{ position: 'absolute', left: OX, top: ty(BANNER[0]), opacity: summary, transform: `translateY(${10 * (1 - summary)}px)`, clipPath: `inset(0 ${100 * (1 - summary)}% 0 0)`, borderRadius: 20, overflow: 'hidden' }}>
          <Crop file={file} x={X0} y={BANNER[0]} w={W} h={BANNER[1] - BANNER[0]} scale={SC} />
        </div>
        {/* evidence rows: true slots, status icon lags 3f */}
        {BANDS.map(([y0, y1, x0], r) => {
          const cue = CUES[r];
          const body = interpolate(f, [cue, cue + 12], [0, 1], { ...cl, easing: ease });
          const status = interpolate(f, [cue + 3, cue + 11], [0, 1], { ...cl, easing: ease });
          return (
            <React.Fragment key={r}>
              <div style={{ position: 'absolute', left: OX + (x0 - X0) * SC, top: ty(y0), opacity: body, transform: `translateY(${18 * (1 - body)}px)`, filter: `blur(${6 * (1 - body)}px)` }}>
                <Crop file={file} x={x0} y={y0} w={X0 + W - x0} h={y1 - y0} scale={SC} />
              </div>
              <div style={{ position: 'absolute', left: OX - 70, top: ty((y0 + y1) / 2) - 22, opacity: body }}><StatusIcon p={status} /></div>
            </React.Fragment>
          );
        })}
      </AbsoluteFill>
      <Pill i={i} from={4} />
    </AbsoluteFill>
  );
};
