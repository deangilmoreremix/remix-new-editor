# Narration for the SmartVidDownloader guide reel

Voice: ElevenLabs "Professor Helen - Warm Educator" (`XwcbH4o4p2npvyrDrLFX`), model `eleven_v4`, one take per line. Each line starts at its caption (`steps.json` from `record-demo.cjs`), minus 0.3 s, and never overlaps the line before it.

| Caption starts | Line |
|---|---|
| 2.9 s (placed at 2.2 s) | Paste a link to any video, audio file or playlist. |
| 6.5 s | The download starts right away, and shows up in your history. |
| 11.1 s | Open it, and the speech becomes a transcript, with each speaker told apart. |
| 18.5 s | Search the transcript to find exactly what was said. |
| 24.7 s | Give each speaker a name, so it reads like a conversation. |
| 29.8 s | Summary, mind map and FAQ tools sit right beside the transcript. |
| 34.6 s | Subscribe to a channel or feed, and new videos can arrive on their own. |
| 43.9 s | Choose your formats, quality and theme in Settings. |
| 49.3 s | Download. Transcribe. Search. |

Mix: `python3 narrate-mux.py <silent.mp4> <out.mp4> '[["1.mp3",2.9,2.2],["2.mp3",6.5,null],...]'` (file, caption start, optional forced start). It delays each clip, mixes them, normalises loudness (-18 LUFS) and copies the video stream untouched.
