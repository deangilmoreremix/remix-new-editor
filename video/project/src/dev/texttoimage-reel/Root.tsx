import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { TEXTTOIMAGE_ITEMS } from '../../sc/studio/reels/TexttoimageReel';

const Film: React.FC = () => <StudioFilm items={TEXTTOIMAGE_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="TexttoimageReel" component={Film} durationInFrames={studioFrames(TEXTTOIMAGE_ITEMS)} fps={30} width={1920} height={1080} />
);
