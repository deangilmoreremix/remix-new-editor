import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { AUDIO_ITEMS } from '../../sc/studio/reels/AudioReel';

const Film: React.FC = () => <StudioFilm items={AUDIO_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="AudioReel" component={Film} durationInFrames={studioFrames(AUDIO_ITEMS)} fps={30} width={1920} height={1080} />
);
