import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { CINEMA_ITEMS } from '../../sc/studio/reels/CinemaReel';

export const RemotionRoot: React.FC = () => (
  <Composition id="CinemaReel" component={() => <StudioFilm items={CINEMA_ITEMS} bgm />} durationInFrames={studioFrames(CINEMA_ITEMS)} fps={30} width={1920} height={1080} />
);
