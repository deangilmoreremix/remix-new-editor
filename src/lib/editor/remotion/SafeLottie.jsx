/** Remotion's <Lottie>, guarded: it draws with the build of lottie-web that runs expressions (see addons/lottieSafety.js). */
import React, { useMemo } from 'react';
import { Lottie } from '@remotion/lottie';
import { makeLottieSafe } from '../addons/lottieSafety.js';

export function SafeLottie({ animationData, ...props }) {
  const safe = useMemo(() => makeLottieSafe(animationData), [animationData]);
  return <Lottie {...props} animationData={safe} />;
}
