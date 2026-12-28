Timeline Editor export at the DEFAULT preset (1080p, no Draft click), real app, run tl50 (smart-speech-timeline.spec.js, SS_DRAFT unset): PASSED, 2.7 min.
Uploaded 12 s video dragged onto V1 + Piper narration "Hi Sarah, welcome to Acme Dental. Schedule your appointment today."
render 18.1 s; exported MP4 h264 1920x1080 + aac, 12.50 s; mean -26.2 dB, max -4.4 dB; Whisper-small heard the line (similarity 1); no paid inference host.
The earlier 20-minute "Rendering 0%" stalls on this preset happened on a cold dev server on a contended machine; with the server warm (warmDevServer) and nothing else running, the default preset renders in 18 s. The cause of the old stall was never isolated beyond that.
