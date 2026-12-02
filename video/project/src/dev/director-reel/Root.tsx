import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { DIRECTOR_ITEMS } from '../../sc/studio/reels/DirectorReel';

const Film: React.FC = () => <StudioFilm items={DIRECTOR_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="DirectorReel" component={Film} durationInFrames={studioFrames(DIRECTOR_ITEMS)} fps={30} width={1920} height={1080} />
);
