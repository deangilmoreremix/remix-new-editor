# Videos still to record: Spaces, Sets, Assistant voice, Edit

One bullet per feature. Hover cards for these controls exist but have no demo clip (or only a partial one, noted). Batch 5 recorded the Edit tab and the Spaces sidebar (see docs/HELP_VIDEOS_RECORDED.md).

- Spaces / Studio composer: type a prompt, pick Image or Video, choose a model and settings, set Versions, press Generate and watch the result land in the feed. Needs a generation.
- Spaces / Studio references and frames: switch Video guidance between Frames, References and Edit video; attach a start frame and an element, then generate. Needs a generation.
- Spaces / Studio clip viewer: open a result, scrub, change speed, add a comment, set a status, use Extend, Extract last frame and Recreate. Needs a generated result.
- Spaces / Studio clip grid and selection bar: like and select several clips, set a status, download and open one in Canvas. Needs generated clips.
- Spaces / Settings window: paste a provider key, switch Provider between fal.ai and kie.ai, change the transcription engine and the vision job limit. Not reachable in the live app (the gear opens the app settings page, covered by settings-api-keys).
- Spaces / Canvas nodes: connect a prompt, press Run Model, step through versions, compare and open fullscreen. Adding a node is in spaces-sidebar-workflows; Run Model needs a spend.
- Spaces / Segment and Track (SAM masking): click and box prompts, Add and Remove, refinement sliders, Accept Selected and Accept All Layers. Needs a model run.
- Spaces / Voice node (ElevenLabs): switch Speech and Sound effects, design a voice, pick a preview, generate, and use the prompt enhancer. Needs a spend.
- Spaces / Storyboarder and Shot board nodes: plan shots, flip a card to edit camera and dialogue, generate videos and import to the timeline. Needs a generation.
- Spaces / Sidebar, Workflows and Search panels (partial): the Find nodes search is not shown: its panel (`SearchPanel` in `src/cinegen/components/create/toolbar/`) is only mounted by `ToolbarStrip`, which nothing renders any more (the toolbar moved to the sidebar), so it cannot be opened in the live app.
- Sets / Import a scan and look around: import a scan, switch Look, Pan and Orbit, set the lens and sensor. Needs a scan file; the app has no sample.
- Sets / Floor and stand-ins: auto-detect the floor, calibrate room scale, add a stand-in and move, rotate and resize it. Needs a scan.
- Sets / Send angle: pick Studio or Spaces canvas, choose Current view or Scene references, add direction and send. Needs a scan and sends a request.
- Sets / Shape Shot: pick a set, frame the shot and attach it as a reference. Needs a scan.
- Assistant / Voice Director: open the voice conversation, change the voice, mute and end it. Opening it starts a provider voice session.
- Edit / Media pool (partial): View Transcription needs a finished transcript.
- Edit / Mask tool (partial): the object list, Accept and a real mask need a model run.
- Edit / Transitions and zoom (partial): Follow subject > Start tracking and Apply (fails on production, see HELP_VIDEOS_RECORDED.md).
- Edit / Captions (partial): Add translation sends the lines out and was not pressed.
- Edit / Multicam (partial): Cut to this camera is not shown.
- Edit / Plugin packs, media health and local AI models (partial): an actual install, Relink with a real missing file, and download or delete of a local model were not done.
