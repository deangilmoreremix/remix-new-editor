import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { MOTIONDIRECTOR_ITEMS } from '../../sc/studio/reels/MotiondirectorReel';

const Film: React.FC = () => <StudioFilm items={MOTIONDIRECTOR_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="MotiondirectorReel" component={Film} durationInFrames={studioFrames(MOTIONDIRECTOR_ITEMS)} fps={30} width={1920} height={1080} />
);
