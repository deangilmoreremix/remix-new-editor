# Implementation progress

Counted complete: 3 of 32 tracked groups (9%). This list groups the brief's requirements; it is not the 600-odd individual bullets.

## Done
- Pass 1 (f53838b0): Supertonic 3 multilingual voice in the Smart Speech window, speech foundation modules, ducking, evidence for 31 languages.
- Pass 2 so far: alignment now runs when a clip is added (`speechTiming.js`, stored as `clip.tts.timing`, labelled estimated or transcribed); language code badges; this tracker.

## Next (in order)
1. Duration fitting at insert time and a warning in the window.
2. Captions and visual cues from `clip.tts.timing` in the composition.
3. Trace `webExport.ts`: does speech reach the MP4? Verify with ffprobe.
4. Spikes: HeadTTS, sherpa-onnx/Piper. Record blockers.
5. Voice library, translation hook, batch cache isolation.
