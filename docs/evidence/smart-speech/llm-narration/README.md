# Local-model narration (SmolLM2-360M-Instruct) — evidence

What was run (all on this CPU-only machine, no WebGPU, no paid service):

1. **Real model, Node CPU** (`real-run.json`, from `narrationLlm.real.test.ts`, `SS_REAL_LLM=1`): three different videos (dental, bakery, plumber), 9 scenes.
   Load 2.5 s (cached), 1.1 s per line, about 1 GB RSS. With the final fact check **1 of 9 lines was accepted**; the other 8 were rejected for words,
   names or numbers that were not in the scene's facts ("premier", "finest", "Portland's", "24/7", made-up phone digits) and the template line stayed.
2. **Real browser, real app** (`smart-speech-extra-H-llm-narration.spec.js`, `run-log.json`): Personalization Modal, uploaded a video with on-screen text,
   Analyze video (text reader), Send to Smart Speech, From the video, "Write the lines with a small AI model". The confirmation showed "about 391 MB".
   The model ran in a WebAssembly worker: 16–22 s per line (single thread, dev server). One line was rejected by the checker ("friendly" is not in the
   facts), the others were model text marked with their template line. The customer approved, Piper spoke the lines, the app rendered and downloaded
   `llm-narration.mp4` (h264 1080x1080 + aac, 12.01 s, mean -24 dB, max -2.8 dB). Whisper-small heard the lines (similarity 1). No paid host contacted
   (`network-hosts.json`).

What this does and does not show:
- It is a cautious rewriter. Most of the time it keeps the template line. It is never the only source: every line is checked and every line is approved by the person.
- Not tested: WebGPU, other languages, videos with many scenes, the Timeline Editor (it has no analyzer, only clip titles).
- Bug found and fixed while doing this: the segment builder read `index` while scenes carry `sceneIndex`, so the "written by the model / template line" notes
  never showed; the worker was TypeScript, which the dev server does not strip (now plain `.js`, like the other Smart Speech workers).
