import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { LIPSYNC_ITEMS } from '../../sc/studio/reels/LipsyncReel';

const Film: React.FC = () => <StudioFilm items={LIPSYNC_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="LipsyncReel" component={Film} durationInFrames={studioFrames(LIPSYNC_ITEMS)} fps={30} width={1920} height={1080} />
);
