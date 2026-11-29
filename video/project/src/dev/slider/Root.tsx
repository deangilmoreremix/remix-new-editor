import React from 'react';
import { Composition } from 'remotion';
import { BeforeAfterSliderScrub, SLIDER_BEATS } from '../../sc/shots/BeforeAfterSliderScrub';
import { beatF } from '../../sc/beat';

const D = beatF(SLIDER_BEATS);
const Comp: React.FC = () => <BeforeAfterSliderScrub D={D} />;

export const Root: React.FC = () => (
  <Composition id="BeforeAfterSliderScrub" component={Comp} durationInFrames={D} fps={30} width={1920} height={1080} />
);
