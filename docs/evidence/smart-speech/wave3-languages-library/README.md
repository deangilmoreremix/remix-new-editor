# Wave 3: languages, voice library, provider card

- languages/<slug>/: per-language run through the real window to an MP4 (result.json, export.mp4, frames, Whisper json); results-Q-<slug>.json. 40 rows pass: Whisper (language forced) at 0.7 or above, OCR letter recall of the burned-in captions at 0.5 or above.
- provider-card-a (Piper), -b (Timed), -c (Multilingual): results-P.json holds the card fields, the Last line report against ffprobe, native timing, progress, cancel, blocked-download error and retry, and the auto-pick messages.
- library/: results-R.json holds speed 0.6/1.0/1.6 on Piper (window duration equals ffprobe), download percentages, style facet counts per provider, and where the pitch slider shows.
- lang-plan.json: the plan, including the 19 languages no engine in the app can speak.
