import React from 'react';
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import tourData from './tour-data.json';
import { EASE, ramp } from './lib/polish';
import { EngineTitle, TitleHiddenContext } from './lib/EngineTitle';
import { WallShot } from './shots/WallShot';
import { HubShot } from './shots/HubShot';
import { BacklotShot } from './shots/BacklotShot';
import { TiltShot } from './shots/TiltShot';
import { AgentShot } from './shots/AgentShot';
import { DealShot } from './shots/DealShot';
import { QuadShot } from './shots/QuadShot';
import layout from './live-layout.json';
import { BGM_START_FRAME } from './timeline';
import { ENGINES, EngineId, V3_SFX } from './timeline3';

export const BGM_VOLUME3 = 0.15; // lowered from 0.30 so the SFX stay clearly above the music (independent review)
const T = (id: EngineId, pos: 'tl' | 'bc') => ({ ...ENGINES[id], pos });
const tplFiles = layout['cinema-template'].cutouts.filter((c) => c.w < 500 && c.w > 380).slice(0, 9).map((c) => c.file);

const LipSyncClip: React.FC = () => {
  const f = useCurrentFrame();
  const t0 = 16.5, t = t0 + f / 30;
  const r = (tourData as unknown as Record<string, { track: number[][] }>).lipsync;
  let sx = 0, sy = 0, n = 0;
  for (const [tt, x, y] of r.track) if (Math.abs(tt - t) <= 0.6) { sx += x; sy += y; n++; }
  const [cx, cy] = n ? [sx / n, sy / n] : [960, 420];
  const Z = 1.35, vw = 1920 / Z, vh = 1080 / Z;
  const ox = Math.min(1920 - vw, Math.max(0, cx - vw / 2)), oy = Math.min(1080 - vh, Math.max(0, cy - vh / 2 + 120));
  const zin = ramp(f, 30, 30, EASE.smooth);
  const sc = 1 + (Z - 1) * zin;
  return (
    <AbsoluteFill style={{ background: '#050505', overflow: 'hidden' }}>
      <AbsoluteFill style={{ transformOrigin: '0 0', transform: `translate(${-ox * Z * zin}px, ${-oy * Z * zin}px) scale(${sc})` }}>
        <OffthreadVideo src={staticFile('tour/lipsync.mp4')} startFrom={Math.round(t0 * 30)} muted style={{ width: 1920, height: 1080 }} />
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1100, height: 330, background: 'linear-gradient(90deg, rgba(5,5,5,0.92) 0%, rgba(5,5,5,0.6) 55%, rgba(5,5,5,0) 100%)' }} />
      <EngineTitle name="Lip Sync" desc="Animate portraits or sync lips to audio" pos="tl" at={10} />
    </AbsoluteFill>
  );
};

const Shot: React.FC<{ id: EngineId }> = ({ id }) => {
  switch (id) {
    case 'create':
      return <WallShot title={T('create', 'tl')} studios={[
        { name: 'Image Studio', tex: 'image' }, { name: 'Video Studio', tex: 'video-empty' }, { name: 'Cinema Studio', tex: 'cinema' },
        { name: 'Character Studio', tex: 'character' }, { name: 'AI Influencer', tex: 'influencer' }, { name: 'Product Shot Studio', tex: 'commercial' },
      ]} dy={74} region={{ right: 1880, y: 82, h: 258 }} />;
    case 'enhance':
      return <HubShot pick={[1, 2, 10, 11]} pillNames={['Upscale Suite', 'Effects Studio', 'Edit Studio', 'AI VFX Studio']} pillText={false} title={T('enhance', 'tl')} />; // Edit, Upscale, Effects, AI VFX (hero)
    case 'produce':
      // the five apps the Produce card lists that have real hub cards (Storyboard, Director, Timeline Editor, Video Tools, Audio): hub order 9, 18, 19, 14, 16
      return <HubShot pick={[9, 18, 19, 14, 16]} pillNames={['Storyboard Studio', 'Audio Studio', 'Timeline Editor', 'Director']} pillText={false} title={T('produce', 'tl')} />;
    case 'localize':
      // Relabelled after review: dubbing/translation is "Coming soon" in the app, so no clip may claim it. This clip is a REAL recording of the Lip Sync studio
      // (an app the Localize card lists) and its title is the app's own hub description, not the card's "Adapt content for global audiences".
      return <LipSyncClip />;
    case 'automate':
      return <AgentShot title={T('automate', 'bc')} />;
    case 'scale':
      return <DealShot files={tplFiles} chip="TEMPLATE PREVIEWS" title={T('scale', 'tl')} shiftX={170} />;
  }
};

export const V3Clip: React.FC<{ id: EngineId; bgm: boolean; bare?: boolean }> = ({ id, bgm, bare = false }) => {
  const { durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: '#050505' }}>
      <TitleHiddenContext.Provider value={bare}><Shot id={id} /></TitleHiddenContext.Provider>
      {bgm && <Audio src={staticFile('audio/bgm.mp3')} startFrom={BGM_START_FRAME} volume={(f) => BGM_VOLUME3 * interpolate(f, [0, 10, durationInFrames - 24, durationInFrames - 1], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />}
      {V3_SFX[id].map((s, i) => <Sequence key={i} from={s.from} durationInFrames={s.durationInFrames ?? 90}><Audio src={staticFile(`audio/sfx/${s.src}`)} volume={s.volume} /></Sequence>)}
    </AbsoluteFill>
  );
};
