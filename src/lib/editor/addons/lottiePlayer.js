/** lottie-web with the one call this app makes, guarded: import this instead of lottie-web (see lottieSafety.js). */
import lottie from 'lottie-web';
import { makeLottieSafe } from './lottieSafety.js';

export default {
  loadAnimation: ({ animationData, rendererSettings, ...options }) => lottie.loadAnimation({
    ...options,
    path: undefined,   // lottie-web would fetch and run it without the guard
    animationData: makeLottieSafe(animationData),
    rendererSettings: { ...rendererSettings, runExpressions: false },
  }),
};
