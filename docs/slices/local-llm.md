# Local language model for outreach text (checklist section 22)

Status: built, tested with stubs and a real model on a CPU. Not tested in a browser, and not tested on a GPU.

## What it is

An optional helper in the Outreach studio's Script tool, "Write with a model on this device". It drafts 12 kinds of text (outreach script,
teleprompter script, video intro, headline, description, call to action, email intro, outreach message, thumbnail headline, landing-page headline,
video summary, chapters) with a small language model that runs in the browser.

Rules, and where each is kept:

| Rule | Where |
| --- | --- |
| Only the prospect's approved research facts and the user's own text go into the prompt | `collectFacts` in `src/lib/outreach/localWriter.js` reuses `researchValues`, so an unapproved, expired or unpermitted fact (offer, quote) never reaches the model |
| Every number, price, name, place or claim not in those facts is shown to the user | `groundingCheck` (same file); the panel lists each item and the draft cannot be used until the user ticks "I checked the items above" |
| Never auto-send, never auto-use | `LocalWriterPanel.js`: a draft sits in a box; `applyDraft` runs only from the "Use this draft" click |
| Download: size note, progress, cancel, cache, delete | existing local-AI manager (`src/cinegen/lib/local-ai`): consent store, IndexedDB cache, progress, cancel, delete; shown in the panel |
| Low-performance fallback | `assessDevice` in `src/lib/outreach/localLlm.js` and `templateDraft` in `localWriterFallback.js`: no WebGPU, under 4 GB reported memory, no WebAssembly or no storage means the built-in templates and a plain message (no WebGPU or low memory can still "Try the model anyway") |
| No paid API, no credits | the only request is the one-time model file download from huggingface.co; generation runs in the existing local-AI worker |

## What already existed (reused)

- Deterministic text: `copySuggest.js` (headers, messages, CTAs, email), `research/personalize.js` (`SCRIPT_TEMPLATES`, `buildText`, `researchValues`).
  These are the fallback.
- Paid writer: `aiWriter.js` (MuAPI text on the user's key). Untouched and still separate.
- Local models: `src/cinegen/lib/local-ai` already had one module worker running Transformers.js 4.3.1 (Apache-2.0), an IndexedDB model cache, a per-model
  consent store, a download manager (queue, progress, cancel, delete, quota check) and a licence gate. The outreach `modelManager.js` covers Whisper only.
- No text-generation model existed. This slice adds one catalogue entry (kind `text`) and one worker request (`generate`).

## Runtime decision: Transformers.js, not WebLLM

Both read from primary sources on 2026-12-16.

| | Transformers.js (`@huggingface/transformers`) | WebLLM (`@mlc-ai/web-llm`) |
| --- | --- | --- |
| Package licence | Apache-2.0 (4.3.1 installed; 4.3.2 latest on npm) | Apache-2.0 (0.2.89 latest on npm) |
| Already in the app | Yes: installed, worker, cache, consent, manager, progress/cancel/delete all exist | No: new dependency (14.4 MB unpacked), new cache, new consent and manager code |
| Needs WebGPU | No: WebGPU when available, WebAssembly (CPU) otherwise | Yes: its README says it is "accelerated with WebGPU"; no CPU path, so a device without WebGPU cannot use it at all |
| Extra hosts | huggingface.co only (same as Whisper) | huggingface.co plus raw.githubusercontent.com for the compiled model library (`.wasm`) |
| Model for the same job | `HuggingFaceTB/SmolLM2-360M-Instruct`, ONNX in the same repo: 272.7 MB (q4f16, WebGPU) or 387.9 MB (q4, WASM) | `mlc-ai/SmolLM2-360M-Instruct-q4f16_1-MLC`: 207 MB repo, WebGPU only |
| Speed | measured on CPU only (below); WebGPU not measured | expected to be faster on a GPU; not measured here |

Decision: Transformers.js. It adds no dependency, reuses the audited download and licence path, and keeps a working (slow) path on devices without WebGPU,
which the "low-performance fallback" rule needs. WebLLM may be faster on a GPU, and I did not measure that. It could be revisited if WebGPU speed proves to matter.

## Model decision: SmolLM2 360M Instruct

Weights' licences read from the Hugging Face API (`license` tag and card) on 2026-12-16:

| Model | Licence | File sizes (ONNX) | Verdict |
| --- | --- | --- | --- |
| `HuggingFaceTB/SmolLM2-360M-Instruct` | Apache-2.0 (base `SmolLM2-360M` Apache-2.0) | q4f16 272.7 MB, q4 387.9 MB, int8 364.6 MB | chosen |
| `HuggingFaceTB/SmolLM2-135M-Instruct` | Apache-2.0 | q4f16 117.7 MB, q4 182.1 MB | not run: smaller, but the 360M already struggles with instructions |
| `Qwen/Qwen2.5-0.5B-Instruct` (ONNX in `onnx-community/...`, which declares no licence of its own) | Apache-2.0 on the base card | int8 512.1 MB, q4f16 483.0 MB | run: not better, larger |
| `Qwen/Qwen2.5-1.5B-Instruct` | Apache-2.0 on the base card | int8 1579 MB, q4f16 1222 MB | run: not usable here either, 4x the size |
| `meta-llama/Llama-3.2-1B-Instruct` | `llama3.2` community licence | | rejected: community licence with use conditions |
| `google/gemma-3-1b-it` | `gemma` terms | | rejected: use restrictions beyond a permissive licence |
| `Qwen/Qwen2.5-3B-Instruct` | `qwen-research` | | rejected: research licence |
| `microsoft/Phi-3.5-mini-instruct` | MIT | multi-GB | too large for a browser download |
| LiquidAI LFM2.5 | LFM Open License, revenue threshold | | already rejected in the catalogue |

The ONNX files live in the same repo as the Apache-2.0 card for SmolLM2, so the licence is verified on the exact repo that is downloaded (status `verified`).

### Real measurements (same prompts and facts for every model)

Machine: 4 vCPU, 16 GB, other work running at the same time, so the numbers are low and noisy. Node 22 with onnxruntime-node CPU, not a browser and not WebGPU.
Model files read from local disk (the download itself worked: 388 MB of `model_q4.onnx` and the 272.7 MB q4f16 file both came from huggingface.co here, but the
sandbox's Node `fetch` does not go through the proxy, so the test loads local copies).

| Model, file | Load | Speed | 12 drafts |
| --- | --- | --- | --- |
| SmolLM2-360M q4 (388 MB), first prompt (instruction only) | 1.4 s | 4.9 to 9.6 tokens/s | ignored the task or wrote as the prospect's business for most kinds |
| SmolLM2-360M q4, final prompt (with a worked example) | 1.3 s | 5.3 to 8.3 tokens/s, 437 tokens in 52 s | description, call to action, chapters, teleprompter, summary usable; script, intro, email intro partly invented ("done some research on your area") |
| Qwen2.5-0.5B int8 (512 MB), first prompt | 2.3 s | 5.6 tokens/s | copied the notes, wrote hashtags/placeholders, invented services |
| Qwen2.5-0.5B int8, final prompt | 2.2 s | 4.2 tokens/s | invented "free consultation", "root canal therapy", "Tampa Bay" |
| Qwen2.5-1.5B int8 (1.6 GB), first prompt | 4.7 s | 3.0 tokens/s | hashtags and emojis, wrote lists of "prospect" fields, 30 to 56 s per draft |

A larger model did not give better results in this test, and the worked example in the prompt made a bigger difference than 4x more weights. So the smallest
tested model with a clean licence is the pick. A 60-word script is about 80 tokens: roughly 10 to 20 seconds on this CPU. On a GPU it should be faster, but that is not measured.

Example, the final 360M run, with the grounding check applied (facts: Dana at Harbor Dental, family dentistry, Tampa; notes: a 60 second video and a 15 minute call):

```
cta           Book a 15 minute call
              -> Every number, name and claim in this draft matches the facts you supplied.
description   A short video I made for Harbor Dental about how family dentistry works. Pick a time for a 60 second call if it is useful.
              -> matches the facts
thumbnail     A video for Tampa Bay Family Dentistry
              -> 1 thing is not in your facts: "Bay"
intro         Hi {{firstname}}, I'm here to help you get started on your first appointment. I've already done some research on your area ...
              -> 4 things are not in your facts: "appointment", "already", "research", "everything"
chapters      0:00 Hello Harbor Dental / 0:20 Here is how a first visit video could look for new patients. / 0:45 If it helps, pick a time for a short call
              -> matches the facts (the three times are the ones in the captions; the second title is a copied caption line, not a title)
```


## Grounding check: what it catches and what it does not

Catches: digits, prices and percentages not in the facts or notes; number words ("twenty"); links and email addresses; claim phrases (best, guaranteed, proven,
free, results, "for years", "since 2010"); placeholders nothing fills ("[Insert company]", `{{discount}}`); capitalised words not in the facts (a name, place or brand);
and long ordinary words that are in neither the facts nor a short list of generic outreach words (a treatment or feature that was invented). Chapter times the model makes up are dropped.

Does not catch: an invented claim made only of short or ordinary words ("would you be available to come down and meet me"), a wrong relationship, or a false claim in
a language other than English. Title-case headlines can flag a harmless word ("Explained"). This is a safety net: the user still reads and accepts each draft.

## Not done / not verified

- Never run in a browser, in a Web Worker, or with WebGPU. The worker code path (`generate`, `loadLlm`) is untested beyond reading; the same pipeline code was run in Node, and the manager,
  generator and panel were tested with stubs.
- The download through the app's `ModelCache` was not exercised against huggingface.co (the stub-loader tests cover the manager; the sandbox proxy blocks Node `fetch`).
- Languages other than English were not tried.
- The model is also listed under Media tools > Local AI as a "writing helper", next to Whisper, CLIP and SmolVLM.
- `npm run docs:studios` was not run (it regenerates README and the two docs from the guide in `src/data/askKb/outreach.json`, which this slice changed); `npm run check:docs` will report them out of date until it is run.

## Reproduce

```
LOCAL_LLM_LIVE='HuggingFaceTB/SmolLM2-360M-Instruct|q4' LOCAL_LLM_DIR=/path/to/models/ LOCAL_LLM_OUT=/tmp/out.txt \
  npx vitest run --exclude ".claude/**" --dir src/lib/outreach/__tests__ localWriter.live
```
(model files laid out as `<dir>/HuggingFaceTB/SmolLM2-360M-Instruct/{config.json,tokenizer.json,...,onnx/model_q4.onnx}`)
