import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { VIDEOTOVIDEO_ITEMS } from '../../sc/studio/reels/VideotovideoReel';

const Film: React.FC = () => <StudioFilm items={VIDEOTOVIDEO_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="VideotovideoReel" component={Film} durationInFrames={studioFrames(VIDEOTOVIDEO_ITEMS)} fps={30} width={1920} height={1080} />
);
