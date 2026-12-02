import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { VIDEOAGENT_ITEMS } from '../../sc/studio/reels/VideoagentReel';

const Film: React.FC = () => <StudioFilm items={VIDEOAGENT_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="VideoagentReel" component={Film} durationInFrames={studioFrames(VIDEOAGENT_ITEMS)} fps={30} width={1920} height={1080} />
);
