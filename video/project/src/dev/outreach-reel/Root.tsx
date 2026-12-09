import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { OUTREACH_ITEMS } from '../../sc/studio/reels/OutreachReel';

const Film: React.FC = () => <StudioFilm items={OUTREACH_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="OutreachReel" component={Film} durationInFrames={studioFrames(OUTREACH_ITEMS)} fps={30} width={1920} height={1080} />
);
