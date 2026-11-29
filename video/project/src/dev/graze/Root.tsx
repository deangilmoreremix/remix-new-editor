import React from 'react';
import { Composition } from 'remotion';
import { GrazeFaceTour, GRAZE_BEATS } from '../../sc/shots/GrazeFaceTour';
import { beatF } from '../../sc/beat';

const D = beatF(GRAZE_BEATS);
const Comp: React.FC = () => <GrazeFaceTour D={D} />;

export const Root: React.FC = () => (
  <Composition id="GrazeFaceTour" component={Comp} durationInFrames={D} fps={30} width={1920} height={1080} />
);
