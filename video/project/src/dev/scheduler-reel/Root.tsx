import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { SCHEDULER_ITEMS } from '../../sc/studio/reels/SchedulerReel';

const Film: React.FC = () => <StudioFilm items={SCHEDULER_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="SchedulerReel" component={Film} durationInFrames={studioFrames(SCHEDULER_ITEMS)} fps={30} width={1920} height={1080} />
);
