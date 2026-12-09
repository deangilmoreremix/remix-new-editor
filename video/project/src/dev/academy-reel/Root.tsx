import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { ACADEMY_ITEMS } from '../../sc/studio/reels/AcademyReel';

const Film: React.FC = () => <StudioFilm items={ACADEMY_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="AcademyReel" component={Film} durationInFrames={studioFrames(ACADEMY_ITEMS)} fps={30} width={1920} height={1080} />
);
