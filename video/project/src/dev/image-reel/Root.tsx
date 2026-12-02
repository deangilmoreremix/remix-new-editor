import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { IMAGE_ITEMS } from '../../sc/studio/reels/ImageReel';

const Film: React.FC = () => <StudioFilm items={IMAGE_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="ImageReel" component={Film} durationInFrames={studioFrames(IMAGE_ITEMS)} fps={30} width={1920} height={1080} />
);
