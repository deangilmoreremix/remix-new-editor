import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { IMAGETOVIDEO_ITEMS } from '../../sc/studio/reels/ImagetovideoReel';

export const RemotionRoot: React.FC = () => (
  <Composition id="ImagetovideoReel" component={() => <StudioFilm items={IMAGETOVIDEO_ITEMS} bgm />} durationInFrames={studioFrames(IMAGETOVIDEO_ITEMS)} fps={30} width={1920} height={1080} />
);
