import React from 'react';
import { Composition } from 'remotion';
import { Carousel3D, CAROUSEL_BEATS } from '../../sc/shots/Carousel3D';
import { beatF } from '../../sc/beat';

const C: React.FC = () => <Carousel3D D={beatF(CAROUSEL_BEATS)} />;
export const Root: React.FC = () => (
  <Composition id="Carousel3D" component={C} durationInFrames={beatF(CAROUSEL_BEATS)} fps={30} width={1920} height={1080} />
);
