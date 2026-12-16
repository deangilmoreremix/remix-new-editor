// V4 social cut: its own 1080x1920 Composition (not a crop of a 16:9 render), ~19.7 s = 40 beats of the 122 BPM house-vibez grid.
// Same timeline logic as V1/V5: every cut lands on a beat (beatF), crash-zoom-punch exit on each cut, SFX pinned with the measured output offset.
// Picture = windows of the REAL screen recordings made for V5 (scripts/record-tour.mjs: real UI, ?dev, nothing generated), re-framed to 9:16 by a
// cursor-following camera at 2.0x. Honest scope: it shows controls working (menus, typing, presets), never a generated result.
import React from 'react';
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import data from './tour-data.json';
import { EASE, ramp } from './lib/polish';
import { AppMark, INTER, T } from './lib/tokens';
import { BGM_START_FRAME, OUTPUT_AUDIO_OFFSET_F, beatF } from './timeline';

const FPS = 30;
type Rec = { track: number[][]; events: { t: number; kind: string; dur?: number }[]; duration: number };
const REC = data as unknown as Record<string, Rec>;

type Clip = { rec: string; t0: number; beats: number; say: string; focus?: [number, number]; zoom?: number };
export const CLIPS: Clip[] = [
  { rec: 'video', t0: 13.4, beats: 6, say: 'Describe it' },
  { rec: 'video', t0: 0.4, beats: 6, say: 'Choose how to start' },
  { rec: 'commercial', t0: 3.2, beats: 6, say: 'Choose a scene', zoom: 1.8 },
  { rec: 'storyboard', t0: 0.9, beats: 6, say: 'Plan the scenes', focus: [300, 540], zoom: 1.8 },
  { rec: 'edit', t0: 0.5, beats: 6, say: 'Edit with AI' },
];
const OPEN_B = 4, LOCK_B = 6;
export const V4_TOTAL = beatF(OPEN_B + CLIPS.reduce((a, c) => a + c.beats, 0) + LOCK_B);
const ZOOM0 = 2.0; // default zoom; a clip can set its own

const cam = (track: number[][], t: number) => {
  let sx = 0, sy = 0, n = 0;
  for (const [tt, x, y] of track) if (Math.abs(tt - t) <= 0.6) { sx += x; sy += y; n++; }
  return n ? [sx / n, sy / n] : [960, 420];
};

const ClipView: React.FC<{ c: Clip; len: number }> = ({ c, len }) => {
  const f = useCurrentFrame();
  const ZOOM = c.zoom ?? ZOOM0, VW = 1080 / ZOOM, VH = 1920 / ZOOM;
  const r = REC[c.rec];
  const t = c.t0 + f / FPS;
  const [cx, cy] = c.focus ?? cam(r.track, t);
  // the source is 1080 tall so the window is clamped inside it; vertical window VH > 1080/ZOOM? VH=960 < 1080 fits
  const ox = Math.min(1920 - VW, Math.max(0, cx - VW / 2));
  const oy = Math.min(Math.max(0, 1080 - VH), Math.max(0, cy - VH / 2));
  const punch = ramp(f, len - 6, 6, EASE.snappy);
  const cap = ramp(f, 4, 12, EASE.out);
  const startFrame = Math.round(c.t0 * FPS);
  return (
    <AbsoluteFill style={{ background: T.bg, overflow: 'hidden', transform: `scale(${1 + 0.12 * punch})`, filter: punch > 0.05 ? `blur(${(punch * 5).toFixed(2)}px)` : undefined }}>
      <AbsoluteFill style={{ transformOrigin: '0 0', transform: `translate(${-ox * ZOOM}px, ${-oy * ZOOM}px) scale(${ZOOM})` }}>
        <OffthreadVideo src={staticFile(`tour/${c.rec}.mp4`)} startFrom={startFrame} muted style={{ width: 1920, height: 1080 }} />
        {/* review fixes, in source coordinates: the Video Studio recording shows (1) a model name the product owner has not confirmed, (2) the tips row ("Video generation takes 1-3 minutes")
            and (3) the example gallery whose thumbnails contain the text "OPEN SOURCE". (1) is blurred, (2)+(3) are covered with the page background. */}
        {c.rec === 'video' && <>
          <div style={{ position: 'absolute', left: 990, top: 640, width: 930, height: 90, background: T.bg }} />
          <div style={{ position: 'absolute', left: 0, top: 770, width: 1920, height: 310, background: T.bg }} />
          <div style={{ position: 'absolute', left: 100, top: 478, width: 270, height: 56, backdropFilter: 'blur(14px)', background: 'rgba(10,10,10,0.82)', borderRadius: 14 }} />
        </>}
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 330, display: 'flex', justifyContent: 'center', opacity: cap, transform: `translateY(${(1 - cap) * 24}px)` }}>
        <div style={{ padding: '22px 48px', borderRadius: 28, background: 'rgba(5,5,5,0.92)', border: '1px solid rgba(255,255,255,0.16)', fontFamily: INTER, fontSize: 84, fontWeight: 800, letterSpacing: '-0.02em', color: '#fff' }}>{c.say}</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 200, textAlign: 'center', fontFamily: INTER, fontSize: 34, fontWeight: 600, color: T.secondary }}>Real app walkthrough. Nothing is generated.</div>
    </AbsoluteFill>
  );
};

const Brand: React.FC<{ kicker: string; len: number; lock?: boolean }> = ({ kicker, len, lock }) => {
  const f = useCurrentFrame();
  const a = ramp(f, 3, 16, EASE.out), b = ramp(f, 12, 16, EASE.out);
  const punch = lock ? 0 : ramp(f, len - 6, 6, EASE.snappy);
  return (
    <AbsoluteFill style={{ background: T.bg, alignItems: 'center', justifyContent: 'center', fontFamily: INTER, transform: `scale(${1 + 0.12 * punch})` }}>
      <div style={{ opacity: a, transform: `scale(${0.8 + 0.2 * a})` }}><AppMark size={170} /></div>
      <div style={{ marginTop: 44, fontSize: 124, fontWeight: 800, letterSpacing: '-0.03em', color: '#fff', opacity: a, transform: `translateY(${(1 - a) * 30}px)` }}>SmartVideo</div>
      <div style={{ marginTop: 14, fontSize: 48, fontWeight: 600, letterSpacing: '0.1em', color: lock ? T.accent : T.secondary, opacity: b, textTransform: 'uppercase' }}>{kicker}</div>
    </AbsoluteFill>
  );
};

const sf = (target: number, lag: number) => Math.max(0, Math.round(target - lag - OUTPUT_AUDIO_OFFSET_F));
export const V4Social: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => {
  const sfx: { from: number; src: string; volume: number; dur: number }[] = [];
  const seqs: React.ReactNode[] = [];
  let at = 0;
  const openLen = beatF(OPEN_B);
  seqs.push(<Sequence key="open" from={0} durationInFrames={openLen}><Brand kicker="AI video & image studio" len={openLen} /></Sequence>);
  sfx.push({ from: sf(14, 13.6), src: 'transition-soft.mp3', volume: 0.55, dur: 120 });
  at = openLen;
  CLIPS.forEach((c, i) => {
    const len = beatF(OPEN_B + CLIPS.slice(0, i + 1).reduce((a, x) => a + x.beats, 0)) - beatF(OPEN_B + CLIPS.slice(0, i).reduce((a, x) => a + x.beats, 0));
    seqs.push(<Sequence key={i} from={at} durationInFrames={len}><ClipView c={c} len={len} /></Sequence>);
    sfx.push({ from: sf(at + 6, 10.1), src: 'swoosh-quick.mp3', volume: 0.5, dur: 60 });
    for (const e of REC[c.rec].events) {
      const lf = Math.round((e.t - c.t0) * FPS);
      if (lf < 0 || lf >= len) continue;
      if (e.kind === 'click') sfx.push({ from: sf(at + lf, 5.8), src: 'click-camera.mp3', volume: 0.35, dur: 40 });
      // no typing SFX: keyboard.mp3 has an untraceable licence record, so it is not used in this video
    }
    at += len;
  });
  const lockLen = V4_TOTAL - at;
  seqs.push(<Sequence key="lock" from={at} durationInFrames={lockLen}><Brand kicker="AI video & image studio" len={lockLen} lock /></Sequence>);
  sfx.push({ from: sf(at + 14, 19), src: 'impact-cine.mp3', volume: 0.6, dur: 90 });
  // sparkle.mp3 (untraceable licence record) removed; the lockup ends on the impact only
  return (
    <AbsoluteFill style={{ background: T.bg }}>
      {seqs}
      {bgm && <Audio src={staticFile('audio/bgm.mp3')} startFrom={BGM_START_FRAME} volume={(f) => 0.2 * interpolate(f, [0, 10, V4_TOTAL - 30, V4_TOTAL - 1], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />}
      {sfx.map((x, i) => <Sequence key={i} from={x.from} durationInFrames={x.dur}><Audio src={staticFile(`audio/sfx/${x.src}`)} volume={x.volume} /></Sequence>)}
    </AbsoluteFill>
  );
};
