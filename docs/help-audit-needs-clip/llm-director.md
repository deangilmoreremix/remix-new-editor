# LLM and Director tabs: features that need a demo clip

Format: `- <area> / <control>: <outline of a 20-second recording>`. No existing clip in `src/data/timelineClips.json` shows these (`workspace-tabs` only gives a tab-level overview).

LLM tab, batch 3: five silent clips with captions were recorded (llm-composer, llm-enhance-prompt, llm-model-settings, llm-skill-builder, llm-chat-history; see docs/HELP_VIDEOS_RECORDED.md). Their outlines were removed from this list. What is left for the LLM tab:

Recorded only in part (the rest happens after a message is sent to a paid provider, so the clip stops before it and its caption says what happens next):

- llm / Chat composer: llm-composer shows the typed request, an @ element, a / clip and the Shift+Space skill picker, and stops before Send. The answer is not shown.
- llm / Enhance Prompt: llm-enhance-prompt shows a typed rough request with the Enhance Prompt button next to the model picker and stops before pressing it (with a local model chosen, because the Cloud backend has no key on the QA account, which leaves the button greyed). The rewritten text is not shown.
- llm / Model picker and backend (Settings): llm-model-settings shows the picker, Settings, Cloud and Local, the system prompt, max tokens and temperature. The CLI backends (Claude, Codex, Gemini) are not installed in the recording browser, so their tabs and model lists are not shown.
- llm / Skill Builder: llm-skill-builder shows New skill (Build with AI is only pointed at), a template copy, editing, Save and Use in chat. Blank skill, Import SKILL.md, Copy SKILL.md and Delete are not shown.
- llm / Chat history sidebar: llm-chat-history shows hiding and showing the list and New chat. The QA account has no past chats (a chat only exists after a message is sent), so reopening and deleting one are not shown and the Delete chat card stays text-only.

NOT RECORDED, the cards stay text-only. These controls only exist inside a conversation or under an assistant answer, and a conversation needs a message sent to the LLM (a paid provider call), which the recording rules forbid. Faking a chat or an answer is not done.

- llm / Work mode badge (Auto, Ask, Search, Cut, Timeline): the badge is in the top bar of an open conversation only. Needs a sent message.
- llm / Project index (assets, transcripts, clips) and Analyze entire project: the clickable index, Analyze entire project and Humanize cut are in the top bar of an open conversation only (the empty chat shows the counts as plain text). Analyze entire project also calls a provider.
- llm / Humanize cut: same top bar; it only affects cuts the assistant generates.
- llm / Editorial brief and Generate variants: the brief appears under an assistant answer; Generate variants calls the provider.
- llm / Cut plan views and Create Timeline: appear under a cut answer.
- llm / Shot list follow-up (Create storyboards, Create videos): appear under a shot list answer and send a follow-up message.

Director tab, batch 4: ten silent clips with captions were recorded (director-stages, director-start-script, director-script-assistant, director-tag-as, director-breakdown-cards, director-scene-coverage, director-import-json, director-look-bible, director-setup, director-llm-picker; see docs/HELP_VIDEOS_RECORDED.md). Their outlines were removed from this list. Director sends its script to a paid LLM from Run breakdown, the script assistant, Draft it / Brainstorm first, Shotlist, Apply notes and Rewrite with LLM, generates media from Generate and Generate frames, and its Auto-sync runs the breakdown and shotlist by itself after a script edit. None of those was pressed. What is left for the Director tab:

Recorded only in part (the clip stops before the step that calls a provider, and its caption says what happens next):

- director / Stage tabs and Auto-sync: director-stages clicks through Script, Breakdown, Shotlist, Storyboard and Generate and points at Auto-sync. The later stages are shown empty (they only fill after a breakdown and shotlist), and Auto-sync is shown switched off and not toggled: turning it on with a script in the editor would re-run the breakdown and shotlist with the LLM.
- director / Start your script (New Screenplay, New Beat Sheet, Upload, idea box): director-start-script shows the three start cards (Upload is only pointed at), the idea box with its chips, Send moving to the Draft it / Brainstorm first choice (neither is pressed), Back, and a New Beat Sheet with a beat filled in. The assistant's draft is not shown.
- director / Script assistant and Accept/Decline edits: director-script-assistant shows selecting lines for the assistant, clearing the selection and typing a request, and stops before sending. The answer, the diff and Accept / Decline on its changes are not shown (they need a reply from the LLM), so the Accept and Decline cards stay text-only.
- director / Run breakdown and Tag as: director-tag-as points at Run breakdown (not pressed) and tags a prop and a character by hand with Tag as. The LLM breakdown result is not shown.
- director / Breakdown asset cards (Assign to existing, Create new element, Generate ref): director-breakdown-cards links a character card to a library element, opens the element window from a prop card and cancels it before its reference-building step, and points at Add ref. Generate ref is not shown (it appears once a card has a picture, and making a picture is a generation).
- director / Shotlist show, Shotlist scene, Redo and Reset: director-scene-coverage only points at Shotlist show and Shotlist scene. No clips or shots exist without them, so the clip, shot, Redo and Reset cards stay text-only.
- director / Import Claude JSON: director-import-json opens the window, copies the prompt (to the clipboard only) and shows the paste box and the import check. No JSON is pasted, because it would be an invented answer, so a valid import check and the Import button are not shown.
- director / Shot editing (coverage, camera move, Life slider): director-scene-coverage shows the scene-wide coverage chips, line of action, camera move and Life slider. The per-shot controls (shot-size grammar chips, Match size across scene, per-shot camera) only exist on shot cards from a shotlist and are text-only.
- director / Look bible (genre, film references, mood board, Rewrite with LLM): director-look-bible picks a genre, adds a film and a mood-board still and edits the notes. Rewrite with LLM is only pointed at. The still is uploaded to the account's storage while recording and removed afterwards.
- director / Director LLM picker: director-llm-picker opens the picker. This account only gets OpenAI (greyed out, no key), because the CLI models are not installed in the recording browser, so choosing a model is not shown.

Setup drawer (clip length, aspect, resolution, Generate audio) is fully covered by director-setup and has no entry left.

NOT RECORDED, the cards stay text-only. Each one needs something the QA account cannot have without a paid generation or an LLM answer, and faking one is not done:

- director / Director's notes (Apply notes with LLM): the notes box sits on a scene's clips and shot cards, which only exist after a shotlist; Apply notes calls the LLM.
- director / Generate (Generate, Queued, Scene, takes, hero take, delete take): the Generate stage shows "Select a clip in the rail" until a shotlist and takes exist; generating spends credits. There are no takes to play, set as hero or delete.
- director / Set as frame, saved framings and Whole scene scope: need a generated take to pause.
- director / Storyboard (Generate frames, shot prompt panel, Reset prompt, full-screen viewer): the stage reads "Shotlist first, then see the film" until shots exist (shown for a second in director-stages); frames are generated images.
