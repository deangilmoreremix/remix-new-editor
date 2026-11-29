import React from 'react';
import { Composition } from 'remotion';
import { OutroGroupPhotoLaunch, OUTRO_BEATS } from '../../sc/shots/OutroGroupPhotoLaunch';
import { beatF } from '../../sc/beat';

const Comp: React.FC = () => <OutroGroupPhotoLaunch D={beatF(OUTRO_BEATS)} />;

export const Root: React.FC = () => (
  <Composition id="OutroGroupPhotoLaunch" component={Comp} durationInFrames={beatF(OUTRO_BEATS)} fps={30} width={1920} height={1080} />
);
