// voice-waveform-live (reused; different form from the avatar reel's glass capsule with mic + submit button).
// Kept from the demo: mulberry32 value noise on integer samples + smoothstep; bar i reads the signal at f-(N-1-i)*1.6 (rightmost bar = now, history scrolls left);
// envelope = trapezoid talk 15-57 / 80-124 (rise 5, fall 7) x syllable 0.55+0.45*noise(t/4.5); centre weight sin^0.8; per-bar jitter 0.35+0.65*noise(t*1.7+i*.13);
// silence clamped to 5px dots; submit at f126: press 1->.82->1 (3f/9f), waveform collapses to 0.06 over 12f Easing.in; entry 12f.
// Changed: no capsule/mic/button chrome. A full-width open ribbon of 80 thin white bars (lime on the loud ones, gap 5, mirrored from a centre line) lives under the REAL
// highlighted search box crop (search-apps.png); the "submit" press lands on that real search crop (scale .97 + lime glow), then the ribbon collapses to a dotted line.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ChapterPill, Crop } from './common';

const mulberry32 = (a: number) => () => { let t = (a += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const noiseAt = (x: number) => { const i = Math.floor(x), fr = x - i; const a = mulberry32(i * 7919 + 13)(), b = mulberry32((i + 1) * 7919 + 13)(); const s = fr * fr * (3 - 2 * fr); return a + (b - a) * s; };
const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const envelope = (t: number) => {
  const seg = (a: number, b: number, rise = 5, fall = 7) => interpolate(t, [a, a + rise, b - fall, b], [0, 1, 1, 0], CL);
  return Math.max(seg(15, 57), seg(80, 124)) * (0.55 + 0.45 * noiseAt(t / 4.5 + 200));
};
const N = 80, SUBMIT = 126;

export const Voice: React.FC<{ n: number }> = ({ n }) => {
  const f = useCurrentFrame();
  const press = interpolate(f, [SUBMIT, SUBMIT + 3, SUBMIT + 9], [1, 0.97, 1], { ...CL, easing: Easing.out(Easing.ease) });
  const collapse = interpolate(f, [SUBMIT, SUBMIT + 12], [1, 0.06], { ...CL, easing: Easing.in(Easing.ease) });
  const inOp = interpolate(f, [0, 12], [0, 1], { ...CL, easing: Easing.out(Easing.ease) });
  const glow = f >= SUBMIT ? interpolate(f, [SUBMIT, SUBMIT + 4, SUBMIT + 24], [0, 1, 0.35], CL) : 0;
  const live = f < SUBMIT ? envelope(f) : 0;
  const bars = Array.from({ length: N }).map((_, i) => {
    const t = f - (N - 1 - i) * 1.6;
    const env = t < 0 ? 0 : envelope(t);
    const center = Math.pow(Math.sin((i / (N - 1)) * Math.PI), 0.8);
    const jitter = 0.35 + 0.65 * noiseAt(t * 1.7 + i * 0.13);
    return Math.max(5, env * center * jitter * 300 * collapse);
  });
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      <AbsoluteFill style={{ background: 'radial-gradient(closest-side at 50% 62%, rgba(217,255,0,0.06), rgba(0,0,0,0) 70%)' }} />
      <div style={{ position: 'absolute', left: 960 - 494, top: 380 - 100, transform: `scale(${press})`, borderRadius: 24, boxShadow: `0 0 ${30 + 60 * glow}px rgba(217,255,0,${0.1 + 0.4 * glow}), 0 0 ${live * 40}px rgba(217,255,0,${live * 0.35})` }}>
        <Crop file="search-apps" x={480} y={425} w={520} h={105} k={1.9} r={24} />
      </div>
      <div style={{ position: 'absolute', left: 210, top: 770 - 150, width: 1500, height: 300, opacity: inOp, display: 'flex', alignItems: 'center', gap: 5 }}>
        {bars.map((h, i) => <div key={i} style={{ flex: 1, height: h, borderRadius: 7, background: h > 150 ? BRAND.lime : `rgba(255,255,255,${0.35 + (h / 300) * 0.6})` }} />)}
      </div>
      <ChapterPill n={n} at={0} />
    </AbsoluteFill>
  );
};
