# Ship an Explainer or Launch Film Without Filming

> Turn an idea or your website into a finished MP4 explainer or promo, rendered in your own browser, by choosing the right one of two studios.

**Track:** Start-to-Finish Workflows  
**Time:** ~40 minutes  
**Prerequisites:** None

## The Problem

A founder launches Friday with no footage and no animator. She has an idea (three metrics and a headline) and a live website. Pick the wrong studio and you get something generic, so you need to know which tool fits which starting point.

## The Concept

- Two alternative paths, not a pipeline: Video Agent for an idea or data, Motion Director for a film of your real website.
- Both run on your own OpenAI key from Settings -> API keys; check it with Test before you start.
- Video Agent plays the animation live, so you tune it by chatting instead of regenerating.
- The agent invents data you do not give it, so type exact text, colors and numbers in the prompt.
- Motion Director needs the full website address and a length, or it defaults to 20 seconds (films run 5 to 90).
- Both render the MP4 inside your browser tab, so keep the tab open and in front.

## Do It

### Step 1: Describe your animation in Video Agent

Open Video Agent from the Agents group and type exactly what should appear in 'What do you want to create?'. Include the words, colors and numbers, because the agent invents data you leave out.

* *Example:* Navy background, white headline Launching Friday, bar chart 120, 240, 480
* *You should see:* The agent writes the animation and it starts playing in the live preview.

### Step 2: Tune the preview by chatting

Ask for one change at a time in 'Tune your animation...'. To point at a problem, click 'Use current frame of Preview as image in chat', and type exact values if a chart is wrong.

* *Example:* Make the bars teal and slow the headline fade
* *You should see:* The preview shows the right text and colors before you spend time polishing.

### Step 3: Set length and render the MP4

Open Settings and set Duration (frames) and FPS; length is frames divided by FPS. Close it, click Render & Download, keep the tab open and in front, then click Download video.

* *Example:* 450 frames at 30 FPS is 15 seconds
* *You should see:* The button becomes Download video and the status usually reads 'Saved to your library'.

### Step 4: Brief Motion Director with your site

Path B is an alternative to steps 1 to 3, for when you have a website. Type #/motion-director in the address bar (it is not in the side menu), write your full address and a length in 'Describe your motion video', pick an Aspect ratio and click Generate. A SmartVideo GO plan is required.

* *Example:* Make a 30 second launch film for https://your-product.com
* *You should see:* The director starts reading your site and planning the film.

### Step 5: Answer the director and approve the storyboard

If the director asks which look to use, choose Use Ink Press, Let the director pick shots or Work it out together. In the guided flow confirm with Looks right - next, Use my recommendation and Looks right - write the storyboard. Type any changes.

* *Example:* Use Ink Press
* *You should see:* A built film plays in the chat result card.

### Step 6: Edit and export the film

Click Open in Motion Workbench, fix text with the Edit agent, then click Export video. Tick Fast draft (720p) for a quick check or Without music if you want silence, and keep the tab open.

* *Example:* make the headline bigger
* *You should see:* The export shows 'Exported' and offers the MP4 to show or download; it plays start to end.

## Launch It

- Sell the outcome: a launch film or animated explainer delivered as an MP4 (Motion Director offers 16:9, 9:16 and 1:1).
- Ask clients for exact copy, colors and numbers up front so the first draft is usable.
- Make a launch film or animated chart for each release of your own product to feed your channel.

## Exercises

- Easy: In Video Agent, start from the Metric counters chip and use three real numbers. Success: the preview shows your numbers.
- Medium: Build a 15 second Video Agent animation with a logo from a public web address and download it. Success: the MP4 plays with the logo.
- Hard: Make one announcement both ways, Video Agent and Motion Director from your site. Success: two MP4s plus a three-line note on when to use each.

---

## Reference

**Best for:** Founders, marketers and creators who want animated titles, charts, UI mockups or a product launch film made from a text description or from their own website, without filming anything.

## What you need

- Your own OpenAI API key saved in Settings -> API keys (OpenAI API Key). Both Video Agent and Motion Director run on it and neither has a fallback platform key.
- A MuAPI key (Settings -> API keys) is not used by these two studios. You only need it if you later add AI-generated clips from other studios; those generations use your own MuAPI credits.
- For Path A (Video Agent): a clear idea of what should appear and move. Write the exact text, colors and any numbers you want in the prompt.
- For Path B (Motion Director): your public website address (for example https://your-product.com), the length you want (for example 30 seconds) and a plan that includes SmartVideo GO.
- A current Chrome-based browser. Both studios render the MP4 inside your own browser tab, so keep the tab open while it renders.

## Steps

### Step 1: Path A (start here when you have an idea, not a website): describe your animation in Video Agent.

**Studio:** Animation Agent

**Buttons:** What do you want to create?, Prompt Examples, GPT-6.1 Sol (Low Reasoning), Attach images

Open Video Agent from the Agents group in the side menu (#/video-agent). On 'What do you want to create?' type a specific description: the words on screen, colors, layout, and any numbers for charts. If you want a starting point, click one of the Prompt Examples chips (Typewriter text, Chat messages, Metric counters, Bar chart) and edit the wording. Leave the model on GPT-6.1 Sol (Low Reasoning) for a first try, and use the paperclip (Attach images) only for looks you want to copy: up to 4 images, 10 MB each, and they are reference only, not placed in the video. If you want a logo in the animation, put its public web address in the prompt. Press Enter or click the arrow button.

**Result:** The agent writes the animation and it starts playing in the live preview.

**Next:** Stay in Video Agent. Go to step 2 to tune it.

### Step 2: Preview the animation and tune it by chatting.

**Studio:** Animation Agent

**Buttons:** Tune your animation..., Use current frame of Preview as image in chat

Play the preview and ask for changes in the chat sidebar (Tune your animation...). Small changes such as colors, text, numbers or timing are applied as targeted edits. Ask for a full rewrite or say 'start fresh' for a big change of style. To point at a problem, click the button 'Use current frame of Preview as image in chat' so the agent sees the frame you mean. If the chart shows wrong numbers, type the exact values in your message.

**Result:** An animation you are happy with in the preview.

**Next:** Stay in Video Agent. Go to step 3 to set the length and render.

### Step 3: Set the length, then render and download the MP4.

**Studio:** Animation Agent

**Buttons:** Settings, Duration (frames), FPS, Render & Download, Download video, Saved to your library

Click Settings above the player. Set Duration (frames) (1 to 1000) and FPS (1 to 60); the dialog shows the video length, which is frames divided by FPS. Close it, then click Render & Download. It shows 'Rendering...' with a progress bar: keep the tab open and in front. When it is done the button becomes Download video. Click it to save the MP4. The status text then reads 'Saved to your library' when the upload worked.

**Result:** A finished MP4 explainer or motion-graphics video on your computer, also saved to your Library.

**Next:** Path A ends here. If you wanted a film built from your website instead, continue with step 4 (Path B). The two paths are alternatives: there is no one-click hand-off from Video Agent to Motion Director.

### Step 4: Path B (start here when you have a website): describe the film and give your site address in Motion Director.

**Studio:** Motion Director

**Buttons:** Describe your motion video, Aspect ratio, Templates, Use My Brand, Generate

Motion Director is not in the side menu, so type #/motion-director in the address bar. In the box 'Describe your motion video' write what you want and include your full website address and length, for example 'Make a 30 second launch film for https://your-product.com'. If you do not say a length, 20 seconds is used (films are kept between 5 and 90 seconds). Choose an Aspect ratio (16:9, 9:16 or 1:1). Optional: Templates to pick shot cards (up to 12) or Use My Brand for your colors and logo. Click Generate. If a plan with SmartVideo GO is missing, an upgrade prompt appears instead.

**Result:** The director starts reading your site and planning the film.

**Next:** Stay in Motion Director and answer its questions in step 5.

### Step 5: Answer the director's questions and approve the storyboard.

**Studio:** Motion Director

**Buttons:** Use Ink Press, Let the director pick shots, Work it out together, Looks right - next, Use my recommendation, Looks right - write the storyboard

The director may ask which look to use. Pick Use Ink Press for a ready paper-and-ink launch film, Let the director pick shots if you have no preference, or Work it out together if you want to confirm the product check, visual direction and shot plan yourself. In the guided flow confirm with Looks right - next, Use my recommendation and finally Looks right - write the storyboard. Review the storyboard in the chat and type any changes. When the film appears, play it in the result card.

**Result:** A built film that plays in the chat.

**Next:** Click Open in Motion Workbench on the film card to edit and export (step 6).

### Step 6: Edit the film if needed and export the MP4.

**Studio:** Motion Director

**Buttons:** Open in Motion Workbench, Edit agent, Export video, Fast draft (720p), Without music

Click Open in Motion Workbench. Use the Edit agent panel to change text or styling (for example 'make the headline bigger'), or select a clip on the timeline and change it in Properties. Ctrl/Cmd+Z undoes a change. Click Export video: it renders the MP4 in your browser and shows 'Exporting N%'. Tick Fast draft (720p) for a quicker draft export, or Without music if you do not want the soundtrack. Keep the tab open. If you see 'Export failed - Retry', click it again.

**Result:** You have a finished MP4 promo film (an exported file you can play and download). When the export shows 'Exported', use the option it offers to show or download the file.

**Next:** Done. Download the MP4 from the Exported message in Motion Workbench.

## Checkpoints

- Your OpenAI key is saved in Settings -> API keys before you start (use Test to check it).
- The first preview shows the right text and colors before you spend time polishing.
- The video length matches what you need (Video Agent: frames divided by FPS; Motion Director: the length you wrote in the prompt).
- You kept the browser tab open and in front while rendering or exporting.
- You have downloaded the MP4 and played it once from start to end.

## Troubleshooting

- **Video Agent says 'The Video Agent uses your own OpenAI key...' or 'OpenAI rejected your API key'.** Save a valid key under Settings -> API keys (OpenAI API Key), wait up to about 15 seconds or click back into the window, then send the prompt again. If it was rejected, create a new key at OpenAI and replace it.
- **Video Agent says 'No valid motion graphics prompt...'.** Your text was not a description of something visual. Rewrite it as what should appear and move, with colors, text and timing, or start from a Prompt Examples chip.
- **The logo or picture I attached does not appear in the animation.** Attached images are reference only. Host the image online and put its public web address in the prompt so the code can load it.
- **Render & Download shows an error or is very slow.** Use a current Chrome-based browser, keep the tab open, and lower Duration (frames) or FPS in Settings, then try again. If the status says 'Downloaded - couldn't save to library', the file still downloaded; keep it.
- **Motion Director shows an upgrade prompt when I click Generate.** Your account needs a plan that includes SmartVideo GO. Upgrade the plan, or use Video Agent (Path A) instead.
- **The Motion Director film does not look like my website.** Include the full address (https://yoursite.com) in your prompt and make sure the site is publicly reachable. Use Use My Brand for colors and logos if no site can be captured.
- **Motion Director export is slow or shows 'Export failed - Retry'.** Keep the tab open, tick Fast draft (720p), remove shots tagged 'Slow to export' or shorten the film, then click Retry.

## Tips

- Pick Video Agent when you have an idea or data and want animated titles, charts, chat bubbles or a logo intro. Pick Motion Director when the video should show your real website pages and look like a launch film.
- Keep the first Video Agent animation short and simple, then add detail with follow-up messages. Iterating is faster than regenerating.
- Put exact colors, text and numbers in the prompt. The agent invents data when you do not give it.
- Always give Motion Director a website address and a length. If unsure about style, choose Use Ink Press or Work it out together.
- Neither studio creates live-action or photoreal AI footage. For that use Video Studio (see the text-to-video journey).
