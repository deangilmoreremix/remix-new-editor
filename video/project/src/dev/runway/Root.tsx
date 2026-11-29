import React from 'react';
import { Composition } from 'remotion';
import { RunwayGroundSkim, RUNWAY_BEATS } from '../../sc/shots/RunwayGroundSkim';
import { beatF } from '../../sc/beat';

export const RemotionRoot: React.FC = () => (
  <Composition
    id="RunwayGroundSkim"
    component={RunwayGroundSkim}
    durationInFrames={beatF(RUNWAY_BEATS)}
    fps={30}
    width={1920}
    height={1080}
    defaultProps={{ D: beatF(RUNWAY_BEATS) }}
  />
);
