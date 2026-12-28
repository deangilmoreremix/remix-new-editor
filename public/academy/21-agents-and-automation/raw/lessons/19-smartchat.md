# Edit a Video by Chatting with an AI Agent

> Open a project in SmartChat, describe the edit you want, refine it on the timeline and export an MP4.

**Track:** AI Agents & Automation  
**Time:** ~30 minutes  
**Prerequisites:** None

## The Problem

You want a first cut done from a plain description, with a real timeline to fix the details yourself.

## The Concept

- The agent chat and the timeline work on the same project.
- The built-in agent and generation features need a provider set up in SmartChat's own Settings. Manual timeline editing does not.
- SmartChat is a separate app: it does not use your SmartVideo credits or saved keys, and its projects are not stored in your SmartVideo Library.
- It only opens on sites where a SmartChat address is set up.

## Do It

### Step 1: Open a project

Open SmartChat from Editors in the side menu. Click New Project, or open the Sample Project.

* *You should see:* The editor opens with the chat on the left and the timeline on the right.

### Step 2: Add your media

Upload your video, audio or image files in the My Media tab.

* *You should see:* Your files appear in the media pool.

### Step 3: Describe the edit

Type the change you want in the chat, or pick a starter workflow. This needs a provider set up in Settings.

* *Example:* Clean talking-head edit
* *You should see:* The agent applies the change to the open project.

### Step 4: Refine on the timeline

Review the result and adjust it with the selection, trim, slip and blade tools. Add captions, effects or transitions.

* *You should see:* The preview shows your changes.

### Step 5: Export

Press Export MP4 and keep the file.

* *You should see:* A rendered MP4.

## Launch It

- Start with a starter workflow, then refine by hand.
- Use version history to compare earlier versions.

## Exercises

- Easy: open the Sample Project and trim one clip.
- Medium: upload a clip of your own and add captions.
- Hard: ask the agent for a first cut, refine it on the timeline and export it.

---

## Reference

## What it is

SmartChat is the OpenChatCut video editor, shown inside SmartVideo. The left side is an agent chat: you describe the edit you want, or pick a starter such as Clean talking-head edit, Motion package, Long-form highlights, Product story, AI visual or Knowledge video. The agent works on the same project you see on the right, which has a media pool, a preview, and a multi-track timeline (video, audio and caption tracks) with selection, trim, slip, rate-stretch, blade and keyframe pen tools. Tabs hold My Media, Sequences, Library, Transcript, Captions and Skills. When you are done, Export MP4 renders the video. The editor runs as its own app that SmartVideo frames; it is only available on sites where a SmartChat address has been set up.

**Best for:** People who want to cut and polish a video by describing the edit in plain language and then fine-tuning on a real timeline: talking-head clean-ups, captions, highlight clips, motion titles and product stories.

## When to use it

- You want an AI agent to do the first cut and you will refine it by hand.
- You need a real multi-track timeline, not only a prompt box.
- You want captions or a transcript you can edit.
- You want to add titles, transitions and effects from a library.
- You want to connect your own coding agent to the editor through MCP.

## Key features

- Agent chat that edits the open project, with starter workflows.
- Multi-track timeline with video, audio and caption tracks.
- Editing tools: selection, trim, slip, rate stretch, blade and keyframe pen.
- Media pool with upload, sorting, filtering and favorites.
- Sequences: more than one timeline per project.
- Library of effects, transitions and templates with previews.
- Transcript tab and caption tab with caption styles.
- Skills tab for reusable agent workflows.
- Semantic search across your media.
- Version history, undo and redo, and review comments.
- Export MP4 and an export history.
- External agents (MCP): connect Claude Code, Codex or Cursor to edit the same project.
- Skins: SmartChat is the default look; other skins are in the brush menu.
- Keyboard shortcuts you can rebind.

## Modes

- **Agent-driven edit**: Describe the change in the chat and the agent applies it to the open project. Use it for: A first cut, clean-ups and repeated edits.
- **Manual timeline edit**: Use the timeline tools (selection, trim, slip, rate stretch, blade, pen) yourself. Use it for: Precise adjustments after the agent's pass.
- **External agent over MCP**: Connect your own coding agent through the plug icon; it uses the same editing tools as the built-in agent. Use it for: Working with the agent you already use.

## Every feature, one by one

### Agent chat

Type what you want in the box at the bottom of the left panel ('Describe what you want to create...') or pick a starter. The agent changes the project and you see it on the timeline.

**Why use it:** Fast first drafts and repetitive edits.

**You need:** A text request. The built-in agent needs a model provider set up in Settings.

### Timeline

Drag clips on the V (video), A (audio) and caption tracks. Choose a tool from the toolbar: selection, trim, slip, rate stretch, blade or pen. The playhead, zoom and snapping controls sit above the tracks.

**Why use it:** Precise manual control after the agent's first pass.

**You need:** Media in the project.

### My Media

Upload files, add a solid background, mark favorites, sort and filter. Drag items onto the timeline.

**Why use it:** Keep project media in one place.

**You need:** Video, audio or image files.

### Library

Browse effects, transitions and motion templates with preview thumbnails and drop them on clips.

**Why use it:** Add polish without building it yourself.

**You need:** A clip to apply them to.

### Transcript and Captions

The Transcript tab shows the spoken words; the Captions tab holds caption styles, a caption track and subtitle files (SRT).

**Why use it:** Edit by text and burn in captions.

**You need:** A clip with speech. Transcription needs a transcription provider (local or cloud) set up in Settings.

### Export

Export MP4 in the top right renders the project. The history icon lists earlier exports.

**Why use it:** Get the finished video out of the editor.

**You need:** A project with at least one clip.

### External agents (MCP)

The plug icon in the top bar shows how to connect an outside coding agent to this editor so it uses the same editing tools as the built-in agent.

**Why use it:** Use the agent you already work with.

**You need:** A running SmartChat editor and the agent's MCP setup.

## How to use it

1. Open SmartChat from Editors in the side menu.
2. Click New Project, or open the Sample Project.
3. Upload media in the My Media tab.
4. Describe the edit in the chat or pick a starter workflow.
5. Review and adjust on the timeline.
6. Add captions, effects or transitions.
7. Press Export MP4.

## Inputs

- **Media**: Files you upload into the project's media pool.
- **Agent request** (optional): A plain-language description of the edit.

## What you get

- An MP4 video
- Project files you can export and import again
- Subtitle files (SRT)

## Example workflows

### Clean up a talking-head video

1. Upload the recording in My Media.
2. Choose the Clean talking-head edit starter in the chat.
3. Review the cut on the timeline and adjust it.
4. Add captions in the Captions tab.
5. Press Export MP4.

## Use cases

### Talking-head clean-up

### Highlight clips from long videos

### Product story videos

## Limits to know about

- **Not connected yet**: On a site with no SmartChat address the page shows 'SmartChat is not available yet'. Workaround: Wait until the editor is connected to the site.

## Troubleshooting

- **The agent does not answer** Why: No model provider is set up for the built-in agent. Fix: Open the editor's Settings and add a model provider, then try again.
- **The chat says capabilities are not configured** Why: Transcription or generation providers are not set up. Fix: Add the providers listed in the message under Settings. Manual editing works without them.

## FAQ

**Is SmartChat the same as the Timeline editor?**

No. Timeline is SmartVideo's own editor. SmartChat is the OpenChatCut editor with an agent chat, shown inside SmartVideo.

**Do I need an API key?**

For the built-in agent and for generation features, yes: add providers in the editor's Settings. Manual timeline editing does not need one.

**What is the sample project?**

A small project named Sample Project that opens so you can try the timeline.

## Tips

- Start with a starter workflow, then refine by hand.
- Use the history icon to compare earlier versions.
- Rebind shortcuts from the keyboard icon.
- Keep one project per video.
- Export an MP4 before closing a long session.
- Check captions after any trim.

## Related studios

- **Timeline Editor**: Timeline is SmartVideo's own editor; SmartChat is the OpenChatCut editor with an agent chat. Move there when: When you want SmartVideo's library and its own timeline tools.
- **Animation Agent**: Animation Agent writes motion-graphics animations from a prompt; SmartChat edits existing footage. Move there when: When you need an animated graphic or title rather than a cut.
- **Director**: AI agentic editor with 48 agents that analyse and edit an existing video through chat.
- **Workbench**: Edit your generations with motion cards, sound and AI chat on a multi-track timeline.
