import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { STORYBOARD_ITEMS } from '../../sc/studio/reels/StoryboardReel';

const Film: React.FC = () => <StudioFilm items={STORYBOARD_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="StoryboardReel" component={Film} durationInFrames={studioFrames(STORYBOARD_ITEMS)} fps={30} width={1920} height={1080} />
);
