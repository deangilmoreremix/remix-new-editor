import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { WORKBENCH_ITEMS } from '../../sc/studio/reels/WorkbenchReel';

const Film: React.FC = () => <StudioFilm items={WORKBENCH_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="WorkbenchReel" component={Film} durationInFrames={studioFrames(WORKBENCH_ITEMS)} fps={30} width={1920} height={1080} />
);
