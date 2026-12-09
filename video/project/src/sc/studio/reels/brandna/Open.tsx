// OPEN (step 1 "Open the studio"): spotlight-hero-card (opening), ported from demos/opening/spotlight-hero-card/SpotlightHeroCard.tsx.
// Kept (all tuned): roving spotlight with stations (f4..28) then lock, pool radius 620 -> 420 -> 360 + 6% lock pulse, vignette .16 -> .34 -> .42;
// camera still full-page (0-32) then 16 f push-in (32 -> 48) to rotY 34 / rotX 8 / rotZ 2 with the focal point 30 px left of the card centre, locked until the end (no tail drift);
// card rise 48-58 bezier(.2,1.25,.3,1), hover 58-112 with sin bob (amp 4, period 40) at z 110, reseat 112-130 bezier(.4,0,.3,1.05), press .997 at 126-129;
// double shadow grows with lift; perimeter beam lap1 60-74 (stroke 5 + 2.5 core, dash .14) lap2 80-100 (3.5 + 1.75, opacity .62), faint ring 100-112; vacated slot patch with breathing outline, brighter at landing;
// the beam is given to the hero card only. Everything after f130 is dead still (the shot is stretched by holding the last frame).
// Changed: surface = the real Brand DNA overview screenshot (hero card = the brand image card), drawn at K 1.9 and scaled DOWN by the camera (stays sharp); zoom 0.78 -> 1.05 (full page at 1440 css px is
// 1512 px wide) and 2.6 -> 1.9 (texture limit); amber -> lime beam/outline, warm light pool -> cool white, patch colour = the frame's own near-black; the optional 3D serif annotation is dropped (copy rules).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { LIME, BASE, Crop, Shot, Pill, cl } from './common';

const K = 1.9;
const CARD = { x: 386, y: 241, w: 448, h: 245 };
const R = 40; // card radius in plane px (screenshot corner ~21 css)
const FILE = 'overview';
const PUSH = Easing.bezier(0.35, 0, 0.2, 1), POP = Easing.bezier(0.2, 1.25, 0.3, 1), RESEAT = Easing.bezier(0.4, 0, 0.3, 1.05);
const key = (f: number, a: [number, number][]) => {
  for (let i = 0; i < a.length - 1; i++) if (f <= a[i + 1][0]) return interpolate(f, [a[i][0], a[i + 1][0]], [a[i][1], a[i + 1][1]], { ...cl, easing: PUSH });
  return a[a.length - 1][1];
};

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const mcx = (CARD.x + CARD.w / 2) * K, mcy = (CARD.y + CARD.h / 2) * K;
  const zoom = key(f, [[0, 1.05], [32, 1.05], [48, 1.9], [138, 1.9]]);
  const rotX = key(f, [[0, 0], [32, 0], [48, 8], [138, 8]]);
  const rotY = key(f, [[0, 0], [32, 0], [48, 34], [138, 34]]);
  const rotZ = key(f, [[0, 0], [32, 0], [48, 2], [138, 2]]);
  const fx = key(f, [[0, 720 * K], [32, 720 * K], [48, mcx - 30], [138, mcx - 30]]);
  const fy = key(f, [[0, 450 * K], [32, 450 * K], [48, mcy], [138, mcy]]);
  const s = zoom / K;
  const macroIn = interpolate(f, [0, 8], [0, 1], { ...cl, easing: Easing.bezier(0.3, 0, 0.2, 1) });

  const se = Easing.bezier(0.4, 0, 0.3, 1);
  const st = [4, 8, 16, 22, 28, 48];
  const spotX = interpolate(f, st, [25, 25, 70, 42, 44, 50], { ...cl, easing: se });
  const spotY = interpolate(f, st, [30, 30, 45, 60, 42, 50], { ...cl, easing: se });
  const spotOn = interpolate(f, [2, 10], [0, 1], cl);
  const poolBase = interpolate(f, [22, 32, 48], [620, 420, 360], { ...cl, easing: se });
  const poolPulse = interpolate(f, [32, 36, 41], [0, 0.06, 0], cl);
  const poolRx = poolBase * (1 + poolPulse), poolRy = poolBase * 0.8 * (1 + poolPulse);
  const vignette = interpolate(f, [22, 32, 48], [0.16, 0.34, 0.42], cl);

  const rise = interpolate(f, [48, 58], [0, 1], { ...cl, easing: POP });
  const reseat = interpolate(f, [112, 130], [0, 1], { ...cl, easing: RESEAT });
  const lift = rise * (1 - reseat);
  const bob = Math.sin(((f - 58) / 40) * Math.PI * 2) * 4 * lift;
  const z = 110 * lift + bob;
  const landed = f >= 130;
  const press = interpolate(f, [126, 129, 130], [1, 0.997, 1], cl);
  const shadow = `0 ${8 * lift}px ${10 + 12 * lift}px rgba(0,0,0,${0.5 * lift}), 0 ${46 * lift}px ${90 * lift}px rgba(0,0,0,${0.6 * lift})`;
  const slotVis = Math.min(1, rise * 2) * (1 - reseat);
  const landPulse = interpolate(f, [126, 130, 134], [0, 1, 0], cl);
  const slotEdge = Math.min(1, 0.4 * (1 - reseat)) + landPulse * 0.6;

  const beam1 = interpolate(f, [60, 74], [0, 1], cl), beam1On = f >= 59 && f <= 75;
  const beam2 = interpolate(f, [80, 100], [0, 1], { ...cl, easing: Easing.bezier(0.4, 0, 0.4, 1) }), beam2On = f >= 79 && f <= 101;
  const trail = interpolate(f, [100, 112], [0.35, 0], cl);
  const cw = CARD.w * K, ch = CARD.h * K, bw = cw + 6, bh = ch + 6;

  return (
    <AbsoluteFill style={{ background: BASE, overflow: 'hidden' }}>
      <AbsoluteFill style={{ opacity: macroIn, perspective: 1200 }}>
        <div style={{ position: 'absolute', left: 960, top: 540, width: 0, height: 0, transformStyle: 'preserve-3d', transform: `scale(${s}) rotateX(${rotX}deg) rotateY(${rotY}deg) rotateZ(${rotZ}deg) translate(${-fx}px, ${-fy}px)`, transformOrigin: '0 0' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, transformStyle: 'preserve-3d' }}>
            <Shot file={FILE} k={K} />
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 8, background: 'rgba(255,255,255,.7)', filter: 'blur(6px)', opacity: 0.4 * Math.min(1, lift + Math.max(0, (f - 32) / 16)) }} />
            {slotVis > 0.02 ? (
              <div style={{ position: 'absolute', left: CARD.x * K - 3, top: CARD.y * K - 3, width: cw + 6, height: ch + 6, background: '#06080b', borderRadius: R, opacity: slotVis, boxShadow: `inset 0 0 26px ${LIME}${Math.round(30 * slotEdge).toString(16).padStart(2, '0')}` }}>
                <div style={{ position: 'absolute', inset: 0, borderRadius: R, border: `2px solid ${LIME}`, opacity: slotEdge }} />
              </div>
            ) : null}
            <div style={{ position: 'absolute', left: CARD.x * K, top: CARD.y * K, width: cw, height: ch, transform: `translateZ(${z}px) scale(${press})`, transformStyle: 'preserve-3d' }}>
              <div style={{ position: 'absolute', inset: 0, borderRadius: R, overflow: 'hidden', boxShadow: landed ? 'none' : shadow }}>
                <Crop file={FILE} x={CARD.x} y={CARD.y} w={CARD.w} h={CARD.h} k={K} />
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(160deg, rgba(255,255,255,.18), transparent 40%)', opacity: lift }} />
              </div>
              <div style={{ position: 'absolute', inset: 0, borderRadius: R, boxShadow: `inset 0 0 0 1px rgba(255,255,255,${0.5 * lift})` }} />
              {(beam1On || beam2On) && lift > 0.4 ? (
                <svg width={bw} height={bh} viewBox={`0 0 ${bw} ${bh}`} style={{ position: 'absolute', left: -3, top: -3, overflow: 'visible', opacity: beam1On ? 1 : 0.62, filter: `drop-shadow(0 0 6px ${LIME}) drop-shadow(0 0 18px ${LIME}88)` }}>
                  <rect x={2} y={2} width={bw - 4} height={bh - 4} rx={R} fill="none" stroke={LIME} strokeWidth={beam1On ? 5 : 3.5} strokeLinecap="round" pathLength={1} strokeDasharray="0.14 1" strokeDashoffset={-(beam1On ? beam1 : beam2)} />
                  <rect x={2} y={2} width={bw - 4} height={bh - 4} rx={R} fill="none" stroke="#fff" strokeWidth={beam1On ? 2.5 : 1.75} strokeLinecap="round" pathLength={1} strokeDasharray="0.14 1" strokeDashoffset={-(beam1On ? beam1 : beam2)} />
                </svg>
              ) : null}
              {trail > 0.01 ? <div style={{ position: 'absolute', inset: -3, borderRadius: R + 3, border: `1.5px solid ${LIME}`, opacity: trail }} /> : null}
            </div>
          </div>
        </div>
        <AbsoluteFill style={{ background: `radial-gradient(${poolRx}px ${poolRy}px at ${spotX}% ${spotY}%, rgba(235,244,255,.20), rgba(235,244,255,.04) 45%, rgba(0,0,0,${vignette * 1.1 * spotOn}) 100%)`, opacity: spotOn, pointerEvents: 'none' }} />
      </AbsoluteFill>
      <Pill n={1} from={34} f={f} />
    </AbsoluteFill>
  );
};
