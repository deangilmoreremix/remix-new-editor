import React from 'react';
import { Composition } from 'remotion';
import { StudioFilm, studioFrames } from '../../sc/studio/StudioFilm';
import { CHARACTER_ITEMS } from '../../sc/studio/reels/CharacterReel';

const Film: React.FC = () => <StudioFilm items={CHARACTER_ITEMS} bgm />;

export const RemotionRoot: React.FC = () => (
  <Composition id="CharacterReel" component={Film} durationInFrames={studioFrames(CHARACTER_ITEMS)} fps={30} width={1920} height={1080} />
);
