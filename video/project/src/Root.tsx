import React from 'react';
import { Composition } from 'remotion';
import { Film, HERO_ITEMS, totalFrames } from './sc/Hero';

const Hero: React.FC<{ bgm: boolean }> = ({ bgm }) => <Film items={HERO_ITEMS} bgm={bgm} bgmFromBeat={48} />;

export const Root: React.FC = () => (
  <>
    <Composition id="HeroLoop" component={Hero} defaultProps={{ bgm: true }} durationInFrames={totalFrames(HERO_ITEMS)} fps={30} width={1920} height={1080} />
  </>
);
