import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { EFFECTS_ITEMS } from '../../sc/studio/reels/EffectsReel';

const Film: React.FC = () => <StudioFilm items={EFFECTS_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="EffectsReel" component={Film} durationInFrames={studioFrames(EFFECTS_ITEMS)} fps={30} width={1920} height={1080} />
);
