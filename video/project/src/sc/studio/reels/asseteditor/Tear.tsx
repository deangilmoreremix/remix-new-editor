// tear-streak-transitions (glitch-displace). Kept: 16 horizontal strips (outer clip + inner full page offset by -i*strip), per-strip translateX = (h(i*31+f*7)*2-1)*70*env,
// envelope: out-cubic rise 3f -> plateau -> linear decay over the last 6f (rise 45-48 / decay 56-62 in the demo; here relative to tear start), light/dark ghosts +-12px
// (brightness .45 at .35 / invert at .28, scaled by env), full page underneath to avoid gaps, hard cut A->B at tear+13 inside the shake, everything unmounted after tear+17
// (bare B, no filters), 17f tear, still >= 40f after.
// Changed: page A = the Save step screenshot slowly pushing to the Save control, page B = the finished asset (canvas crop, lime outline) with the Result pill; tear at f100.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, interpolate, Easing } from 'remotion';
import { BRAND } from '../../../beat';
import { Crop, ResultPill, clamp, Pill, stepFile } from './common';

const STRIPS = 16, SH = 1080 / STRIPS, AMP = 70, TS = 100;
const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };

const PageA: React.FC<{ f: number }> = ({ f }) => {
  const u = interpolate(f, [0, 113], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const z = 1.15 + 0.3 * u, cx = 720 + 200 * u, cy = 450 - 160 * u;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <Crop file={stepFile(10)} x={cx - 960 / z} y={cy - 540 / z} w={1920 / z} h={1080 / z} ow={1920} oh={1080} />
      <Pill n={10} f={f} />
    </AbsoluteFill>
  );
};
const PageB: React.FC<{ f: number }> = ({ f }) => {
  const z = 1.6 + 0.3 * interpolate(f, [113, 236], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const w = 856 * z, hh = 479 * z;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 960 - w / 2, top: 560 - hh / 2, boxShadow: `0 0 0 3px ${BRAND.lime}, 0 0 60px rgba(217,255,0,.35)`, borderRadius: 26 * z * 0.5 }}>
        <Crop file={stepFile(10)} x={138} y={187} w={856} h={479} ow={w} oh={hh} radius={26 * z * 0.5} />
      </div>
      <div style={{ position: 'absolute', left: 60, top: 48 }}><ResultPill /></div>
    </AbsoluteFill>
  );
};

export const Tear: React.FC = () => {
  const f = useCurrentFrame();
  const tf = f - TS;
  const tearing = tf >= 0 && tf < 17;
  const B = tf >= 13;
  const Page = B ? PageB : PageA;
  if (!tearing) return B ? <PageB f={f} /> : <PageA f={f} />;
  const rise = interpolate(tf, [0, 3], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const decay = interpolate(tf, [11, 17], [1, 0], clamp);
  const env = Math.min(rise, decay);
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <AbsoluteFill><Page f={f} /></AbsoluteFill>
      <AbsoluteFill style={{ transform: 'translateX(12px)', opacity: 0.35 * env, filter: 'brightness(0.45)' }}><Page f={f} /></AbsoluteFill>
      <AbsoluteFill style={{ transform: 'translateX(-12px)', opacity: 0.28 * env, filter: 'invert(1)' }}><Page f={f} /></AbsoluteFill>
      {Array.from({ length: STRIPS }).map((_, i) => {
        const dx = (h(i * 31 + f * 7) * 2 - 1) * AMP * env;
        return (
          <div key={i} style={{ position: 'absolute', top: i * SH, left: 0, width: 1920, height: SH, overflow: 'hidden' }}>
            <div style={{ width: 1920, height: 1080, transform: `translate(${dx.toFixed(2)}px, ${-i * SH}px)` }}><Page f={f} /></div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
