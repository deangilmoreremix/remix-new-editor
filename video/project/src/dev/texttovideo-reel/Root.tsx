import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { TEXTTOVIDEO_ITEMS } from '../../sc/studio/reels/TexttovideoReel';

const Film: React.FC = () => <StudioFilm items={TEXTTOVIDEO_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="TexttovideoReel" component={Film} durationInFrames={studioFrames(TEXTTOVIDEO_ITEMS)} fps={30} width={1920} height={1080} />
);
