import React from 'react';
import { Composition } from 'remotion';
import { Film, HERO_ITEMS, totalFrames } from './sc/Hero';
import { Reel, REEL_ITEMS, reelFrames } from './sc/Reel';
import { CLIPS, ClipFilm, SocialFilm, socialFrames } from './sc/Clips';
import { beatF } from './sc/beat';
import { STUDIO_REELS, StudioReelComp, reelDuration } from './sc/studio/registry';

const Hero: React.FC<{ bgm: boolean }> = ({ bgm }) => <Film items={HERO_ITEMS} bgm={bgm} bgmFromBeat={48} />;

const ReelComp: React.FC<{ bgm: boolean }> = ({ bgm }) => <Reel items={REEL_ITEMS} bgm={bgm} bgmFromBeat={0} />;

export const Root: React.FC = () => (
  <>
    <Composition id="Social" component={SocialFilm} defaultProps={{ bgm: true }} durationInFrames={socialFrames()} fps={30} width={1080} height={1920} />
    {CLIPS.map((c) => (
      <Composition key={c.id} id={c.id} component={() => <ClipFilm id={c.id} />} durationInFrames={beatF(c.beats)} fps={30} width={1920} height={1080} />
    ))}
    <Composition id="FeatureReel" component={ReelComp} defaultProps={{ bgm: true }} durationInFrames={reelFrames(REEL_ITEMS)} fps={30} width={1920} height={1080} />
    {STUDIO_REELS.map((r) => (
      <Composition key={r.id} id={`Studio-${r.id}`} component={() => <StudioReelComp id={r.id} bgm />} durationInFrames={reelDuration(r.id)} fps={30} width={1920} height={1080} />
    ))}
    <Composition id="HeroLoop" component={Hero} defaultProps={{ bgm: true }} durationInFrames={totalFrames(HERO_ITEMS)} fps={30} width={1920} height={1080} />
  </>
);
