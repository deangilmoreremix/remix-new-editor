import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { RECORDER_ITEMS } from '../../sc/studio/reels/RecorderReel';

const Film: React.FC = () => <StudioFilm items={RECORDER_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="RecorderReel" component={Film} durationInFrames={studioFrames(RECORDER_ITEMS)} fps={30} width={1920} height={1080} />
);
