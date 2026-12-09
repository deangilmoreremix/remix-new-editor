import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { CAMPAIGN_ITEMS } from '../../sc/studio/reels/CampaignReel';

const Film: React.FC = () => <StudioFilm items={CAMPAIGN_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="CampaignReel" component={Film} durationInFrames={studioFrames(CAMPAIGN_ITEMS)} fps={30} width={1920} height={1080} />
);
