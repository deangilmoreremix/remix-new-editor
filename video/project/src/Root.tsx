import React from 'react';
import { Composition } from 'remotion';
import { Film, HERO_ITEMS, totalFrames } from './sc/Hero';
import { Reel, REEL_ITEMS, reelFrames } from './sc/Reel';

const Hero: React.FC<{ bgm: boolean }> = ({ bgm }) => <Film items={HERO_ITEMS} bgm={bgm} bgmFromBeat={48} />;

const ReelComp: React.FC<{ bgm: boolean }> = ({ bgm }) => <Reel items={REEL_ITEMS} bgm={bgm} bgmFromBeat={0} />;

export const Root: React.FC = () => (
  <>
    <Composition id="FeatureReel" component={ReelComp} defaultProps={{ bgm: true }} durationInFrames={reelFrames(REEL_ITEMS)} fps={30} width={1920} height={1080} />
    <Composition id="HeroLoop" component={Hero} defaultProps={{ bgm: true }} durationInFrames={totalFrames(HERO_ITEMS)} fps={30} width={1920} height={1080} />
  </>
);
