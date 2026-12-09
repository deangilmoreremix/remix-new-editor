import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { LIBRARY_ITEMS } from '../../sc/studio/reels/LibraryReel';

const Film: React.FC = () => <StudioFilm items={LIBRARY_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="LibraryReel" component={Film} durationInFrames={studioFrames(LIBRARY_ITEMS)} fps={30} width={1920} height={1080} />
);
