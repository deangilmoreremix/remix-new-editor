import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { APPS_ITEMS } from '../../sc/studio/reels/AppsReel';

const Film: React.FC = () => <StudioFilm items={APPS_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="AppsReel" component={Film} durationInFrames={studioFrames(APPS_ITEMS)} fps={30} width={1920} height={1080} />
);
