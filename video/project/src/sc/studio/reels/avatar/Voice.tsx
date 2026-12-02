// voice-waveform-live ported from demos/interaction/voice-waveform-live/VoiceWaveformLive.tsx (1920x1080, 1:1).
// Kept: 64 bars, gap 6, 1320x300 capsule, mulberry32 value noise (smoothstep), bar i reads signal at f-(63-i)*1.6, envelope talk 15-57 / 80-124 (rise 5, fall 7) x syllable 0.55+0.45*noise,
// centre weight sin^0.8, jitter 0.35+0.65*noise, silence clamped to 5 px dots, submit at 126 (button press 1 -> .82 -> 1 over 3/9 f, collapse 12 f Easing.in to 0.06, capsule 1 -> .96), entry 12 f, mic glow follows the envelope.
// Skin: dark glass capsule with lime outline, lime bars (vs. the grey demo), SVG mic (card: swap the emoji), lime submit button. Surface: the real "Audio for lip sync" screenshot dimmed behind,
// its highlighted audio box cropped as a strip above the capsule. Timeline is offset by 20 f so the screenshot reads first; final hold after the collapse.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BG, BRAND, CL, Crop, LIME, Pill, Shot, mulberry32 } from './common';

const noiseAt = (x: number) => {
  const i = Math.floor(x);
  const fr = x - i;
  const a = mulberry32(i * 7919 + 13)();
  const b = mulberry32((i + 1) * 7919 + 13)();
  const s = fr * fr * (3 - 2 * fr);
  return a + (b - a) * s;
};
const envelope = (t: number) => {
  const seg = (a: number, b: number, rise = 5, fall = 7) => interpolate(t, [a, a + rise, b - fall, b], [0, 1, 1, 0], CL);
  const talk = Math.max(seg(15, 57), seg(80, 124));
  return talk * (0.55 + 0.45 * noiseAt(t / 4.5 + 200));
};
const N_BARS = 64;
const OFF = 20;

export const VoiceReel: React.FC<{ D: number }> = ({ D }) => {
  void D;
  const F = useCurrentFrame();
  const f = F - OFF;
  const submitAt = 126;
  const submitted = f >= submitAt;
  const btnPress = interpolate(f, [submitAt, submitAt + 3, submitAt + 9], [1, 0.82, 1], { ...CL, easing: Easing.out(Easing.ease) });
  const collapse = interpolate(f, [submitAt, submitAt + 12], [1, 0.06], { ...CL, easing: Easing.in(Easing.ease) });
  const capsuleScale = interpolate(f, [submitAt, submitAt + 20], [1, 0.96], { ...CL, easing: Easing.out(Easing.ease) });
  const inOp = interpolate(f, [0, 12], [0, 1], { ...CL, easing: Easing.out(Easing.ease) });
  const inScale = interpolate(f, [0, 14], [1.04, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const SCROLL = 1.6;
  const bars = Array.from({ length: N_BARS }).map((_, i) => {
    const sampleT = f - (N_BARS - 1 - i) * SCROLL;
    const env = sampleT < 0 ? 0 : envelope(sampleT);
    const center = Math.pow(Math.sin((i / (N_BARS - 1)) * Math.PI), 0.8);
    const jitter = 0.35 + 0.65 * noiseAt(sampleT * 1.7 + i * 0.13);
    return Math.max(5, env * center * jitter * 235 * collapse);
  });
  const micGlow = submitted ? 0 : envelope(f);
  const bgIn = interpolate(F, [0, 14], [0, 1], CL);
  const stripIn = interpolate(F, [6, 20], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 240, top: 120, opacity: 0.22 * bgIn, filter: 'saturate(.6)', clipPath: 'inset(200px 0 0 0)' }}><Shot file="audio-for-lip-sync" /></div>
      <AbsoluteFill style={{ background: 'radial-gradient(closest-side at 50% 62%, rgba(217,255,0,0.07), rgba(0,0,0,0) 70%)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 150, display: 'flex', justifyContent: 'center', opacity: stripIn, transform: `translateY(${(1 - stripIn) * 24}px)` }}>
        <Crop file="audio-for-lip-sync" r={[135, 435, 1238, 86]} scale={1.25} style={{ boxShadow: `0 0 50px ${LIME}44` }} />
      </div>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'flex-start', paddingTop: 390 }}>
        <div style={{ width: 1320, height: 300, borderRadius: 150, opacity: inOp, transform: `scale(${inScale * capsuleScale})`, background: `linear-gradient(180deg, ${LIME}cc, rgba(217,255,0,0.12) 40%, rgba(0,0,0,0.3))`, padding: 2.5, boxSizing: 'border-box' }}>
          <div style={{ width: '100%', height: '100%', borderRadius: 148, background: 'rgba(10,13,18,0.86)', backdropFilter: 'blur(24px)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.10), 0 40px 100px rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', gap: 36, padding: '0 44px', boxSizing: 'border-box' }}>
            <div style={{ width: 96, height: 96, borderRadius: 48, flexShrink: 0, background: `rgba(217,255,0,${0.08 + micGlow * 0.2})`, border: `2.5px solid ${LIME}88`, boxShadow: `0 0 ${34 * micGlow}px ${LIME}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}>
              <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke={LIME} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
            </div>
            <div style={{ flex: 1, height: 244, display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden' }}>
              {bars.map((h, i) => <div key={i} style={{ flex: 1, height: h, borderRadius: 9, background: `rgba(217,255,0,${0.4 + (h / 235) * 0.6})` }} />)}
            </div>
            <div style={{ width: 96, height: 96, borderRadius: 48, flexShrink: 0, background: LIME, transform: `scale(${btnPress})`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: submitted ? `0 0 60px ${LIME}` : '0 8px 24px rgba(0,0,0,0.4)' }}>
              <svg width="44" height="44" viewBox="0 0 24 24"><path d="M12 20V5M12 5l-6.5 6.5M12 5l6.5 6.5" stroke="#05070b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" /></svg>
            </div>
          </div>
        </div>
      </AbsoluteFill>
      <Pill step={3} f={F} a={0} b={8} />
    </AbsoluteFill>
  );
};
void BRAND;
