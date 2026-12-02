import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { AVATAR_ITEMS } from '../../sc/studio/reels/AvatarReel';

const Film: React.FC = () => <StudioFilm items={AVATAR_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="AvatarReel" component={Film} durationInFrames={studioFrames(AVATAR_ITEMS)} fps={30} width={1920} height={1080} />
);
