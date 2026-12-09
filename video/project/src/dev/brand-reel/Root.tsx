import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { BRAND_ITEMS } from '../../sc/studio/reels/BrandReel';

const Film: React.FC = () => <StudioFilm items={BRAND_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="BrandReel" component={Film} durationInFrames={studioFrames(BRAND_ITEMS)} fps={30} width={1920} height={1080} />
);
