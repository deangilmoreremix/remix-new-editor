import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { CONTENTLIB_ITEMS } from '../../sc/studio/reels/ContentlibReel';

const Film: React.FC = () => <StudioFilm items={CONTENTLIB_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="ContentlibReel" component={Film} durationInFrames={studioFrames(CONTENTLIB_ITEMS)} fps={30} width={1920} height={1080} />
);
