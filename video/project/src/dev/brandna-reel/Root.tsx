import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { BRANDNA_ITEMS } from '../../sc/studio/reels/BrandnaReel';

const Film: React.FC = () => <StudioFilm items={BRANDNA_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="BrandnaReel" component={Film} durationInFrames={studioFrames(BRANDNA_ITEMS)} fps={30} width={1920} height={1080} />
);
