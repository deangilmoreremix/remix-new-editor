# Audio Studio Model Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Audio Studio picks models with the same split-pane picker as Image and Video, grouped by audio type.

**Architecture:** `mountTemplateModelSelector` accepts caller-supplied entries and tabs. A small new module turns `audioModels` into those entries. `AudioStudio.js` swaps its always-open list for a trigger button.

**Tech Stack:** Vanilla JS, Tailwind classes, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-26-audio-model-picker-design.md`

## Global Constraints
- Tabs, exactly: `All, Speech, Music, SFX, Clone, Edit`; counts 8 / 5 / 3 / 2 / 6 (24 total).
- Do not copy the picker; Cinema Studio behaves as before when the new options are absent.
- Keep `data-help="model"` and `data-tour="model"` on the wrapper.
- `npm run lint` (includes `check:docs`) and `npm run build` pass before any PR; PRs target `develop`.

## Review Focus
1. Re-picking the current model must not reset its form settings (Task 3).
2. Leaving the studio with the picker open must not leave it on screen (Task 3).
3. Typing `"` or `<` in search must stay as typed (Task 1).
4. A model added later with no type still appears under All (Task 2).
5. A saved model from a previous visit shows on the button and is checked (Task 3).

---

### Task 1: Shared picker accepts custom entries

**Files:**
- Modify: `src/lib/modelSelectorUI.js` (`mountTemplateModelSelector`)
- Create: `src/test/model-picker-custom-entries.test.js`

**Interfaces:**
- Produces: options `entries?: Entry[]` and `tabs?: {id: string, label: string}[]`.
  `Entry = {id, name, type: string|null, family: {provider, provider_name}, variantIds: Set<string>, searchText: string, variantsByMode: {}}`.
  With `entries`, the tabs are All plus `tabs` (filtering on `entry.type === tab.id`), and `selectedModelId` / `refresh(id)` resolve against `entries`.

- [ ] **Step 1: Write failing tests** (jsdom; two entries, types `speech` and `music`, `selectedModelId` = the music one)
  - `shows All plus the given tabs`: `[data-category]` ids equal `['all','speech','music']`.
  - `filters by tab`: after clicking `[data-category="speech"]`, only the speech `[data-entry-id]` remains.
  - `marks the selected entry`: its button has `aria-pressed="true"`.
  - `reports the picked entry`: clicking an entry calls `onSelectModel` with that entry object.
  - `keeps quotes and angle brackets in search`: set input value `a"<b`, dispatch `input`; the re-rendered input's `value === 'a"<b'` and `panel.querySelector('b')` is null.
- [ ] **Step 2:** `npx vitest run src/test/model-picker-custom-entries.test.js` — expect FAIL.
- [ ] **Step 3:** Implement the two options; HTML-escape the search value in `render()`. Skip the image/video catalog lookups when `entries` is given.
- [ ] **Step 4:** Rerun, plus `npx vitest run src/test/sidebar-router-fixes.test.js` — expect PASS.
- [ ] **Step 5:** Commit `feat: let the shared model picker take custom entries`.

### Task 2: Audio picker entries

**Files:**
- Create: `src/lib/audioModelPicker.js`, `src/test/audio-model-picker.test.js`
- Modify: `src/lib/modelSelectorUI.js` (`PROVIDER_LOGOS`, `getProviderStyle`), `src/lib/models.js` ("Geneate" → "Generate")

**Interfaces:**
- Consumes: the `Entry` shape from Task 1.
- Produces: `AUDIO_TABS` (ids `speech, music, sfx, clone, edit`) and `audioPickerEntries(models): Entry[]`.

- [ ] **Step 1: Write failing tests**
  - `every audio model has a type`: no entry of `audioPickerEntries(audioModels)` has `type === null`.
  - `group sizes`: counts by type are `{speech: 8, music: 5, sfx: 3, clone: 2, edit: 6}`.
  - `unknown model still listed`: `audioPickerEntries([{id:'x-new', name:'X'}])` returns one entry with `type: null`.
  - `providers`: ids starting `minimax`→`minimax`, `suno`→`suno`, `lyria`/`gemini`→`google`, `elevenlabs`→`elevenlabs`, `fish`→`fishaudio`, `flux`→`blackforest`, `mmaudio`→`mmaudio`; each has a readable `provider_name`.
- [ ] **Step 2:** `npx vitest run src/test/audio-model-picker.test.js` — expect FAIL.
- [ ] **Step 3:** Implement with an explicit id→type map following the spec's Grouping. Keep it out of `models.js`. `searchText` is lower-case name, id and provider name. Give `elevenlabs`, `fishaudio`, `mmaudio` initials `11`, `FA`, `MM`.
- [ ] **Step 4:** Rerun — expect PASS.
- [ ] **Step 5:** Commit `feat: group audio models by type and provider`.

### Task 3: Use the picker in Audio Studio

**Files:**
- Modify: `src/components/AudioStudio.js` (the "Model selector" block and the `mountModelSelector` import)
- Modify: `src/test/audio-studio-fixes.test.js`
- Modify: `src/data/askKb/audio.json`, then regenerate docs

**Interfaces:**
- Consumes: `mountTemplateModelSelector({anchor, selectedModelId, entries, tabs, onSelectModel, onClose})` → `{open, close, cleanup, panel}`; `audioPickerEntries`, `AUDIO_TABS`.

- [ ] **Step 1: Write failing tests**
  - `model list is closed on load`: a button `[data-audio-model-trigger]` shows the model name; no `.model-picker-panel` in `document.body`.
  - `trigger toggles the picker`: first click adds the panel; second click removes it (after 200 ms fake timers).
  - `picking a model updates the button`.
  - `re-picking the current model keeps settings`: change a form control, pick the same model, value unchanged.
  - `restores the saved model`: persisted `selectedModelId` shows on the button and is `aria-pressed` in the panel.
  - `leaving the studio removes the picker`: open, remove the studio element, dispatch `hashchange`; no panel remains.
- [ ] **Step 2:** `npx vitest run src/test/audio-studio-fixes.test.js` — expect FAIL.
- [ ] **Step 3:** Replace `refreshModelSelector`, `selectedProvider` and `searchQuery` with the trigger (name plus chevron, `aria-haspopup="dialog"`, `aria-expanded`). Map the picked entry back to `audioModels` by `id`; return early if it is already selected. Call `cleanup()` on `hashchange` when the studio is disconnected, then remove that listener.
- [ ] **Step 4:** Rerun — expect PASS.
- [ ] **Step 5:** Update the model step in `audio.json` (button, tabs, provider rail, search); run `npm run docs:studios`.
- [ ] **Step 6:** `npm run lint` and `npm run build` — expect both to succeed.
- [ ] **Step 7:** In a browser at `#/audio`, screenshot the picker open at desktop and phone width, and check Cinema Studio's picker.
- [ ] **Step 8:** Commit `feat: use the shared model picker in Audio Studio`.
