import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { VIDEORENDER_ITEMS } from '../../sc/studio/reels/VideorenderReel';

const Film: React.FC = () => <StudioFilm items={VIDEORENDER_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="VideorenderReel" component={Film} durationInFrames={studioFrames(VIDEORENDER_ITEMS)} fps={30} width={1920} height={1080} />
);
