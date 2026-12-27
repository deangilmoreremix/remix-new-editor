# Recorded on production (analytics, publish, leads, alerts)

These 12 clips were recorded on smartvid.app as the QA account with sample data (a published test video "Help Video Demo", 3 sample leads at example.com, 3 sample contacts), then cleaned up. Recorder: `tests/e2e/help-videos/` (see its README.md and STEPS.md). Narration: `tests/e2e/help-videos/narration.json`. Clips: `public/timeline-demo/<id>.mp4`, listed in `src/data/timelineClips.json`.

- analytics-views: the four views (Analytics, Audience, Retarget, Alerts), ending on Create follow-up (not pressed).
- analytics-overview: what each tile means and the period buttons.
- analytics-engagement: the retention curve, dips, forms and buttons, and the list of most engaged sections.
- analytics-heatmaps: the four heatmap types, device and button filters, CSV export; Print report is only pointed at.
- analytics-demo-videos: opening a demo, removing the demo videos and bringing them back.
- publish-share-leads (partial): publish state, copy link, custom link, tracked link with a campaign, QR end card. The custom domain field is not on the QA account's screen, so it is not shown or narrated.
- publish-social: source, shape filter, the Publish to Social window (nothing posted).
- publish-contacts: CSV import, source filter, search, download.
- publish-email (partial): the four steps are pointed at. The QA account has no MailerLite key, so connecting and adding contacts are not shown.
- leads-table (partial): totals, filters, score sort, search, status, tag, note, CSV and Excel. Merge repeat sign-ups is not shown (the sample has no repeat sign-ups).
- personal-links: create a link per contact, copy, edit, new address, turn off.
- alert-preferences (partial): alert and push per type, quiet hours, thresholds, digest, Save. Push stays off in a headless browser, so the test notification is only explained.

Still without a clip, so those help cards link to the closest older clip or to none: custom domain, MailerLite connect and send, merge repeat sign-ups, Send test notification, and the other areas below.

# Batch 2: silent clips (elements, export, settings, workspace, home)

These 13 clips were recorded on smartvid.app as the QA account, SILENT (no voice-over, no audio track), each step with an on-screen caption held about 60 ms per character and at least 2.5 s (`tests/e2e/help-videos/hold.mjs`). Recorder: `tests/e2e/help-videos/record2.mjs` (set up by `setup2.mjs`, undone by `cleanup2.mjs`); captions: `tests/e2e/help-videos/captions.json`; publish with `SILENT=1 TIMELINE_DEMO_DIR=<dir>/out2 node scripts/timeline-demo/publish-clips.mjs`. Clips run about 17 to 66 s because of the caption hold times. The project is browser-local, so a demo project was made in the recorder's own browser and the only things left in the account's storage were uploads, which cleanup2 removed.

- elements-new-element, elements-folders, elements-web-kinds: complete.
- elements-llm-write (partial): stops before Send. elements-casting-setup (partial): stops before Generate. elements-continuity-looks (partial): scripted look created and made default; no references built. elements-voice (partial): direction, sample line, language; Design voices is disabled and is only pointed at.
- export-format-fit-bitrate: format, picture fit, bitrate and a custom Mbps value; Render is not pressed. export-fcpxml: downloads the .fcpxml file.
- settings-api-keys: empty key fields only. settings-project-defaults: values changed, then put back.
- workspace-menu-recovery: a real Recover banner after a closed tab, the page menu on a narrow window, the Skill builder window.
- home-published-import-export (partial): project grid and the Published & analytics view; Import and Export are greyed out there.

Not recorded (card stays text-only): Check the finished export, because it needs a real render.

# Batch 3: silent clips (LLM tab)

These 5 clips were recorded on smartvid.app as the QA account, SILENT (no audio track), captions held about 60 ms per character and at least 2.5 s, by the same recorder (`tests/e2e/help-videos/record2.mjs`, `OUT_NAME=out3`). Nothing was sent to the LLM: Send, Enhance Prompt, Build with AI and Analyze entire project are only pointed at or not shown. Chats and skills of this tab live in the browser, not on the account.

- llm-composer (partial): typed request, @ element, / clip, Shift+Space skill, stops before Send. llm-enhance-prompt (partial): typed rough request, stops before Enhance Prompt (local model chosen so the button is active).
- llm-model-settings (partial): model picker, Cloud and Local, system prompt, max tokens, temperature. The CLI backends are not installed in the recording browser.
- llm-skill-builder (partial): New skill form (Build with AI only pointed at), template copy, edit, Save, Use in chat.
- llm-chat-history (partial): hide and show the list, New chat. The account has no past chats, so reopening and deleting are not shown.

Not recorded (the cards stay text-only, they need a sent message): Work mode badge, Project index and Analyze entire project, Humanize cut, Editorial brief and Generate variants, Cut plan views and Create Timeline, Shot list follow-up buttons, Delete chat.

# Batch 4: silent clips (Director tab)

These 10 clips were recorded on smartvid.app as the QA account, SILENT (no audio track), captions held about 60 ms per character and at least 2.5 s, by the same recorder (`tests/e2e/help-videos/record2.mjs`, `OUT_NAME=out4`). Nothing was sent to an LLM and nothing was generated: Run breakdown, Script assistant send, Draft it, Brainstorm, Shotlist, Generate, Generate frames, Rewrite with LLM, Generate ref and the Import button are only pointed at. The recorder blocks (and would print `BLOCKED` for) any `/functions/v1/` or LLM request during a Director chapter; none was blocked. Auto-sync is switched off first, because it would start a breakdown 2.5 s after a script edit. The sample script is four local lines in the app's own editor and lives in the browser-local demo project, not on the account.

- director-stages (partial): stage tabs and Auto-sync shown off; later stages are empty.
- director-start-script (partial): screenplay, beat sheet and idea box; stops before Draft it and Brainstorm; Upload only pointed at.
- director-script-assistant (partial): line selection, typed request, stops before send; Accept and Decline need an answer and are text-only.
- director-tag-as (partial): Tag as on a selected word, kind filter; Run breakdown only pointed at.
- director-breakdown-cards (partial): assigning an element to a card, Create new element window opened then cancelled; Generate ref not shown.
- director-scene-coverage (partial): coverage, line of action, camera move and Life; shotlist buttons only pointed at; grammar chips and Match size are text-only.
- director-import-json (partial): dialog, Copy Claude prompt (clipboard only), empty-import check; nothing pasted.
- director-look-bible (partial): genre, film reference chip, mood still (uploaded, then removed by cleanup2), notes; Rewrite with LLM only pointed at.
- director-setup: complete (duration, aspect, resolution, audio switch).
- director-llm-picker (partial): picker open; only OpenAI is greyed out.

Not recorded (cards stay text-only, they need a generation): Director's notes, Generate, Set as frame, Storyboard viewer.

# Batch 5: silent clips (Edit tab, Spaces)

These 12 clips were recorded on smartvid.app as the QA account, SILENT (no audio track), 1280x720 H.264, captions held about 60 ms per character and at least 2.5 s, by the same recorder (`tests/e2e/help-videos/record2.mjs`, `OUT_NAME=out5`). Nothing was generated or sent to a provider or third party, and nothing was downloaded except local caption exports (the captions chapter presses the .srt and .vtt export buttons, which save files in the browser): Preview, Auto and a click on the frame in the mask tool, Add translation, Follow subject's Start tracking, Download for local AI models, Install from file or URL, Run Model and render are only pointed at or not pressed. A guard blocks (and prints `BLOCKED` for) any `/functions/v1/` or LLM/generation request in `edit-`, `spaces-`, `sets-` and `assistant-` chapters; none was blocked. Edit clips use a small mp3 (cut from the demo video) added through the Add video button, which is deleted again by `cleanup2.mjs`, a three-cue .srt and a DejaVu font file; everything else is the browser-local "Help Clips Demo" project. The captions clip is 76 s because it walks the whole Captions section, and several others run 40-55 s.

- edit-media-pool (partial): search, sort by Name and Type, new folder, rename, Move to folder, open a folder and go up, right-click menu with the on-device Transcribe option (only pointed at). View Transcription is not shown (the demo transcripts have no text).
- edit-sync-audio: right-click, Sync Audio, pick the audio, waveform match, nudge and reset, Replace or Keep (muted), Apply.
- edit-batch-sync: select a video and an audio file, Create Timeline with Synced Audio, name, create.
- edit-mask-tool (partial): backend choice, text prompt typed, Add and Remove, cutoff, edge blur and edge feather, Src and Mask views. The object list, Accept and a real mask are text-only because they need a model run.
- edit-clip-properties: speed, opacity, fade, position/scale/rotation, fit, background fill, crop, keyframe and Clear keys, volume.
- edit-transitions-zoom (partial): transition picked, length, added; zoom shape, amount, focus; Follow subject window opened and a box drawn, then closed. Start tracking is not shown: on production it fails with a canvas "tainted by cross-origin data" error (see below).
- edit-captions (partial): import .srt, cues, style, translation (not pressed), save look, import font, export .srt/.vtt/.txt.
- edit-multicam (partial): second camera, select, length, group, switch camera, ungroup (keep cut). Cut to this camera is not in the clip (after a cut the cameras no longer overlap, so group would not be offered).
- edit-packs-health (partial): Effects library > Extensions (file and URL fields, nothing installed), Media tools > Media health (Check media, Relink missing), Local AI model list (Download not pressed, delete is text-only).
- edit-track-controls: rename and colour a track, track height, timeline zoom, In and Out, Loop, Clear, Delete Empty Tracks.
- edit-overlay-settings: Library > Headlines, add an overlay, start and end, reset position, extend to end of video, delete.
- spaces-sidebar-workflows (partial): new space, rename (double-click), Models panel and search, click a model to place a node (not run), save as workflow, right-click Load into New Space, close panel. Find nodes and the Studio and Sets views are not shown.

Not recorded (cards stay text-only): the rest of Spaces (Studio composer, references and frames, clip viewer, clip grid, Canvas Run Model, Segment and Track, Voice node, Storyboarder and Shot board, all need a generation; the Spaces "Settings window" with the Provider switch is not reachable in the live app, the settings button opens the app settings page already shown by settings-api-keys), all four Sets items (Import scan needs a scan file and the app provides no sample), and the Assistant Voice Director (opening it starts a provider voice session).

Possible app bug seen while recording: Follow subject > Start tracking on a clip uploaded to storage fails with "Failed to execute 'getImageData' on 'CanvasRenderingContext2D': The canvas has been tainted by cross-origin data."

# Batch 6: silent clip (Spaces music nodes)

This clip was recorded on smartvid.app as the QA account, SILENT (no audio track), 1920x1080 source, captions held about 60 ms per character and at least 2.5 s, by the same recorder (`tests/e2e/help-videos/record2.mjs`, `OUT_NAME=out6`, chapter `spaces-music-composition`). Nothing was generated or sent: the guard that aborts any `/functions/v1/` or provider request printed no `BLOCKED` line.

- spaces-music-composition: Space bar on the canvas opens the node palette; Music Prompt node (genre, mood, style, tempo, direction; Write music direction is only pointed at, never pressed); Composition Plan node (global and excluded styles, section styles and length, add two sections, remove one). The Music prompt result box and the section name and lyrics fields are not shown (the result only appears after Write music direction).

The Spaces Find nodes search no longer exists in the app (the toolbar that mounted it was not carried into the sidebar), so its three help cards and the unused `ToolbarStrip` and `SearchPanel` components were removed.

# Batch 7: silent clips (Skill builder, Multicam)

These 2 clips were recorded on smartvid.app as the QA account, SILENT (no audio track), 1920x1080 source, captions held about 60 ms per character and at least 2.5 s, by the same recorder (`tests/e2e/help-videos/record2.mjs`, `OUT_NAME=out7`, chapters `llm-skill-builder-more` and `edit-multicam-cut`). Nothing was generated or sent: the guard that aborts any `/functions/v1/` or provider request printed no `BLOCKED` line. Copy SKILL.md only fills the clipboard. Import SKILL.md asks for pasted text in the browser's own paste box (a native dialog, which does not show in the recording); the recorder answers it with a short local SKILL.md, and the clip's caption says so. The skills live in the browser-local copy, not on the account.

- llm-skill-builder-more: New skill, Blank skill, name and describe it and Save, Copy SKILL.md, Import SKILL.md (the recorder checks the imported skill appears in the list), then the imported custom skill is selected and Delete removes it (the recorder checks it is gone). The recorder answers only the browser paste box and dismisses any other dialog.
- edit-multicam-cut: two overlapping cameras, select one, Length, Cut to this camera (the other camera is removed for that stretch; the Multicam section then disappears because the cameras no longer overlap).

Checked and NOT recordable without spend or something the app does not offer (cards stay text-only):

- Settings / API keys: typing into the key fields would mean typing a key (an invented one is not done, a real one is not available); the fields stay shown empty by settings-api-keys.
- Spaces Find nodes search: no longer exists in the app; its help cards and unused components were removed (see batch 6 note).
- Edit / Plugin packs: Install from file or URL downloads and installs; only the empty fields are shown (edit-packs-health).
- Edit / Media health Relink with a real missing file: needs a media file removed from storage or the browser, which the recording rules for the QA account do not allow.
- Edit / Local AI models: Download and delete a model fetch or remove a model on this machine.
- Edit / Captions Add translation: sends the lines to a provider.
- Edit / Media pool View Transcription and Mask tool object list: need a transcript or a model run.
- Home / Published & analytics and Import/Export: the QA account's Home has no cloud project card, so Import and Export stay greyed out.
- Elements, Export and Settings partials (LLM write, Generate, voice design, opening an exported FCPXML elsewhere, a real render): each needs a model run, a generation, a render or another program.

