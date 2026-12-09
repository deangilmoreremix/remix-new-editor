import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { FINDBRAND_ITEMS } from '../../sc/studio/reels/FindbrandReel';

const Film: React.FC = () => <StudioFilm items={FINDBRAND_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="FindbrandReel" component={Film} durationInFrames={studioFrames(FINDBRAND_ITEMS)} fps={30} width={1920} height={1080} />
);
