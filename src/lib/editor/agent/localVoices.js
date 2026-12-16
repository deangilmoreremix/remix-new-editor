/**
 * Voices of the free local speech engine (Kokoro, Apache-2.0), same ids as CineGen's Local Audio panel.
 * Labels use the "Name — description" form Smart Speech's voice card splits on.
 * Plain data on purpose: Smart Speech imports this without loading any model code.
 */
export const LOCAL_VOICES = [
  ['af_heart', 'Heart — US female'], ['af_bella', 'Bella — US female'], ['af_nicole', 'Nicole — US female'],
  ['af_sarah', 'Sarah — US female'], ['af_sky', 'Sky — US female'], ['am_michael', 'Michael — US male'],
  ['am_fenrir', 'Fenrir — US male'], ['am_puck', 'Puck — US male'], ['bf_emma', 'Emma — UK female'],
  ['bf_isabella', 'Isabella — UK female'], ['bm_george', 'George — UK male'], ['bm_lewis', 'Lewis — UK male'],
];

/** Approximate one-time download shown before any model file is fetched (kokoro-82m-q8, models-audio.ts). */
export const LOCAL_MODEL_MB = 93;
