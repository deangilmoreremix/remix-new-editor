import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { VIRAL_ITEMS } from '../../sc/studio/reels/ViralReel';

const Film: React.FC = () => <StudioFilm items={VIRAL_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="ViralReel" component={Film} durationInFrames={studioFrames(VIRAL_ITEMS)} fps={30} width={1920} height={1080} />
);
