import React from 'react';
import { Composition } from 'remotion';
import { SteepTiltGlide, STEEPTILT_BEATS } from '../../sc/shots/SteepTiltGlide';
import { beatF } from '../../sc/beat';

export const RemotionRoot: React.FC = () => (
  <Composition
    id="SteepTiltGlide"
    component={SteepTiltGlide}
    durationInFrames={beatF(STEEPTILT_BEATS)}
    fps={30}
    width={1920}
    height={1080}
    defaultProps={{ D: beatF(STEEPTILT_BEATS) }}
  />
);
