# Turn a Text Description into a Rendered Motion Graphic

> Describe an animated title, chart or chat mockup, refine it by chatting, and render a finished MP4 you can post or hand to a client.

**Track:** AI Agents & Automation  
**Time:** ~30 minutes  
**Prerequisites:** None

## The Problem

A gym owner wants an animated bar chart of member growth for Monday's post and a kinetic title for her next video. You do not code and want no After Effects job. You need plain English in, an MP4 with her real numbers out.

## The Concept

- Video Agent writes animation code from your description, plays it live and renders an MP4 in your browser tab.
- It runs on your own OpenAI key, saved in Settings, API keys (OpenAI API Key); your OpenAI account pays for usage.
- Prompts must describe something visual; questions and essays are rejected with 'No valid motion graphics prompt.'
- Follow-up chat applies small edits to the code or a full rewrite; vague edits can fail, so name the exact text.
- Type real numbers into the prompt, and give a public image URL if a logo must appear; attached images are reference only.
- Length comes from Duration (1 to 1000 frames) and FPS (1 to 60) in Settings: 150 frames at 30 FPS is 5 seconds.

## Do It

### Step 1: Add your OpenAI key in Settings

Video Agent runs on your own OpenAI key, so nothing generates without it. Open Settings, API keys, paste the OpenAI API Key and save, then open Video Agent from the Agents group.

* *Example:* Settings > API keys > OpenAI API Key
* *You should see:* No 'add your OpenAI key' message appears when you open the prompt box.

### Step 2: Describe a bar chart with your real numbers

Click the Bar chart Prompt Examples chip and replace the sample with your client's data. The agent invents numbers if you do not give any, so type them in the prompt and submit.

* *Example:* Animated bar chart, dark background, green bars: Jan 120, Feb 150, Mar 210, Apr 260. Title Member Growth.
* *You should see:* A live preview plays with four bars and the title.

### Step 3: Check labels and fix mistakes by chat

Compare every label and number in the preview with your data. Use the Tune your animation chat for small fixes; name the exact text, or the edit may fail to find it.

* *Example:* Change the title text to Members per Month
* *You should see:* The preview updates and no edit-failed message appears.

### Step 4: Add motion and point at problems

Ask for the feel you want in plain words. If something looks wrong, click the current-frame button so the agent sees exactly which frame you mean.

* *Example:* Make the bars appear one after another with a bouncy spring
* *You should see:* The bars animate in sequence, and an attached frame shows as an image in the chat.

### Step 5: Set Duration and FPS

Open Settings above the player and set Duration (frames) and FPS. Seconds equal frames divided by FPS, so choose numbers that give the length your post needs.

* *Example:* Duration 180 frames, FPS 30
* *You should see:* The dialog shows 'Video length: 6.00s (180 frames / 30 FPS)'.

### Step 6: Render and download the MP4

Click Render & Download and keep the tab open, because rendering happens in your browser. When the button becomes Download video, download and watch the file once.

* *You should see:* A progress bar finishes, the MP4 downloads and 'Saved to your library' appears.

## Launch It

- Offer animated stat posts, kinetic titles and logo intros to local businesses, priced per piece.
- Collect real numbers, brand colors and a public logo URL first; the agent only knows what you type.
- Save code you like with the copy button and reuse it by swapping text and colors for the next client.

## Exercises

- Easy: Render a 5 second typewriter title with your name. Success: the MP4 plays and the text is spelled right.
- Medium: Build a bar chart from four real numbers and change its color with a follow-up. Success: bars and labels match your data.
- Hard: Make a 6 second logo intro from a public logo URL plus tagline. Success: the logo really appears and you can state your Duration and FPS.

---

## Reference

## What it is

Animation Agent is a prompt-to-animation studio. You describe an animation such as animated text, a bar chart, chat bubbles or a logo intro. The agent first checks that your prompt really describes a visual animation. It then writes React animation code, and the result plays immediately in a live preview player.

You keep chatting to change it, for example its colors, text or timing. You can also edit the code directly. When you are happy, you click Render & Download to render an MP4 inside your own browser tab. The finished MP4 is also uploaded and saved to your library.

The studio runs on your own OpenAI API key, so you need to add that key in Settings before it can generate. It makes designed motion graphics from code. It does not edit your footage, and it does not generate photorealistic AI video.

**Best for:** Creators and marketers who want animated titles, kinetic typography, simple data charts, chat or UI mockup animations, logo intros and social motion graphics from a text description. They should already have an OpenAI API key or be willing to add one.

## When to use it

- You want animated text, kinetic typography or a typewriter effect from a description.
- You want an animated bar chart, counters or other data visualization and you can put the numbers directly in the prompt.
- You want a chat or messaging UI animation (for example WhatsApp or iMessage style bubbles).
- You want a logo or brand intro, a social story/reel graphic or an abstract motion background built from code.
- You want to keep refining an animation with follow-up messages instead of starting over each time.
- You want an MP4 rendered in your browser without any server render queue.

## Key features

- Prompt-to-animation: type what you want and the agent writes the animation code.
- Prompt check: before generating, a lightweight classifier rejects prompts that are not about visual motion graphics (questions, essays, chat, non-visual tasks).
- Skill detection: the agent picks relevant guidance (charts, typography, messaging, transitions, sequencing, spring physics, social media formats, 3D) for each request.
- Live preview player with the animation playing as soon as code is ready.
- Follow-up chat edits: small changes are applied as targeted edits to the code; big changes can replace the whole code.
- Model picker: six GPT-6 variants, from No Reasoning to High (see modelCapabilities).
- Reference images: attach up to 4 images (10 MB each) as visual reference, paste or drop them, or use the current preview frame as an image in chat.
- Prompt Examples chips for a quick start (Typewriter text, Chat messages, Metric counters, Bar chart, Doge screensaver).
- Editable code view with a copy button.
- Settings dialog for Duration (frames) and FPS.
- Render & Download: renders an MP4 in the browser and lets you download it.
- Automatic save: the rendered MP4 is uploaded and saved to your library.
- Prompt Examples chips on the first screen fill the box with ready-made prompts.
- Code and Video Preview tabs: edit MyAnimation.tsx by hand with Copy, or watch the live preview.
- Live 1920x1080 preview player with controls, looping, and clear error panels.
- Assistant Chat sidebar shows what each edit changed, collapses, and has a Reset button.
- Automatic error fixing: the agent retries compile errors up to 3 times.
- View Code examples gallery of ready-made animations by category.
- Brand Kit hand-off: 'Make with' Animation Agent opens the studio with an on-brand brief already written.
- After a render is saved, 'Create landing page' and 'Retarget' buttons appear.

## Modes

- **Generate from prompt**: First message: the prompt is validated, relevant skills are detected, and the model writes a complete animation component. Use it for: Starting a new animation.
- **Follow-up edit (targeted)**: The agent returns exact find-and-replace edits to your existing code, applied in order. Use it for: Changing colors, text, numbers or timing, or adding or removing a single element.
- **Follow-up rewrite (full)**: The agent returns replacement code for the whole animation. Use it for: Completely different style, major restructure, or when you say 'start fresh'.
- **Auto-correction**: If the generated code fails to compile, the app can automatically ask the agent to fix the compile error, up to a limited number of attempts. Use it for: Happens automatically; you may see a retry rather than a broken preview.

## Every feature, one by one

### Describe your animation

The first screen asks 'What do you want to create?'. You type a description in the box (placeholder 'Describe your animation... (paste or drop images)') and press Enter or the arrow button. Shift+Enter makes a new line.

**Why use it:** It is the fastest way to get a first animation without writing code.

**You need:** A text prompt describing visual motion graphics. Your OpenAI key must be saved in Settings.

**Watch out:** The prompt must describe animation or visual content. Questions, requests for written text (poems, essays), conversations and non-visual tasks are rejected with 'No valid motion graphics prompt. Please describe an animation or visual content you'd like to create.'

### Model picker

A drop-down next to the input (on the first screen and again in the chat sidebar) lets you choose which model writes the code and how much it thinks. The first screen starts on 'GPT-6.1 Sol (Low Reasoning)', and the chat sidebar also starts on that option.

**Why use it:** Use a higher reasoning level for complex animations (3D, many elements, tricky timing). Use No Reasoning or Low for quick simple ones.

**You need:** None, it has a default.

**Watch out:** Options are fixed to: GPT-6.1 Sol (No Reasoning), GPT-6.1 Sol (Low Reasoning), GPT-6.1 Sol (Medium Reasoning), GPT-6.1 Sol (High Reasoning), GPT-6 Luna (Fast) and GPT-6 Astra (High). If your OpenAI account has no access to the chosen model you get 'Your OpenAI account doesn't have access to this model. Pick another model and try again.'

### Attach reference images

Use the paperclip button (title 'Attach images'), paste an image, or drag and drop it. The agent can look at the images to understand what you mean.

**Why use it:** To show a layout, color palette or style you want the animation to resemble.

**You need:** Image files.

**Watch out:** Maximum 4 images, each at most 10 MB. Too-large files show 'File too large (max 10MB): <name>'. The app states 'Images for reference only, they cannot be embedded in the animation'. If you want a picture shown inside the animation, put its public web URL in the prompt instead; the generated code can use it with a normal image element. The whole request is limited to about 6 MB, otherwise you see 'Request too large. Attach fewer or smaller images.'

### Follow-up chat (Tune your animation)

After the first generation, a chat sidebar lets you ask for changes (placeholder 'Tune your animation... (paste or drop images)'). The agent chooses between targeted edits to the code (for small changes such as colors, text, numbers, timing) and a full rewrite (for major restructuring or when you ask to start fresh). It keeps manual edits you made to the code unless you ask to change them.

**Why use it:** Iterating is cheaper and faster than regenerating from scratch.

**You need:** A text instruction.

**Watch out:** A targeted edit can fail if the agent cannot find the exact text to change ('Edit N failed: Could not find the specified text') or finds more than one match ('Found N matches. The edit target is ambiguous.'). Rephrase more specifically or ask for a full rewrite.

### Use current frame as image

A button in the chat input (title 'Use current frame of Preview as image in chat') captures the frame currently shown in the preview and attaches it to your next message.

**Why use it:** Point at exactly what looks wrong, for example 'make the title in this frame bigger'.

**You need:** A playing or paused preview.

**Watch out:** Counts toward the 4 image limit.

### Settings (Duration and FPS)

The Settings button above the player opens a dialog titled 'Settings' ('Configure your animation settings.'). It has Duration (frames) and FPS, and it shows the resulting video length, for example 'Video length: 5.00s (150 frames / 30 FPS)'. Close the dialog with the Close button.

**Why use it:** Set how long the animation runs and how smooth it is before rendering.

**You need:** Numbers.

**Watch out:** Duration (frames) accepts 1 to 1000. FPS accepts 1 to 60. Video length in seconds = frames divided by FPS.

### Render & Download

The render button reads 'Render & Download'. While it works it shows 'Rendering...' with a progress bar, and when done it becomes 'Download video' with the file size. Rendering happens in your own browser using the web renderer built into the page and produces an MP4.

**Why use it:** Turn the live animation into a file you can post or edit further.

**You need:** A generated animation.

**Watch out:** Needs a browser that supports in-browser MP4 rendering; if it does not, an error is shown instead of rendering. Keep the tab open while rendering. Long durations and high FPS take longer.

### Auto-save to library

When a render finishes, the Animation Agent page uploads the MP4 and saves it as a video generation in your library. The status text beside the toolbar reads 'Saving video to your library...' and then 'Saved to your library'.

**Why use it:** Your result is kept even if you close the tab.

**You need:** Being signed in.

**Watch out:** If upload fails you see 'Downloaded - couldn't save to library (<reason>)'. The file still downloaded to your computer.

### Prompt Examples

Under the first-screen box a row labeled 'Prompt Examples' has chips named Typewriter text, Chat messages, Metric counters, Bar chart and Doge screensaver. Clicking a chip fills the box with a ready-made prompt that you can edit before sending.

**Why use it:** A quick way to see what kind of prompt works.

**You need:** None.

**Watch out:** A chip only fills the text box; nothing is generated until you send.

### Code and Video Preview tabs

The main area has two tabs, 'Code' and 'Video Preview' (the preview is shown by default). Code shows the animation as an editable file named MyAnimation.tsx with a Copy button (it changes to 'Copied!'). While the agent works the editor shows an overlay reading 'Thinking...' and then 'Generating code...'. If you edit the code by hand the preview recompiles about half a second after you stop typing.

**Why use it:** Read, copy or hand-tweak the code behind the animation, then switch back to see the result.

**You need:** None.

**Watch out:** The Code tab stays empty until the first generation. Your manual edits are kept by later follow-up requests unless you ask to change them. Compile problems appear in the preview instead of the video.

### Live preview player

On the Video Preview tab the animation plays in a 16:9 player (1920 by 1080) with the player controls, starting automatically, looping and muted at first. A spinner shows while the code compiles. If the code has a problem the player shows an error panel with a title such as 'Compilation Error', 'API Error', 'Invalid Prompt' or 'Runtime Error' instead of the video.

**Why use it:** See exactly what will be rendered before you spend time on the file.

**You need:** A generated animation.

**Watch out:** Before anything is generated the player shows 'Select an example to get started'. The picture size is fixed at 1920 by 1080; only Duration and FPS can be changed (see Settings).

### Assistant Chat sidebar

The left sidebar, 'Assistant Chat', lists your messages and the assistant's answers. Each answer says 'Generating...' while working. Hover the book icon to see the 'Skills used' names. Afterwards the answer shows what changed. Each targeted edit is listed with its line number, or 'Full code rewrite'.

Failed edits show an error such as 'API Error', 'Validation Error' or 'Edit Failed'. The panel can be collapsed with the arrow button and reopened. A 'Reset' button (tooltip 'Start over') asks 'Start over? This will reset your animation.' and returns to the first screen.

**Why use it:** Keep track of what the agent did and start fresh when you want to.

**You need:** None.

**Watch out:** Reset discards the current animation and chat.

### Automatic error fixing

When the code the agent wrote does not compile, the page adds a 'Compilation error: ...' message to the chat. It then automatically sends 'Fix the compilation error' for you, up to 3 attempts, until the animation compiles.

**Why use it:** Saves you from copying errors back into the chat.

**You need:** None.

**Watch out:** Only applies to errors in code the AI wrote; errors caused by your own manual edits are not auto-fixed.

### Code examples gallery

A 'View Code examples' link under the first-screen box opens a gallery of ready-made animations. Examples include animated shapes, falling spheres, a gold price chart, a histogram, a Lottie animation, a progress bar, text rotation, a typewriter highlight and a word carousel. They are grouped by category (Text, Charts, Animation, 3D, Other).

Pick one in the left list to see its name and description. It has the same Code and Video Preview tabs, Settings and Render & Download controls. A panel button hides or shows the list.

**Why use it:** Study working animations or start from one.

**You need:** None.

**Watch out:** The gallery is separate from your own chat and does not use your OpenAI key. The link is on the first screen only.

### Make with Animation Agent from a Brand Kit

In the Brand Kit window, pick 'Animation Agent' in the 'Make with' list and press 'Open in Animation Agent →'. The studio opens straight on the generate page with an on-brand brief (colors, fonts, logo, copy) as the prompt, and the window notes 'Animation Agent starts writing right away, using your own OpenAI key.'

**Why use it:** Get a first animation in your brand's look without typing the brief yourself.

**You need:** A saved Brand Kit and your own OpenAI key in Settings.

**Watch out:** Same limits as any prompt: your OpenAI key is required and the result is a coded animation, not live-action footage.

### Create landing page and Retarget after saving

Once a render has been saved to your library ('Saved to your library'), two text buttons appear next to the status. They are 'Create landing page' (tooltip 'Put this on a landing page') and 'Retarget' (tooltip 'Track viewers of this video and get follow-up suggestions'). Create landing page opens the landing-page picker with your video. Retarget sets up viewer tracking for the video and opens its Retarget view in Analytics.

**Why use it:** Share the animation on a page and follow up with the people who watched it.

**You need:** A finished render that was saved to your library. Retarget also needs you to be signed in ('Sign in to use Retarget. It keeps your viewers’ data in your account.').

**Watch out:** The buttons only appear after the save succeeds. If the upload fails the status reads 'Downloaded — couldn't save to library (...)' and they do not show.

## How to use it

1. Open Animation Agent from the AI Agents group in the side menu.
2. Add your OpenAI API key in Settings, API keys (OpenAI API Key) if you have not already.
3. Type a specific description of the animation, or click a Prompt Examples chip.
4. Choose a model (default GPT-6.1 Sol (Low Reasoning)) and optionally attach reference images.
5. Submit with Enter or the arrow button and wait for the preview.
6. Refine with follow-up messages in the chat sidebar.
7. Adjust Duration (frames) and FPS in Settings.
8. Click Render & Download, then Download video.

## Inputs

- **Prompt**: A text description of the motion graphics you want, including colors, layout, timing feel and any data.
- **OpenAI API key**: Your own OpenAI key. SmartVideo sends it with each generation request; nothing is billed by SmartVideo for this feature in the code that was reviewed, your OpenAI account pays for the usage.
- **Model** (optional): Which GPT-6 model, and how much it thinks, to write the code.
- **Reference images** (optional): Images used only as visual reference for the AI.
- **Duration (frames) and FPS** (optional): Length and frame rate of the animation, edited in the Settings dialog.

## What you get

- A live-playing animation preview
- Editable React animation code
- An MP4 file rendered in your browser (Download video)
- A saved video entry in your library

## Example workflows

### Animated bar chart for a social post

1. Open Animation Agent and click the Bar chart Prompt Examples chip.
2. Replace the sample data with your own numbers and label colors.
3. Submit and wait for the preview.
4. Ask 'make the bars appear one after another with a bouncy spring'.
5. Open Settings and set Duration (frames) and FPS for the length you need.
6. Click Render & Download, then Download video.

### Logo intro with a hosted logo

1. Upload your logo somewhere public and copy its URL.
2. Type: 'A 5 second logo intro on a dark background, the logo fades and scales in, using this image <URL>'.
3. Submit, review, and ask for tweaks such as a tagline appearing below.
4. Render & Download.

## Use cases

### Kinetic typography title

Animated words for a video opening.

1. Describe the text, font feel, colors and effect (for example typewriter or word carousel).
2. Generate and preview.
3. Refine with follow-ups, then render.

**Result:** An MP4 of the animated text.

### Chat conversation mockup

Animated message bubbles for a story or explainer.

1. Describe who speaks, the messages and bubble colors (for example green sent bubbles on the right and gray received bubbles on the left).
2. Generate, then adjust timing between messages.
3. Render.

**Result:** An MP4 showing staggered chat bubbles.

### Metric counters and charts

Animated numbers or charts for a report video.

1. Paste the real data into the prompt.
2. Generate and check the labels.
3. Render and download.

**Result:** An MP4 with animated counters or bars.

## Limits to know about

- **Needs your own OpenAI key**: Without it nothing generates and you see the message about adding your OpenAI key in Settings. Workaround: Add the key under Settings, API keys (OpenAI API Key), then try again. The studio re-sends the key about every 15 seconds and when the window regains focus, so a new key should work shortly after you save it.
- **Only visual motion graphics prompts**: Questions or text-writing requests are rejected. Workaround: Rephrase as a visual: 'Animated title that says Hello with a bounce' instead of 'What is a bounce?'.
- **Reference images are not embedded**: A logo you attach will not appear in the video. Workaround: Host the image online and include its URL in the prompt, for example 'a DVD screensaver animation of this image https://example.com/logo.png'.
- **Browser rendering**: Render & Download can fail on browsers that cannot render MP4 on the web, and takes longer for long clips. Workaround: Use a current Chrome-based browser, keep the tab open and lower Duration or FPS.

## Troubleshooting

- **The image I attached does not appear in the animation** Why: Attached images are reference only for the AI. Fix: Include a public image URL in the prompt so the code can load it.
- **A follow-up change was not applied** Why: A targeted edit could not match the code text exactly or matched several places. Fix: Be more specific, mention the exact text or element, or ask for a full rewrite.
- **My animation is too short or too long** Why: Length is set by Duration (frames) and FPS, not only by the prompt. Fix: Open Settings and change Duration (frames) and FPS. Length in seconds = frames divided by FPS.
- **The chart shows wrong numbers** Why: The agent invents data when you do not supply it. Fix: Type the exact data values directly in the prompt.

## FAQ

**Do I need an API key?**

Yes. Animation Agent runs on your own OpenAI key. Add it in Settings, API keys (OpenAI API Key). If it is missing you see: The Animation Agent uses your own OpenAI key.

**Where does the video get rendered?**

In your own browser tab using the web renderer built into the page. You get an MP4 and it is also uploaded to your library.

**Can I upload my own logo or image into the animation?**

Not as a direct upload. Attached images are reference only. To show a picture inside the animation, put its public URL in the prompt.

**How many images can I attach?**

Up to 4, each up to 10 MB.

**How long can the animation be?**

Settings accepts Duration from 1 to 1000 frames and FPS from 1 to 60. At 30 FPS, 1000 frames is about 33 seconds.

**Can I edit the code?**

Yes, the code is editable and has a copy button. Your manual edits are preserved by follow-up requests unless you ask to change them.

**Why was my prompt rejected?**

A quick check rejects prompts that are not about visual motion graphics, such as questions or requests for written text. Describe something that can be seen and animated.

**Is this the same as the Timeline editor's AI agent?**

No. The Timeline editor has its own separate AI agent for editing a timeline. Animation Agent here writes animation code from a prompt.

## Tips

- Be specific about colors, timing and layout, for example 'green sent bubbles on the right, gray received on the left'.
- Put your data directly in the prompt for charts.
- Describe the feel: 'bouncy spring entrance', 'smooth fade', 'staggered timing'.
- Use a higher reasoning model for 3D or very detailed scenes.
- Use the current-frame button to show the agent exactly what to fix.
- Start simple, then layer detail with follow-up messages.
- Reference images by URL in the prompt when you need them inside the animation.
- Set Duration and FPS before you render.
- Keep the tab open during Render & Download.
- Keep a copy of code you like using the copy button.

## Related studios

- **Motion Director**: Both create motion films, but Motion Director plans from your website and uses a library of shot recipes. Move there when: When you want a promo film built from your real site pages.
- **Workbench**: Animation Agent exports are saved to your library; Workbench is where you combine media on a timeline. Move there when: After you have the MP4 and want to add other clips, text cards or sound.
- **Timeline Editor**: Multi-track timeline for editing and rendering your videos, with built-in AI tools.
- **Director**: AI agentic editor with 48 agents that analyse and edit an existing video through chat.
- **Video Studio**: Video generates AI video clips; Animation Agent generates coded motion graphics. Move there when: When you need realistic or cinematic footage rather than graphics.
- **Cinema Studio**: Cinematic shots with real camera, lens and movement controls.
