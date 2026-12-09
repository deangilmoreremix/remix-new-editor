import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { UPSCALE_ITEMS } from '../../sc/studio/reels/UpscaleReel';

const Film: React.FC = () => <StudioFilm items={UPSCALE_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="UpscaleReel" component={Film} durationInFrames={studioFrames(UPSCALE_ITEMS)} fps={30} width={1920} height={1080} />
);
