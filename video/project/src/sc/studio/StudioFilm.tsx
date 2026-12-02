import React from 'react';
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, staticFile } from 'remotion';
import { BRAND, beatF, bgmStartFrame } from '../beat';

export type StudioSfx = { at: number; src: string; vol: number; dur?: number };
export type StudioItem = { id: string; beats: number; render: (D: number) => React.ReactNode; sfx?: StudioSfx[] };

const starts = (items: StudioItem[]) => { let b = 0; return items.map((it) => { const s = beatF(b); b += it.beats; return { s, e: beatF(b), D: beatF(b) - s, it }; }); };
export const studioFrames = (items: StudioItem[]) => beatF(items.reduce((a, i) => a + i.beats, 0));

/** Shared film shell: cuts on whole beats, bundled BGM (trimmed to the beat grid) and per-shot bundled SFX pins. */
export const StudioFilm: React.FC<{ items: StudioItem[]; bgm?: boolean; bgmFromBeat?: number }> = ({ items, bgm = true, bgmFromBeat = 0 }) => {
  const segs = starts(items);
  const total = segs[segs.length - 1].e;
  const vol = (f: number) => 0.34 * interpolate(f, [0, 30, total - 50, total], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      {segs.map(({ s, D, it }, i) => (
        <Sequence key={it.id + i} from={s} durationInFrames={D}>
          {it.render(D)}
          {(it.sfx ?? []).map((x, j) => (
            <Sequence key={j} from={x.at} durationInFrames={x.dur}><Audio src={staticFile(`sfx/${x.src}.mp3`)} volume={x.dur ? (ff: number) => x.vol * interpolate(ff, [(x.dur ?? 0) - 14, x.dur ?? 0], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : x.vol} /></Sequence>
          ))}
        </Sequence>
      ))}
      {bgm ? <Audio src={staticFile('audio/bgm.mp3')} startFrom={bgmStartFrame(bgmFromBeat)} volume={vol} /> : null}
    </AbsoluteFill>
  );
};

/** A masked guide screenshot (public/studio/<id>/<file>.png, 2880x1800 texture) drawn at 1440x900 CSS px. */
export const GuideImg: React.FC<{ studio: string; file: string; style?: React.CSSProperties }> = ({ studio, file, style }) => (
  <Img src={staticFile(`studio/${studio}/${file}.png`)} style={{ width: 1440, height: 900, display: 'block', ...style }} />
);

/** A 5 s AI-made result clip (public/results/<name>.mp4), muted. */
export const ResultClip: React.FC<{ name: string; style?: React.CSSProperties }> = ({ name, style }) => (
  <OffthreadVideo src={staticFile(`results/${name}.mp4`)} muted style={{ objectFit: 'cover', ...style }} />
);

/** Step label pill, e.g. "3  Motion and style". */
export const StepPill: React.FC<{ n: number; label: string; style?: React.CSSProperties }> = ({ n, label, style }) => (
  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 14, padding: '12px 26px 12px 14px', borderRadius: 999, background: 'rgba(5,7,11,0.82)', border: `2px solid ${BRAND.lime}`, boxShadow: `0 0 28px ${BRAND.lime}55`, fontFamily: BRAND.font, fontWeight: 900, fontSize: 34, color: '#fff', ...style }}>
    <span style={{ display: 'grid', placeItems: 'center', width: 44, height: 44, borderRadius: 999, background: BRAND.lime, color: '#05070b', fontSize: 26 }}>{n}</span>{label}
  </div>
);
