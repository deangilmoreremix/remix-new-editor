import React from 'react';
import { Composition } from 'remotion';
import { UiToBrandMorph, MORPH_BEATS } from '../../sc/shots/UiToBrandMorph';
import { beatF } from '../../sc/beat';

const Comp: React.FC = () => <UiToBrandMorph D={beatF(MORPH_BEATS)} />;

export const Root: React.FC = () => (
  <Composition id="UiToBrandMorph" component={Comp} durationInFrames={beatF(MORPH_BEATS)} fps={30} width={1920} height={1080} />
);
