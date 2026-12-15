Smart Speech translation to Arabic, Chinese and Japanese: real runs in headless Chromium (no WebGPU), 2026-12-15.

What ran: scripts/translate-live (Vite dev server on its own port + Playwright). The page calls the same translateLine(), the same
TRANSLATION_PROVIDERS registry, the same ml.worker.js and the same quality check (translation/quality.ts, unchanged thresholds) that the Smart
Speech "Translate" button uses. Nothing is mocked. Models come from huggingface.co (Xenova/m2m100_418M, Xenova/opus-mt-*), nothing paid.

Files
  auto-select-ar-zh-ja.json   9 runs (3 lines x ar, zh, ja), fresh browser profile, registry free to choose. Each result has: ranked providers
                              with availability and size, the download question that was asked (provider, MB), the real status stages from the
                              worker, the output, the strategy used (sentences or pieces), warnings, every model call (trace) and a
                              back-translation to English by the matching OPUS-MT *-en model (a weak, independent check, noisy on Latin names).
  chrome-builtin-probe.json   What this Chromium's own Translator / LanguageDetector did.
  opus-vs-m2m.json            Same lines through the small OPUS-MT pair model only (q8, 120 MB) in the same browser, for comparison.

How to read the results (honest summary)
  * The quality check only catches garbage (repeats, wrong script, doubled words, lost protected words or amounts). It cannot judge meaning:
    a line can pass and still be awkward. Fluency below is a human read by the person who wrote this note, not by a native speaker.
  * Arabic (M2M100): all three lines read well; one phrase in the welcome line is odd ("book today" became a clumsy imperative).
  * Chinese (M2M100): readable; the confirm line is good, the other two are understandable but stiff.
  * Japanese (M2M100): the confirm line is good. The welcome and price lines fell back to "pieces" (names and links kept, the words between them
    translated separately) and read poorly; the line carries the "may be less fluent" warning.
  * {{tokens}}, the brand "Acme Dental", the URL, "Sarah" and "$49.99" came back unchanged, or for the price the number 49.99 unchanged.
  * Every ar/zh/ja result carries "this language pair has not been read by a person": none is verified by a native speaker.
Not verified: the Chrome built-in Translator (see chrome-builtin-probe.json: the API exists, nothing could be downloaded here, the language detector is unavailable).
