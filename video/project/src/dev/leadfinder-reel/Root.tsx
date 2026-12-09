import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { LEADFINDER_ITEMS } from '../../sc/studio/reels/LeadfinderReel';

const Film: React.FC = () => <StudioFilm items={LEADFINDER_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="LeadfinderReel" component={Film} durationInFrames={studioFrames(LEADFINDER_ITEMS)} fps={30} width={1920} height={1080} />
);
