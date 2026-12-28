# Edit an Existing Video by Chatting with 48 AI Agents

> Run summaries, subtitles, dubs, shorts and quick fixes on a video you already have, and turn one long recording into several deliverables.

**Track:** AI Agents & Automation  
**Time:** ~35 minutes  
**Prerequisites:** None

## The Problem

A coach sends a 40 minute webinar and wants captions, a Spanish version and vertical clips for Reels. Cutting it by hand takes a day. You need to analyse it and pull clips and subtitles without a manual editor.

## The Concept

- Director is an AI chat with 48 agents in ten categories, from Analysis and Search to Social; you click a card or type a request.
- A video must be loaded: open Director from the Render studio, since there is no upload control.
- Most agents run as jobs on your own VideoDB and OpenAI keys and an active plan, with a 10 minute limit.
- Commands match keywords like summarize, subtitle, dub, highlight, shorts, color or stabilize; no match gives suggestion chips.
- Dub Video always sends 'dub to Spanish', and speed defaults to 1.5 unless you write 'speed 2'.

## Do It

### Step 1: Open Director from the Render studio

Director has no upload control and reads the video from the page link. Pick the webinar in Render, open Director from there, and confirm your VideoDB and OpenAI keys are saved in Settings.

* *You should see:* The AI AGENTS panel shows its cards and no 'No video loaded' notice appears.

### Step 2: Summarize and detect scenes first

Click the Summarize Quick Action, then Detect Scenes. Understanding a 40 minute video first tells you where the good moments are before you cut anything.

* *Example:* Summarize this video
* *You should see:* The RESULT panel shows a summary and a scene count.

### Step 3: Extract highlights and create shorts

Click Extract Highlights, then Create Shorts. Play every clip in RESULT and reject any that starts mid-sentence before you download.

* *You should see:* RESULT lists a count of shorts with playable clips and a Download link.

### Step 4: Add subtitles and check the SRT

Click Add Subtitles and watch the PROCESSING panel. Download the SRT and spot-check names and product terms, since AI captions can misspell them.

* *You should see:* The SRT downloads and the sample lines match what is said.

### Step 5: Dub into another language

The Dub Video action always sends 'dub to Spanish', so type your own command in the box to pick a language. Play the dubbed video before you deliver it.

* *Example:* dub to French
* *You should see:* PROCESSING shows steps from extract audio to mix and a dubbed video plays.

### Step 6: Cancel, clear and return to Render

Click Cancel in the header if you picked the wrong agent, and Clear Chat to wipe the browser-saved history. Use the back arrow to return to Render with your video for export.

* *You should see:* Cancel shows 'Job cancelled' and the back arrow reopens Render.

## Launch It

- Sell repurposing packages: summary, SRT, dubbed version and vertical clips from one long recording.
- Review all AI output before delivery and tell the client what was machine generated.
- Offer a retainer for weekly recorders: you run the same agents on each new recording.

## Exercises

- Easy: Run Summarize and Detect Scenes on a loaded video. Success: you can describe its structure from the RESULT panel.
- Medium: Run Add Subtitles and Create Shorts. Success: you fixed or confirmed five SRT lines and one clip starts cleanly.
- Hard: Deliver a summary, SRT, 'dub to French' version and two shorts from one video. Success: all play and you note one thing you verified.

---

## Reference

## What it is

Director (also labeled DIRECTOR - AI Agentic Editor - REASONING ENGINE on the page) works on a video you already have. You open it with a video loaded, normally by going to Director from the Render studio. Then you click one of the 48 agent cards, click a Quick Action, or type a command such as 'Summarize this video'.

Director matches your words to an agent. It shows processing steps and a progress bar, and returns a result in the RESULT panel. The result can be a summary, highlights, scenes, subtitles, a dubbed or processed video, a timeline and so on.

Most agents run as jobs on the backend using VideoDB and OpenAI keys. A few agents use FFmpeg-based actions. These are B-roll, shorts, color correction, upscaling, stabilization, speed and reverse. You need your own VideoDB and OpenAI keys saved in Settings, and an active plan.

**Best for:** People who already have a video and want AI help understanding, cutting, captioning, translating or enhancing it, rather than generating new footage from scratch.

## When to use it

- You want a summary, scene list or highlights of an existing video.
- You want subtitles or an SRT file for a video.
- You want to dub or translate a video into another language.
- You want short vertical clips for TikTok, Reels or Shorts cut from a longer video.
- You want to find moments by what is said (keyword search) or what is seen (visual search).
- You want quick fixes: color correction, stabilization, speed change, reverse or upscale.
- You want a voiceover, a meme, a trailer narration or other creative remix built on your video.

## Key features

- 48 AI agents in ten categories: Analysis, Search, Extract, Translate, Accessibility, Enhance, Audio, Edit, Create and Social.
- AI CHAT with a command box: type a request and Director picks the matching agent by keywords.
- AI AGENTS panel with a category filter (All Categories plus each category).
- QUICK ACTIONS: Summarize, Extract Highlights, Detect Scenes, Add Subtitles, Dub Video, Add B-Roll, Browse B-Roll from Pexels, Voiceover, Create Shorts, Color Correction, Stabilize.
- Live PROCESSING panel with step names and a Progress percentage bar, plus a Cancel button.
- ACTIVE AGENTS list and RECENT ACTIONS history in the left panel.
- RESULT panel that shows summaries, counts, playable video or audio, and a Download link.
- Inline mini-forms for agents that need extra input (for example voice text, two video URLs or a collection id).
- Chat history is remembered in your browser; Clear Chat resets it.
- Automatic retry for network errors, 429 and 5xx responses (up to 3 attempts).
- All 48 agents named by category: Analysis, Search, Extract, Translate, Accessibility, Enhance, Audio, Edit, Create, Social.
- Video preview player for the video opened from the Render studio.
- ACTIVE AGENTS shows the running agent; RECENT ACTIONS lists the last 10 commands and re-fills the command box when clicked.
- Suggestion chips and keyword hints appear when a command matches no agent.

## Modes

- **Backend job agents (VideoDB + OpenAI)**: The request is submitted as a job and polled every 1.5 seconds until it completes, fails or is cancelled (10 minute limit). Used by summaries, highlights, scene detection, subtitles, dubbing, search, text-to-movie, storyboarding, memes, trailers, voiceover and cloning, ad films, lyric video, profanity remover, sales assistant, comparison, Slack, intro/outro, brand elements, dynamic ads and more. Use it for: Analysis and creative AI tasks.
- **FFmpeg actions**: Returns results directly without job polling. Used by B-Roll Adder, Social Media Clip (create shorts), Color Correction, Video Enhancer (upscale), Video Stabilize, Speed Control and Reverse Video. Use it for: Fast technical fixes.
- **VideoDB timeline compile**: Content Compiler, Compilation Builder and Montage Builder search your VideoDB collection semantically for your prompt and compile the matches into a timeline. Use it for: Building a compilation from many stored videos. If nothing matches you get 'No matching moments found in the collection.'

## Every feature, one by one

### Command box (AI CHAT)

Type a request in the box with placeholder 'Type your command (e.g., 'Summarize this video')' and click Send or press Enter. Director looks for keywords in your sentence (for example summarize, subtitle, dub, highlight, scene, shorts, color, stabilize, speed, reverse, thumbnail, trailer, meme, slack) and runs the first matching agent.

**Why use it:** The quickest way to run an agent in plain language.

**You need:** A sentence containing a keyword for the agent you want.

**Watch out:** If no agent matches, Director replies 'I couldn't match that to a specific agent. Try one of these or use a keyword:' and shows suggestion chips. Only one job runs at a time.

### AI AGENTS panel

A grid of 48 agent cards. Clicking a card runs that agent using its description as the command. The drop-down 'All Categories' filters the grid by category.

**Why use it:** Browse what is possible and run an agent without typing.

**You need:** A loaded video.

**Watch out:** Without a video, clicking a card says 'Please open Director with a video URL (from the Render studio) before running <agent>.' and a 'No video loaded' notice appears.

### QUICK ACTIONS

Ready-made buttons that send a command for you: Summarize ('summarize this video'), Extract Highlights, Detect Scenes, Add Subtitles, Dub Video (sends 'dub to Spanish'), Add B-Roll, Voiceover, Create Shorts (TikTok/Reels/Shorts), Color Correction, Stabilize.

**Why use it:** One-click common jobs.

**You need:** A loaded video.

**Watch out:** Dub Video defaults to Spanish; type your own command (for example 'dub to French') to choose another language.

### Browse B-Roll from Pexels

Opens a Pexels stock-footage browser titled 'Browse B-Roll'. Selecting a clip adds it as B-roll and shows the photographer attribution chip.

**Why use it:** Find free stock footage to overlay.

**You need:** None.

**Watch out:** Attribution to the Pexels photographer is shown with the selection.

### Processing panel and Cancel

While a job runs, the PROCESSING panel shows the agent name, step lines (for example 'Analyzing video content...', 'Generating summary...') and a Progress percentage. A Cancel button appears in the header.

**Why use it:** See what is happening and stop a job you no longer want.

**You need:** None.

**Watch out:** Cancel stops waiting for the job and shows 'Job cancelled'. Jobs time out after 10 minutes: 'Job timed out after 10 minutes'.

### Extra-input forms

Some agents ask for more information in a small form in the chat with Run and Cancel buttons. Voice Cloning asks for 'Text to synthesize'. Gen AI Audio Overlays and AI Voiceovers ask for 'Audio description / script'. Comparison Agent asks for 'Video A URL' and 'Video B URL'. Content Compiler, Compilation Builder and Montage Builder ask for 'VideoDB Collection ID' (default 'default').

**Why use it:** Provides the data those agents cannot get from the loaded video.

**You need:** The fields shown.

**Watch out:** Empty required fields show 'Please provide a value for "<field>".' Press Enter to run or Escape to cancel.

### RESULT panel

Shows what the agent produced: summary text, counts such as scenes, highlights, matches or shorts, SRT size, a playable video or audio player, and a Download link.

**Why use it:** Read or download the output.

**You need:** None.

**Watch out:** Which fields appear depends on the agent; before any run it says 'Run an agent to see results here.'

### Clear Chat and Back

Clear Chat wipes the saved conversation and restores the greeting. The back arrow in the header returns to the Render studio with your video.

**Why use it:** Start fresh, or go back to finishing your video.

**You need:** None.

**Watch out:** Chat history is stored in this browser only.

### The 48 agents by category

Every agent card shows an icon, a name and a one-line description. The agents are grouped as follows.

Analysis has Video Summarizer, Scene Detector, Comparison Agent and Sales Assistant. Search has Video Search, Keyword Search & Compilation and Visual Search. Extract has Clip Creator, Highlight Extractor and Automated Video Highlights. Translate has Video Dubbing. Accessibility has Subtitle Generator and Subtitle Agent.

Enhance has B-Roll Adder, Video Enhancer, Color Correction, Video Stabilize, Profanity Remover and Brand Elements. Audio has Voiceover, Voice Cloning, Gen AI Audio Overlays and AI Voiceovers. Edit has Video Editor, Speed Control and Reverse Video.

Create has Content Compiler, Meme Generator, Music Video Maker, Trailer Creator, Compilation Builder, Preview Generator, Montage Builder, Story Builder, Intelligent Output Formatting and Thumbnail Agent. It also has Text to Movie, Storyboarding Agent, Faceless Video Creator, AI Ad Films, Trailer Narration, Kids Storyteller, Year in Frames, Dynamic Ads Generator and Intro/Outro Maker. Social has Social Media Clip, Slack Agent and TikTok Lyric Video.

**Why use it:** Know what each agent is called and which job it does before you run it.

**You need:** A loaded video to run any of them.

**Watch out:** Several agents share the same underlying tool (for example the compile agents), so results can look alike. The agents use your VideoDB and OpenAI keys from Settings; if one is missing you see 'Missing API key. Add your VideoDB + OpenAI keys in Settings to use <agent>.'

### Video preview and loading a video

The centre of the page shows the video Director is working on in a player with standard controls. The video comes from the Render studio: open Director from there (the video address is passed to it). With nothing loaded the player area says 'No video loaded' and 'Open Director with a video URL to load a video'. The header shows 'DIRECTOR', the agent count and a REASONING ENGINE badge, and the chat is labeled 'Powered by VideoDB'.

**Why use it:** Check the source video while you choose and run agents.

**You need:** A video opened from the Render studio.

**Watch out:** There is no upload box on this page; without a loaded video every agent card, quick action and command is refused with 'No video loaded'.

### ACTIVE AGENTS and RECENT ACTIONS

In the left panel, ACTIVE AGENTS lists the agent currently running with a pulsing dot (otherwise 'No agents running'). RECENT ACTIONS lists the commands you ran, newest first, each with a tick and the agent name (otherwise 'No actions yet'). Clicking a recent action puts its command back into the command box so you can run it again.

**Why use it:** See what is running and repeat a command quickly.

**You need:** None.

**Watch out:** Only the last 10 actions are kept, and each command is shortened to about 30 characters on screen. This list is not saved when you leave the page (unlike the chat history).

### Agent suggestion chips

When your sentence matches no agent, the reply lists suggestion chips for agents you can click to run, and a hint 'Or try keywords like: summarize, search, clip, subtitle, highlight, scene, speed, color, stabilize'.

**Why use it:** Find the right agent when you do not know its keyword.

**You need:** A loaded video to run the chosen agent.

**Watch out:** Clicking a chip without a loaded video gives 'Please open Director with a video URL before running <agent>.'

## How to use it

1. Open Director from the Render studio so a video is loaded.
2. Save your VideoDB and OpenAI keys in Settings.
3. Click an agent card, a Quick Action, or type a command and click Send.
4. Fill in any extra-input form and click Run.
5. Follow progress in the PROCESSING panel; Cancel if needed.
6. Review the result in RESULT, download it if offered.
7. Use the back arrow to return to Render.

## Inputs

- **Loaded video**: The video Director works on. It is taken from the page link (videoUrl and videoId), which the Render studio provides.
- **VideoDB key**: Your VideoDB API key used by the VideoDB-backed agents.
- **OpenAI key**: Your OpenAI key used by the AI agents.
- **Command text** (optional): A sentence describing the task.
- **Extra fields** (optional): Per-agent extra inputs shown in a form.

## What you get

- Text results in chat (summaries, counts, transcripts)
- Subtitles (SRT)
- Processed or dubbed video, shorts, color-corrected or stabilized video
- Audio such as voiceovers or overlays
- A compiled timeline from a VideoDB collection
- Playable media and a Download link in the RESULT panel

## Example workflows

### Summarize and caption a video

1. From the Render studio open Director with your video.
2. Click the Summarize Quick Action and read the summary in RESULT.
3. Click Add Subtitles and wait for the SRT result.
4. Click the back arrow to return to Render.

### Turn a long video into shorts

1. Open Director with the video loaded.
2. Click Create Shorts.
3. Check the result count in RESULT and play or download the clips.

### Dub into another language

1. Type 'dub to French' in the command box and click Send.
2. Follow the PROCESSING steps (extract audio, transcribe, translate, synthesize, mix).
3. Play or download the dubbed video.

## Use cases

### Social clips from a webinar

Find the best moments and make vertical clips.

1. Run Extract Highlights.
2. Run Create Shorts.
3. Download the clips.

**Result:** Short clips ready to post.

### Accessibility captions

Add subtitles for viewers who watch without sound.

1. Click Add Subtitles.
2. Wait for the SRT to be generated.
3. Download the result.

**Result:** Subtitles (SRT) for your video.

## Limits to know about

- **No video loaded**: Agent cards will not run and show 'No video loaded'. Workaround: Go to the Render studio, load a video, then open Director from there.
- **Keyword matching**: A sentence without a recognised keyword gets 'I couldn't match that to a specific agent'. Workaround: Click an agent card or use words like summarize, subtitle, dub, highlight, shorts, color or stabilize.
- **Plan required**: Anyone can open and look around Director, but running an agent needs SmartVideo full access. Without it, the upgrade screen opens (sign in with your SmartVideo account, then pick a plan) and the chat says 'Running Director agents needs SmartVideo full access. Sign in or upgrade to continue.' Workaround: Sign in with the SmartVideo account you bought with, or upgrade in the screen that opens.

## Troubleshooting

- **Dub Video always dubs to Spanish** Why: The Quick Action sends the fixed command 'dub to Spanish'. Fix: Type your own command such as 'dub to French' in the command box.
- **Speed Control used 1.5x** Why: Speed is read from your command text and defaults to 1.5 when no number is found. Fix: Include the number, for example 'speed 2'.
- **Old chat reappears** Why: Chat history is saved in your browser. Fix: Click Clear Chat.

## FAQ

**How many agents does Director have?**

48, shown in the AI AGENTS panel and in the header line 'AI Agentic Editor - 48 Agents'.

**Do I need API keys?**

Yes. Most agents need your VideoDB key and your OpenAI key saved in Settings.

**Can I upload a video inside Director?**

No upload control was found. Director reads the video from the page link, normally set when you open it from the Render studio.

**Where is my chat saved?**

In your browser's local storage on this device. Clear Chat removes it.

**Can I cancel a running agent?**

Yes, click Cancel in the header while a job runs.

**Can Director add stock footage?**

Yes. Use Add B-Roll, or Browse B-Roll from Pexels to pick a clip yourself; Pexels attribution is shown.

## Tips

- Use the category drop-down to find agents quickly.
- Include a number in speed commands.
- Name the language in dubbing commands.
- Run Detect Scenes or Summarize first to understand a long video.
- Start from the Render studio so your video is loaded.
- Keep keys current in Settings.
- Run one agent at a time and review the RESULT before the next.
- Use shorter videos for faster jobs.

## Related studios

- **Video Render**: Render is where Director's video comes from and where the back arrow returns. Move there when: When you are ready to export a finished video.
- **Timeline Editor**: Timeline is a manual multi-track editor. Move there when: When you want precise manual edits after AI processing.
- **Video Tools**: Single-purpose tools for a clip. Move there when: When you want one specific tool without chat.
- **Animation Agent**: Describe an animation and the agent writes, previews and renders it as an MP4.
- **Workbench**: Edit your generations with motion cards, sound and AI chat on a multi-track timeline.
- **Lip Sync Studio**: Make a portrait talk or re-sync any video to new audio.
- **Avatar Studio**: Create talking avatars and lip sync videos.
- **Library**: Everything you generated and uploaded, in one place.
