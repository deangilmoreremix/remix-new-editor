import React from 'react';
import { Composition } from 'remotion';
import { NeonFrameOrbitDrop, ORBIT_BEATS } from '../../sc/shots/NeonFrameOrbitDrop';
import { beatF } from '../../sc/beat';

export const RemotionRoot: React.FC = () => (
  <Composition
    id="OrbitDrop"
    component={NeonFrameOrbitDrop}
    durationInFrames={beatF(ORBIT_BEATS)}
    fps={30}
    width={1920}
    height={1080}
    defaultProps={{ D: beatF(ORBIT_BEATS) }}
  />
);
