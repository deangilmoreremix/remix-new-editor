import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { ANIMATE_ITEMS } from '../../sc/studio/reels/AnimateReel';

const Film: React.FC = () => <StudioFilm items={ANIMATE_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="AnimateReel" component={Film} durationInFrames={studioFrames(ANIMATE_ITEMS)} fps={30} width={1920} height={1080} />
);
