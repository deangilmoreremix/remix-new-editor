import React from 'react';
import { Composition } from 'remotion';
import { LetterspaceMaterialize, LETTERSPACE_BEATS } from '../../sc/shots/LetterspaceMaterialize';
import { beatF } from '../../sc/beat';

const C: React.FC = () => <LetterspaceMaterialize D={beatF(LETTERSPACE_BEATS)} />;
export const Root: React.FC = () => (
  <Composition id="LetterspaceMaterialize" component={C} durationInFrames={beatF(LETTERSPACE_BEATS)} fps={30} width={1920} height={1080} />
);
