import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { CINEMATEMPLATES_ITEMS } from '../../sc/studio/reels/CinematemplatesReel';

const Film: React.FC = () => <StudioFilm items={CINEMATEMPLATES_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="CinematemplatesReel" component={Film} durationInFrames={studioFrames(CINEMATEMPLATES_ITEMS)} fps={30} width={1920} height={1080} />
);
