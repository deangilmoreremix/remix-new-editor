import React from 'react';
import { Composition } from 'remotion';
import { PageWaterfallWall, WATERFALL_BEATS } from '../../sc/shots/PageWaterfallWall';
import { beatF } from '../../sc/beat';

const D = beatF(WATERFALL_BEATS);
const Comp: React.FC = () => <PageWaterfallWall D={D} />;

export const Root: React.FC = () => (
  <Composition id="PageWaterfallWall" component={Comp} durationInFrames={D} fps={30} width={1920} height={1080} />
);
