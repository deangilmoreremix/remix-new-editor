import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { E } from '../../../Motion';
import { At, BG, CL, CleanRender, F, LIME, PageGroup, Patch, Pill, Ripples, STUDIO_ID, TypedBars, cam, typedEnd } from './common';
import { GuideImg } from '../../StudioFilm';

// type-and-filter (demo kept): typing 3f/char (unhurried), caret solid while typing then 8f blink, ~11f breath, the other items leave in
// reading order 0.4f apart (5f fade + 8px sink), the target slides to the first slot with a float (z/scale/shadow), double lime ripple click
// (3f apart, 10f each) + 3px outline + 40px glow, then the camera pushes in. The typed "text" is anonymous bars (no invented copy).
const push = (f: number, a: number, b: number) => interpolate(f, [a, b], [0, 1], { ...CL, easing: E.inOutCubic });

// ---------- step 2: describe ----------
const D = { RING: 20, TYPE: 26, N: 8, FILTER: 58, CLICK: 74, PUSH0: 72, PUSH1: 88 };
const CHIPS = [{ x: 517, w: 112 }, { x: 637, w: 115 }, { x: 760, w: 116 }, { x: 884, w: 81 }, { x: 973, w: 128 }];
const TARGET = 2; // the "#" chip slides into the first slot
const CY = 708, CH = 24;

export const DescribeTF: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const t = push(f, D.PUSH0, D.PUSH1);
  const c0 = cam(720, 450, 1), c1 = cam(700, 580, 1.42);
  const c = { k: c0.k + (c1.k - c0.k) * t, tx: c0.tx + (c1.tx - c0.tx) * t, ty: c0.ty + (c1.ty - c0.ty) * t };
  const typedN = f < D.TYPE ? 0 : Math.min(D.N, Math.floor((f - D.TYPE) / 3) + 1);
  const caretOn = f >= D.TYPE - 2 && f <= D.CLICK + 9 && (f <= D.TYPE + 24 || Math.floor((f - (D.TYPE + 24)) / 8) % 2 === 0);
  const ring = interpolate(f, [D.RING, D.RING + 3], [0, 1], CL);
  const slideT = interpolate(f, [D.FILTER, D.FILTER + 10], [0, 1], { ...CL, easing: Easing.bezier(0.35, 0, 0.2, 1) });
  const fl = Math.sin(slideT * Math.PI);
  const tgt = CHIPS[TARGET];
  const slideDx = (CHIPS[0].x - tgt.x) * slideT;
  const cx = CHIPS[0].x + tgt.w / 2;
  const caretX = typedEnd(typedN, 391);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PageGroup {...c}>
        <GuideImg studio={STUDIO_ID} file={F.overview} style={{ position: 'absolute', left: 0, top: 0 }} />
        {/* prompt box lights up (ring from the guide frame) and its placeholder is covered by a box-colour patch */}
        {f >= D.RING && <div style={{ opacity: ring }}><At file={F.describe} x={372} y={524} w={768} h={100} /><Patch x={388} y={540} w={380} h={28} c="#1a1a1a" /></div>}
        <TypedBars n={typedN} x={391} y={543} />
        {caretOn && f >= D.TYPE - 2 ? <div style={{ position: 'absolute', left: caretX + 1, top: 541, width: 2, height: 22, background: LIME }} /> : null}
        {/* the example chips: baked row covered, then re-placed one by one */}
        <Patch x={511} y={702} w={600} h={36} c="#0a0a0a" />
        {CHIPS.map((ch, k) => {
          if (k === TARGET) {
            return (
              <div key={k} style={{ position: 'absolute', left: tgt.x - 3, top: CY - 2, transform: `translate(${slideDx}px, 0) scale(${1 + 0.04 * fl})`, transformOrigin: 'center', boxShadow: `0 ${2 + 12 * fl}px ${6 + 22 * fl}px rgba(0,0,0,${0.3 + 0.3 * fl})`, borderRadius: 14, zIndex: 3 }}>
                <At file={F.overview} x={tgt.x - 3} y={CY - 2} w={tgt.w + 6} h={CH + 4} style={{ position: 'relative', left: 0, top: 0 }} inner={{ left: -(tgt.x - 3), top: -(CY - 2) }} />
              </div>
            );
          }
          const rank = k < TARGET ? k : k - 1;
          const out = D.FILTER + rank * 0.4;
          if (f >= out + 5) return null;
          const o = interpolate(f, [out, out + 5], [0, 1], { ...CL, easing: Easing.inOut(Easing.quad) });
          return <div key={k} style={{ position: 'absolute', left: ch.x - 3, top: CY - 2, opacity: 1 - o, transform: `translateY(${8 * o}px)` }}><At file={F.overview} x={ch.x - 3} y={CY - 2} w={ch.w + 6} h={CH + 4} style={{ position: 'relative', left: 0, top: 0 }} inner={{ left: -(ch.x - 3), top: -(CY - 2) }} /></div>;
        })}
        <Ripples x={cx} y={CY + CH / 2} s={D.CLICK} />
        {f >= D.CLICK + 2 ? <div style={{ position: 'absolute', left: CHIPS[0].x - 8, top: CY - 7, width: tgt.w + 16, height: CH + 14, borderRadius: 16, border: `3px solid ${LIME}`, boxShadow: `0 0 40px ${LIME}88`, opacity: interpolate(f, [D.CLICK + 2, D.CLICK + 5], [0.5, 1], CL), zIndex: 4 }} /> : null}
      </PageGroup>
      <Pill i={i} vis={1 - clamp(t * 6)} />
    </AbsoluteFill>
  );
};
const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const describeSfx = () => [{ at: D.TYPE, src: 'keyboard', vol: 0.3, dur: 24 }, { at: D.FILTER, src: 'air-woosh-quick', vol: 0.22 }, { at: D.CLICK, src: 'click-camera', vol: 0.5 }];

// ---------- step 5: tune with chat ----------
const U = { RING: 20, TYPE: 28, N: 10, CLICK: 70, PUSH0: 68, PUSH1: 84 };
const ARROW = { x: 512, y: 820 };

export const TuneTF: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const t = push(f, U.PUSH0, U.PUSH1);
  const c0 = cam(720, 450, 1), c1 = cam(870, 570, 1.42);
  const c = { k: c0.k + (c1.k - c0.k) * t, tx: c0.tx + (c1.tx - c0.tx) * t, ty: c0.ty + (c1.ty - c0.ty) * t };
  const typedN = f < U.TYPE ? 0 : Math.min(U.N, Math.floor((f - U.TYPE) / 3) + 1);
  const caretOn = f >= U.TYPE - 2 && f <= U.CLICK + 9 && (f <= U.TYPE + 30 || Math.floor((f - (U.TYPE + 30)) / 8) % 2 === 0);
  const ring = interpolate(f, [U.RING, U.RING + 3], [0, 1], CL);
  const caretX = typedEnd(typedN, 150);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PageGroup {...c}>
        <CleanRender />
        {f >= U.RING && <div style={{ opacity: ring }}><At file={F.tune} x={134} y={731} w={406} h={62} /><Patch x={143} y={743} w={380} h={26} c="#1a1a1a" /></div>}
        <TypedBars n={typedN} x={150} y={745} />
        {caretOn ? <div style={{ position: 'absolute', left: caretX + 1, top: 743, width: 2, height: 22, background: LIME }} /> : null}
        <Ripples x={ARROW.x} y={ARROW.y} s={U.CLICK} r1={30} r2={44} />
        {f >= U.CLICK + 2 ? <div style={{ position: 'absolute', left: ARROW.x - 18, top: ARROW.y - 18, width: 36, height: 36, borderRadius: 10, border: `3px solid ${LIME}`, boxShadow: `0 0 40px ${LIME}88`, opacity: interpolate(f, [U.CLICK + 2, U.CLICK + 5], [0.5, 1], CL) }} /> : null}
      </PageGroup>
      <Pill i={i} vis={1 - clamp(t * 6)} />
    </AbsoluteFill>
  );
};
export const tuneSfx = () => [{ at: U.TYPE, src: 'keyboard', vol: 0.3, dur: 30 }, { at: U.CLICK, src: 'click-camera', vol: 0.5 }, { at: U.PUSH0, src: 'swoosh-quick', vol: 0.22 }];
