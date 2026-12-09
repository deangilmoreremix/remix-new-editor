import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { PERSONALIZER_ITEMS } from '../../sc/studio/reels/PersonalizerReel';

const Film: React.FC = () => <StudioFilm items={PERSONALIZER_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="PersonalizerReel" component={Film} durationInFrames={studioFrames(PERSONALIZER_ITEMS)} fps={30} width={1920} height={1080} />
);
