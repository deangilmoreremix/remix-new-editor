import React from 'react';
import { Composition } from 'remotion';
import { QuadSplitParallelScenes, QUAD_BEATS } from '../../sc/shots/QuadSplitParallelScenes';
import { beatF } from '../../sc/beat';

const D = beatF(QUAD_BEATS);
const Comp: React.FC = () => <QuadSplitParallelScenes D={D} />;

export const Root: React.FC = () => (
  <Composition id="QuadSplitParallelScenes" component={Comp} durationInFrames={D} fps={30} width={1920} height={1080} />
);
