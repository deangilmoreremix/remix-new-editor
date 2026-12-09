import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { ZACKD_ITEMS } from '../../sc/studio/reels/ZackdReel';

const Film: React.FC = () => <StudioFilm items={ZACKD_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="ZackdReel" component={Film} durationInFrames={studioFrames(ZACKD_ITEMS)} fps={30} width={1920} height={1080} />
);
