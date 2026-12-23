# Wave 3: modes, fitting, alignment, audio

Each result comes from a real Chromium run through the Personalize modal (Smart Speech window or Audio mix), the exported MP4, and ffmpeg / Whisper measurements. Specs: tests/e2e/smart-speech-extra-W3-{audio,fit,modes,align}.spec.js. Numbers are in the *-results.json files and in the status rows.

- aud/: sound shaping (EQ, high/low-pass, compressor, pan, de-esser), speech clean-up, centre/side voice and music split with a quality report, silence removal, split, duplicate, crossfade, detections, soundtrack download in four formats.
- fit/: a line longer than the picture, with a moving video: extend (14.0 s MP4), hold the last frame (difference after the old end 0.0002), play again (picture restarts, difference 0.14).
- mode/: write-a-script kinds, create for me, call-to-action lines, one sentence rewritten, shorten 29 -> 27 words, expand 4 -> 21 words, Translate-and-dub and multilingual hand-off panels.
- aln/: native word, phoneme and mouth-shape times against ffmpeg silencedetect.

Not done: Python-only aligners (WhisperX, Stable-TS, Montreal Forced Aligner) have no browser build and stay blocked; a trained source separator (Demucs-class) was not added (large download, needs a decision).
