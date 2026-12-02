import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { AIVFX_ITEMS } from '../../sc/studio/reels/AivfxReel';

export const RemotionRoot: React.FC = () => (
  <Composition id="AivfxReel" component={() => <StudioFilm items={AIVFX_ITEMS} bgm />} durationInFrames={studioFrames(AIVFX_ITEMS)} fps={30} width={1920} height={1080} />
);
