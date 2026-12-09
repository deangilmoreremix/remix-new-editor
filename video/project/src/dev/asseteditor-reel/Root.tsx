import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { ASSETEDITOR_ITEMS } from '../../sc/studio/reels/AsseteditorReel';

const Film: React.FC = () => <StudioFilm items={ASSETEDITOR_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="AsseteditorReel" component={Film} durationInFrames={studioFrames(ASSETEDITOR_ITEMS)} fps={30} width={1920} height={1080} />
);
