// Studio videos: a step-by-step reel (guide pages, demos) and a short landing loop, both from real screenshots.
// Props (spec.json): { title, tagline, steps: [{ label, image, box: {x,y,w,h} | null }] }, boxes in 1280x720 page pixels.
import React from 'react';
import { AbsoluteFill, Composition, Img, Sequence, interpolate, registerRoot, staticFile, useCurrentFrame, Easing } from 'remotion';

const FPS = 30, STEP = 135, CARD = 75, LOOP = 240;
const LIME = '#d9ff00', BG = '#050507';
const font = 'Inter, "Helvetica Neue", Arial, sans-serif';
const ease = { easing: Easing.bezier(0.22, 1, 0.36, 1), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' };

const Card = ({ title, sub }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: BG, alignItems: 'center', justifyContent: 'center', fontFamily: font, textAlign: 'center', padding: 80,
      opacity: interpolate(f, [0, 12, CARD - 10, CARD], [0, 1, 1, 0], ease) }}>
      <div style={{ color: sub ? '#fff' : LIME, fontSize: 76, fontWeight: 900, transform: `translateY(${interpolate(f, [0, 18], [24, 0], ease)}px)` }}>{title}</div>
      {sub ? <div style={{ color: '#a1a1aa', fontSize: 26, marginTop: 18 }}>{sub}</div> : null}
    </AbsoluteFill>
  );
};

const Pill = ({ n, label }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 18px 7px 8px', border: `2px solid ${LIME}`, borderRadius: 999,
    background: 'rgba(5,5,7,.92)', color: '#fff', fontFamily: font, fontSize: 22, fontWeight: 800, boxShadow: `0 0 24px ${LIME}55` }}>
    <span style={{ width: 30, height: 30, borderRadius: 15, background: LIME, color: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>{n}</span>
    {label}
  </div>
);

// The screenshot with a slow push toward the highlighted control, and the highlight on top of it.
const Shot = ({ step, frames, width, height }) => {
  const f = useCurrentFrame();
  const k = width / 1280;
  const b = step.box;
  const zoom = interpolate(f, [15, frames - 10], [1, b ? 1.14 : 1.05], ease);
  const origin = b ? `${((b.x + b.w / 2) / 1280) * 100}% ${((b.y + b.h / 2) / 720) * 100}%` : '50% 50%';
  return (
    <div style={{ width, height, overflow: 'hidden', borderRadius: 12, border: '1px solid rgba(217,255,0,.35)' }}>
      <div style={{ width, height, position: 'relative', transform: `scale(${zoom})`, transformOrigin: origin }}>
        <Img src={staticFile(step.image)} style={{ width, height }} />
        {b ? <div style={{ position: 'absolute', left: b.x * k - 6, top: b.y * k - 6, width: b.w * k + 12, height: b.h * k + 12, borderRadius: 10,
          border: `3px solid ${LIME}`, boxShadow: `0 0 22px ${LIME}88, 0 0 0 2000px rgba(0,0,0,.35)`,
          opacity: interpolate(f, [14, 28], [0, 1], ease), transform: `scale(${interpolate(f, [14, 28], [1.12, 1], ease)})` }} /> : null}
      </div>
    </div>
  );
};

const ReelStep = ({ step, n }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: BG, alignItems: 'center', opacity: interpolate(f, [0, 10, STEP - 8, STEP], [0, 1, 1, 0], ease) }}>
      <div style={{ marginTop: 12 }}><Pill n={n} label={step.label} /></div>
      <div style={{ marginTop: 12 }}><Shot step={step} frames={STEP} width={1109} height={624} /></div>
    </AbsoluteFill>
  );
};

const Reel = ({ title, tagline, steps }) => (
  <AbsoluteFill style={{ background: BG }}>
    <Sequence durationInFrames={CARD}><Card title={title} sub={tagline} /></Sequence>
    {steps.map((s, i) => <Sequence key={i} from={CARD + i * STEP} durationInFrames={STEP}><ReelStep step={s} n={i + 1} /></Sequence>)}
    <Sequence from={CARD + steps.length * STEP} durationInFrames={CARD}><Card title={title} /></Sequence>
  </AbsoluteFill>
);

const LoopStep = ({ step, n, frames }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ opacity: interpolate(f, [0, 8, frames - 8, frames], [0, 1, 1, 0], ease) }}>
      <div style={{ position: 'absolute', left: 60, top: 14 }}><Pill n={n} label={step.label} /></div>
      <div style={{ position: 'absolute', left: 60, top: 72 }}><Shot step={step} frames={frames} width={840} height={472.5} /></div>
    </AbsoluteFill>
  );
};

// 8 seconds, seamless: every step fades in and out on the same background.
const Loop = ({ steps }) => {
  const picks = steps.slice(0, 4);
  const each = Math.floor(LOOP / picks.length);
  return (
    <AbsoluteFill style={{ background: BG }}>
      {picks.map((s, i) => <Sequence key={i} from={i * each} durationInFrames={each}><LoopStep step={s} n={i + 1} frames={each} /></Sequence>)}
    </AbsoluteFill>
  );
};

const defaults = { title: 'Studio', tagline: '', steps: [] };
registerRoot(() => (
  <>
    <Composition id="Reel" component={Reel} fps={FPS} width={1280} height={720} durationInFrames={CARD * 2 + STEP} defaultProps={defaults}
      calculateMetadata={({ props }) => ({ durationInFrames: CARD * 2 + STEP * props.steps.length })} />
    <Composition id="Loop" component={Loop} fps={FPS} width={960} height={540} durationInFrames={LOOP} defaultProps={defaults} />
  </>
));
