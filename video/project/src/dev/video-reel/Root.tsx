import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { VIDEO_ITEMS } from '../../sc/studio/reels/VideoReel';

export const RemotionRoot: React.FC = () => (
  <Composition id="VideoReel" component={() => <StudioFilm items={VIDEO_ITEMS} bgm />} durationInFrames={studioFrames(VIDEO_ITEMS)} fps={30} width={1920} height={1080} />
);
