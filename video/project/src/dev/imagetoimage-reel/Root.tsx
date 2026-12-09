import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { IMAGETOIMAGE_ITEMS } from '../../sc/studio/reels/ImagetoimageReel';

const Film: React.FC = () => <StudioFilm items={IMAGETOIMAGE_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="ImagetoimageReel" component={Film} durationInFrames={studioFrames(IMAGETOIMAGE_ITEMS)} fps={30} width={1920} height={1080} />
);
