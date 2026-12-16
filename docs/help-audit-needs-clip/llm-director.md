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

- director / Stage tabs and Auto-sync: click Script, Breakdown, Shotlist, Storyboard, Generate, and toggle Auto-sync.
- director / Start your script (New Screenplay, New Beat Sheet, Upload, idea box): show each start option and the Draft it / Brainstorm first choice.
- director / Script assistant and Accept/Decline edits: ask the chat for a change, show the diff, accept one change and decline another.
- director / Run breakdown and Tag as: run a breakdown, then select words in the script and tag them as a prop.
- director / Breakdown asset cards (Assign to existing, Create new element, Generate ref): link a character to an element and create one from another card.
- director / Shotlist show, Shotlist scene, Redo and Reset: shotlist a show, redo one clip and one shot, reset a shot.
- director / Import Claude JSON: copy the prompt, paste a JSON, read the import check, import it.
- director / Director's notes (Apply notes with LLM): type a note about S2, apply it, then Reset to original.
- director / Shot editing (grammar chips, camera move, Life slider, coverage, Match size across scene): change a shot size, pick a camera move, press Use this size for every shot of that size.
- director / Generate (Generate, Queued, Scene, takes, hero take, delete take): queue clips, generate, play a take, double-click to set hero, delete one.
- director / Set as frame, saved framings and Whole scene scope: pause a take, press Set as frame, apply a saved framing to another shot.
- director / Storyboard (Generate frames, shot prompt panel, Reset prompt, full-screen viewer): generate frames, open a prompt, edit it, step through with Previous and Next.
- director / Look bible (genre, film references, mood board, Rewrite with LLM): pick a genre, add a film and a still, rewrite the notes.
- director / Setup drawer (clip length, aspect, resolution, Generate audio): open Setup and change each option.
- director / Director LLM picker: open the picker and choose the model.
