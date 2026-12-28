// The personalized video report: a Remotion composition drawn in the person's own browser by Remotion's web renderer (see main.jsx).
// Every string comes from the audit's own report (text taken from the audited site included), so it is only ever rendered as React text.
import React from 'react';
import { AbsoluteFill, Img, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { Audio } from '@remotion/media';

export const SIZE = { width: 1280, height: 720, fps: 30 };
const C = { bg: '#050505', card: '#141414', line: '#2a2a2a', text: '#f5f5f5', muted: '#a3a3a3', lime: '#d9ff00', good: '#4ade80', warn: '#fbbf24', bad: '#f87171' };
const FONT = 'Inter, "Helvetica Neue", Helvetica, Arial, sans-serif';
const tone = (n) => (n >= 80 ? C.good : n >= 60 ? C.warn : C.bad);

/**
 * How many frames each scene lasts. With a voiceover the scenes share its length in proportion to what each one says (plus a short pause at the
 * end); without one, each scene lasts as long as the script's reading time.
 */
export function planFrames(scenes, audioSeconds = null) {
  const fps = SIZE.fps;
  if (!audioSeconds) return scenes.map((s) => Math.max(fps * 3, Math.round(s.seconds * fps)));
  const total = audioSeconds + 1.2;
  const weights = scenes.map((s) => Math.max(4, (String(s.narration).match(/\S+/g) || []).length));
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => Math.max(fps * 2, Math.round((total * w / sum) * fps)));
}

const fade = (frame, len, delay = 0) => interpolate(frame, [delay, delay + 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) * interpolate(frame, [len - 10, len], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
const rise = (frame, delay = 0) => interpolate(frame, [delay, delay + 16], [24, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

function Gauge({ score, frame }) {
  const r = 120; const circ = 2 * Math.PI * r;
  const shown = score === null ? 0 : interpolate(frame, [6, 40], [0, score], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <svg width="300" height="300" viewBox="0 0 300 300">
      <circle cx="150" cy="150" r={r} fill="none" stroke={C.line} strokeWidth="22" />
      <circle cx="150" cy="150" r={r} fill="none" stroke={score === null ? C.line : tone(score)} strokeWidth="22" strokeLinecap="round" strokeDasharray={`${(circ * shown) / 100} ${circ}`} transform="rotate(-90 150 150)" />
      <text x="150" y="166" textAnchor="middle" fontFamily={FONT} fontWeight="800" fontSize="92" fill={C.text}>{score === null ? '–' : Math.round(shown)}</text>
      <text x="150" y="206" textAnchor="middle" fontFamily={FONT} fontWeight="600" fontSize="24" fill={C.muted}>out of 100</text>
    </svg>
  );
}

const Heading = ({ children, frame, len }) => (
  <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 60, lineHeight: 1.1, color: C.text, opacity: fade(frame, len), transform: `translateY(${rise(frame)}px)` }}>{children}</div>
);

function Scene({ scene, len, ctx }) {
  const frame = useCurrentFrame();
  const o = (d) => fade(frame, len, d);
  const y = (d) => `translateY(${rise(frame, d)}px)`;
  const pad = { padding: '70px 90px 150px' };

  if (scene.id === 'title') {
    return (
      <AbsoluteFill style={{ ...pad, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ maxWidth: 700 }}>
          <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: 24, color: C.lime, letterSpacing: 2, opacity: o(0) }}>WEBSITE AND MARKETING CHECK</div>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 78, lineHeight: 1.05, color: C.text, marginTop: 18, opacity: o(4), transform: y(4), overflowWrap: 'anywhere' }}>{scene.heading}</div>
          {ctx.grade ? <div style={{ display: 'inline-block', marginTop: 30, padding: '8px 22px', borderRadius: 999, border: `2px solid ${C.lime}`, fontFamily: FONT, fontWeight: 700, fontSize: 28, color: C.lime, opacity: o(14) }}>Grade {ctx.grade}</div> : null}
        </div>
        <div style={{ opacity: o(8) }}><Gauge score={ctx.score} frame={frame} /></div>
      </AbsoluteFill>
    );
  }

  if (scene.id === 'screen') {
    const zoom = interpolate(frame, [0, len], [1, 1.06], { extrapolateRight: 'clamp' });
    return (
      <AbsoluteFill style={{ ...pad, alignItems: 'center' }}>
        <Heading frame={frame} len={len}>{scene.heading}</Heading>
        <div style={{ marginTop: 28, width: 860, height: 400, borderRadius: 16, border: `2px solid ${C.line}`, background: C.card, overflow: 'hidden', opacity: o(8) }}>
          {ctx.images[scene.image]
            ? <Img src={ctx.images[scene.image]} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top', transform: `scale(${zoom})`, transformOrigin: 'top center' }} />
            : <div style={{ fontFamily: FONT, fontSize: 28, color: C.muted, padding: 40 }}>{scene.lines[0]}</div>}
        </div>
      </AbsoluteFill>
    );
  }

  const listed = scene.id === 'fixes' || scene.id === 'good' || scene.id === 'plan';
  if (listed) {
    return (
      <AbsoluteFill style={pad}>
        <Heading frame={frame} len={len}>{scene.heading}</Heading>
        <div style={{ marginTop: 34, display: 'flex', flexDirection: 'column', gap: 18 }}>
          {scene.lines.map((line, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 22, padding: '18px 26px', borderRadius: 14, background: C.card, border: `2px solid ${C.line}`, opacity: o(10 + i * 8), transform: y(10 + i * 8) }}>
              <div style={{ flex: '0 0 auto', width: 46, height: 46, borderRadius: 23, background: scene.id === 'good' ? C.good : scene.id === 'fixes' ? C.warn : C.lime, color: '#050505', fontFamily: FONT, fontWeight: 800, fontSize: 26, textAlign: 'center', lineHeight: '46px' }}>{scene.id === 'good' ? '✓' : i + 1}</div>
              <div style={{ fontFamily: FONT, fontWeight: 600, fontSize: 30, lineHeight: 1.25, color: C.text, overflowWrap: 'anywhere' }}>{line}</div>
            </div>
          ))}
        </div>
      </AbsoluteFill>
    );
  }

  // closing scene
  return (
    <AbsoluteFill style={{ ...pad, alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 84, color: C.lime, opacity: o(0), transform: y(0) }}>{ctx.closing || scene.heading}</div>
      {ctx.from ? <div style={{ fontFamily: FONT, fontWeight: 600, fontSize: 34, color: C.text, marginTop: 26, opacity: o(12) }}>{ctx.from}</div> : null}
      <div style={{ fontFamily: FONT, fontWeight: 500, fontSize: 28, color: C.muted, marginTop: 14, opacity: o(18) }}>{scene.lines[0]}</div>
    </AbsoluteFill>
  );
}

/** props: { script, images: { name -> url }, frames: number[], audioUrl, from, closing } */
export function ReportVideo({ script, images, frames, audioUrl, from, closing }) {
  const ctx = { score: script.score, grade: script.grade, images, from, closing };
  let at = 0;
  return (
    <AbsoluteFill style={{ background: C.bg, backgroundImage: 'radial-gradient(ellipse at 85% 0%, rgba(217,255,0,0.14), rgba(5,5,5,0) 55%)' }}>
      {script.scenes.map((scene, i) => {
        const from0 = at; at += frames[i];
        return (
          <Sequence key={scene.id} from={from0} durationInFrames={frames[i]}>
            <Scene scene={scene} len={frames[i]} ctx={ctx} />
            <div style={{ position: 'absolute', left: 90, right: 90, bottom: 60, fontFamily: FONT, fontWeight: 500, fontSize: 26, lineHeight: 1.3, color: C.muted }}>{scene.narration}</div>
          </Sequence>
        );
      })}
      {from ? (
        <div style={{ position: 'absolute', left: 90, top: 34, fontFamily: FONT, fontWeight: 700, fontSize: 22, color: C.muted }}>
          <span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 6, background: C.lime, marginRight: 10 }} />{from}
        </div>
      ) : null}
      {audioUrl ? <Audio src={audioUrl} /> : null}
    </AbsoluteFill>
  );
}
