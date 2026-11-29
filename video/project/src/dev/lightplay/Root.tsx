import React from 'react';
import { Composition } from 'remotion';
import { LightPlayMoves, LIGHTPLAY_BEATS } from '../../sc/shots/LightPlayMoves';
import { beatF } from '../../sc/beat';

const Comp: React.FC = () => <LightPlayMoves D={beatF(LIGHTPLAY_BEATS)} />;

export const Root: React.FC = () => (
  <Composition id="LightPlayMoves" component={Comp} durationInFrames={beatF(LIGHTPLAY_BEATS)} fps={30} width={1920} height={1080} />
);
