# Performance (real Chromium, this container; `harness/perf.mjs`, `evidence/perf.json`)

| Measure | Result |
|---|---|
| 200 distinct 75-char layouts, cold | 103.9 ms total — **0.52 ms each** |
| Same 200, cached | 0.7 ms total — **3.5 µs each** |
| 300 `toBox` calls on one layer (per-frame use) | 1.5 ms total |

Not measured: video render time, memory, batch completion/failure rates (batch not run). AI generation requests: none are made by this code path (no network calls were added; the only blocked host seen was Remotion's licence endpoint).
