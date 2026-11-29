import React from 'react';
import { Composition } from 'remotion';
import { AvatarBracketCarousel, AVATAR_BEATS } from '../../sc/shots/AvatarBracketCarousel';
import { beatF } from '../../sc/beat';

const C: React.FC = () => <AvatarBracketCarousel D={beatF(AVATAR_BEATS)} />;
export const Root: React.FC = () => (
  <Composition id="AvatarBracketCarousel" component={C} durationInFrames={beatF(AVATAR_BEATS)} fps={30} width={1920} height={1080} />
);
