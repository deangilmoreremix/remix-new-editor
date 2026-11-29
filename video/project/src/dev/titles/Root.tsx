import React from 'react';
import { Composition } from 'remotion';
import { TitleBlurSlide, TITLE_BEATS } from '../../sc/shots/TitleBlurSlide';
import { TitleMarkerUnderline } from '../../sc/shots/TitleMarkerUnderline';
import { beatF } from '../../sc/beat';

const A: React.FC = () => <TitleBlurSlide D={beatF(TITLE_BEATS)} />;
const B: React.FC = () => <TitleMarkerUnderline D={beatF(TITLE_BEATS)} />;
export const Root: React.FC = () => (
  <>
    <Composition id="TitleBlurSlide" component={A} durationInFrames={beatF(TITLE_BEATS)} fps={30} width={1920} height={1080} />
    <Composition id="TitleMarkerUnderline" component={B} durationInFrames={beatF(TITLE_BEATS)} fps={30} width={1920} height={1080} />
  </>
);
