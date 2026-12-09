import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { WATERMARK_ITEMS } from '../../sc/studio/reels/WatermarkReel';

const Film: React.FC = () => <StudioFilm items={WATERMARK_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="WatermarkReel" component={Film} durationInFrames={studioFrames(WATERMARK_ITEMS)} fps={30} width={1920} height={1080} />
);
