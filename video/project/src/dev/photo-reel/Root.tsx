import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { PHOTO_ITEMS } from '../../sc/studio/reels/PhotoReel';

const Film: React.FC = () => <StudioFilm items={PHOTO_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="PhotoReel" component={Film} durationInFrames={studioFrames(PHOTO_ITEMS)} fps={30} width={1920} height={1080} />
);
