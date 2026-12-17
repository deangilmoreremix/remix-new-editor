// How long a caption stays on screen in the silent help clips: about 60 ms per character, never less than 2.5 s.
// Used by record2.mjs and by scripts/timeline-demo/caption-durations.mjs (which writes the same {chapter: {step: seconds}} file
// that narration-durations.mjs writes for the voice-over clips) and checked in src/test/narrationScript.test.js.
export const MS_PER_CHAR = 60;
export const MIN_HOLD_S = 2.5;
export const captionHold = (text) => Math.round(Math.max(MIN_HOLD_S, (String(text || '').length * MS_PER_CHAR) / 1000) * 1000) / 1000;
