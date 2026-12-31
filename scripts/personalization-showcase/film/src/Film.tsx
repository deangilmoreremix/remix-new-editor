import React from 'react';
import { AbsoluteFill, Audio, Easing, Freeze, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { CARDS } from './registry';
import { FILMS, Shot } from './films';
import { cue } from './live';
import { APP, T } from './theme';

export const LIVE = 150;
const HOLD = 78; // the shortest a recipe stays up, so its message can be read
export const shotLength = (s: Shot) => (s[0] === 'live' ? LIVE : Math.max(HOLD, Math.min(156, CARDS[s[0]].d)));
export const filmLength = (id: string) => FILMS[id].shots.reduce((n, s) => n + shotLength(s), 0);
const FONT = 'Inter, Helvetica, Arial, sans-serif';

const Caption: React.FC<{ text: string; len: number }> = ({ text, len }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [6, 16, len - 8, len - 1], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const y = interpolate(f, [6, 20], [26, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', opacity: o, zIndex: 1000 }}>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 300, background: `linear-gradient(180deg, transparent, ${T.bg}d9 55%, ${T.bg})` }} />
      <div style={{ position: 'relative', marginBottom: 58, transform: `translateY(${y}px)`, fontFamily: FONT, fontWeight: 800, fontSize: 60, letterSpacing: -1.2, color: T.ink, textAlign: 'center', maxWidth: 1660, lineHeight: 1.12 }}>{text}</div>
    </AbsoluteFill>
  );
};

// A real recording on a lit, slightly turned screen that settles square to the viewer.
const Live: React.FC<{ film: string; scene: string }> = ({ film, scene }) => {
  const [start, x, y] = cue(film, scene, LIVE / 30); const zoom = 1 / 0.66;
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  const p = interpolate(f, [0, 34], [0, 1], { extrapolateRight: 'clamp', easing: Easing.bezier(0.16, 1, 0.3, 1) });
  const push = interpolate(f, [0, LIVE], [1, 1.045]);
  return (
    <AbsoluteFill style={{ background: `radial-gradient(1300px 800px at 50% 30%, ${T.accent}26, ${T.bg} 72%)`, perspective: 1800 }}>
      <div style={{ position: 'absolute', left: 200, top: 44, width: 1520, height: 855, borderRadius: 22, overflow: 'hidden', border: `2px solid ${T.accent}66`, boxShadow: `0 50px 120px rgba(0,0,0,.75), 0 0 90px ${T.accent}22`, transform: `translateY(${(1 - p) * 120}px) rotateX(${(1 - p) * 16}deg) rotateY(${(1 - p) * -10}deg) scale(${(0.9 + p * 0.1) * push})`, opacity: interpolate(f, [0, 8], [0, 1], { extrapolateRight: 'clamp' }) }}>
        <OffthreadVideo muted src={staticFile(`${APP}/video/${scene}.mp4`)} startFrom={Math.round(start * fps)} style={{ position: 'absolute', width: `${zoom * 100}%`, height: `${zoom * 100}%`, left: `${-x * zoom * 100}%`, top: `${-y * zoom * 100}%` }} />
      </div>
    </AbsoluteFill>
  );
};

const Card: React.FC<{ id: string; len: number }> = ({ id, len }) => {
  const f = useCurrentFrame(); const { C, d } = CARDS[id];
  // Each recipe runs at its own tuned length; a short one rests on its last frame.
  return <Sequence durationInFrames={Math.max(d, len)} layout="none"><Sequence durationInFrames={d} layout="none">{f < d - 1 ? <C /> : null}</Sequence>{f >= d - 1 && <Freeze frame={0}><Sequence from={-(d - 1)} durationInFrames={d} layout="none"><C /></Sequence></Freeze>}</Sequence>;
};

export const Film: React.FC<{ id: string; bgm?: boolean; sfx?: { at: number; src: string; v: number; len: number }[]; picture?: boolean }> = ({ id, bgm = true, sfx = [], picture = true }) => {
  const film = FILMS[id]; const total = filmLength(id); let at = 0;
  return (
    <AbsoluteFill style={{ background: T.bg }}>
      {picture && film.shots.map((s, i) => {
        const len = shotLength(s); const from = at; at += len; const text = (s[0] === 'live' ? s[2] : s[1]) as string;
        return <Sequence key={i} from={from} durationInFrames={len} name={s[0] === 'live' ? `Recording: ${s[1]}` : s[0]}>{s[0] === 'live' ? <Live film={id} scene={s[1]} /> : <Card id={s[0]} len={len} />}{text ? <Caption text={text} len={len} /> : null}</Sequence>;
      })}
      {bgm && <Audio src={staticFile(`audio/bgm/${film.bgm}.mp3`)} loop volume={(f) => interpolate(f, [0, 20, total - 60, total - 2], [0, 0.34, 0.34, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />}
      {sfx.map((x, i) => <Sequence key={`s${i}`} from={x.at} durationInFrames={x.len}><Audio src={staticFile(`audio/sfx/${x.src}`)} volume={x.v} /></Sequence>)}
    </AbsoluteFill>
  );
};
