import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { PRODUCTSHOT_ITEMS } from '../../sc/studio/reels/ProductshotReel';

const Film: React.FC = () => <StudioFilm items={PRODUCTSHOT_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="ProductshotReel" component={Film} durationInFrames={studioFrames(PRODUCTSHOT_ITEMS)} fps={30} width={1920} height={1080} />
);
