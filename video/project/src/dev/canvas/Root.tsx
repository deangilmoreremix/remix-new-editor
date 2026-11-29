import React from 'react';
import { Composition } from 'remotion';
import { CanvasMaterializeMoves, CANVAS_BEATS } from '../../sc/shots/CanvasMaterializeMoves';
import { beatF } from '../../sc/beat';

export const RemotionRoot: React.FC = () => (
  <Composition
    id="CanvasMaterializeMoves"
    component={CanvasMaterializeMoves}
    durationInFrames={beatF(CANVAS_BEATS)}
    fps={30}
    width={1920}
    height={1080}
    defaultProps={{ D: beatF(CANVAS_BEATS) }}
  />
);
