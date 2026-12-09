import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { VIDEOTOOLS_ITEMS } from '../../sc/studio/reels/VideotoolsReel';

const Film: React.FC = () => <StudioFilm items={VIDEOTOOLS_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="VideotoolsReel" component={Film} durationInFrames={studioFrames(VIDEOTOOLS_ITEMS)} fps={30} width={1920} height={1080} />
);
