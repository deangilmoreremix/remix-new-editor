import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { INFLUENCER_ITEMS } from '../../sc/studio/reels/InfluencerReel';

const Film: React.FC = () => <StudioFilm items={INFLUENCER_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="InfluencerReel" component={Film} durationInFrames={studioFrames(INFLUENCER_ITEMS)} fps={30} width={1920} height={1080} />
);
