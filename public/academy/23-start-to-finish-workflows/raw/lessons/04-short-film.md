# Direct a Multi-Shot Short Film From One Story Idea

> Plan a story as frames, generate cinematic clips scene by scene, add music and cut it all into one exported short film.

**Track:** Start-to-Finish Workflows  
**Time:** ~60 minutes  
**Prerequisites:** None

## The Problem

You have a story: a runner climbs a misty ridge at dawn while the city wakes below. One long prompt gives one random clip, not a film. So plan the shots first, generate each scene separately, add music and join them, and any single scene can be redone.

## The Concept

- The order is Storyboard Studio, Cinema Templates, optional Cinema Studio, Audio Studio, Timeline Editor.
- Fill 'Characters, setting and look' so people and places stay the same in every frame; keep a first film to 3 to 6 frames.
- 'Send to video studio' sends the text plan, and frame pictures are not confirmed to come along, so add a start image per scene yourself.
- An OpenAI key lets Storyboard Studio write a custom plan; without one it uses a generic story arc. Generation needs a MuAPI key.
- A template's story length describes the story, not the clip, so generate scenes one at a time and join them in Timeline.
- Saved storyboards live only in your browser; export a PDF, CSV or JSON copy and download each clip right away.

## Do It

### Step 1: Write the story and generate the board

Type your story in 'Describe your storyboard'; a phrase like '30 second' sets the length. Optionally open Customize for Total length and Frames and fill 'Characters, setting and look', then click Generate storyboard.

* *Example:* A 30-second film: a lone runner climbs a misty ridge at dawn, the city wakes below
* *You should see:* A board of 3 to 12 frames, each with a shot, camera, seconds and 'What we see'.

### Step 2: Edit, draw and save the frames

Fix each frame's 'What we see', Camera and Seconds, click Generate all frames (Retry failed if one fails), type a Project name and Save. Boards live only in your browser, so Export a PDF, CSV or JSON copy, then click 'Send to video studio'.

* *You should see:* A saved board whose frames tell your story in a sensible order.

### Step 3: Open the board in Cinema Templates

Check the 'Storyboard Loaded' banner shows the right project name and frame count. Pick Cinematic Short Film, choose Quick Mode and fill Genre, Story Premise and Tone.

* *Example:* Genre: adventure, Tone: hopeful
* *You should see:* The banner shows your project name and frame count, and your frames appear in the Scene Timeline.

### Step 4: Add a start image and generate each scene

Add a start image under Media Sources (a frame picture or any clear image); most cinematic templates need one. Leave the AI Enhancer on, click Generate and Download, then repeat steps 3 and 4 for each scene.

* *You should see:* Each scene clip downloads and plays.

### Step 5: Make the music track

Choose Suno Create Music, describe the film's mood, pick a Style and a Duration (15s, 30s, 60s or 120s), then Generate Audio and Download Audio. For narration use a speech model such as Minimax Speech Turbo.

* *Example:* Slow rising orchestral, dawn mood
* *You should see:* A music file saved on your computer.

### Step 6: Cut the film together on the timeline

Click New project, open the Edit tab and import every clip and the music. Drag clips onto a video track in story order and the music onto an audio track, trimming with B and turning Snap on with S.

* *You should see:* The clips play in story order with music underneath.

### Step 7: Export the short film

Open the Export tab, pick a Preset and the Aspect ratio that matches your clips, such as 16:9. Try Draft first, then Standard or High Quality, and click Render.

* *Example:* Standard, 30 fps, 16:9
* *You should see:* Open Export on the latest job opens the MP4 in a new browser tab, and it plays start to end.

## Launch It

- Sell the planning too: a storyboard PDF shot sheet is a deliverable a client can approve before any clips are generated.
- Offer short branded story films or trailers, delivered scene by scene so one shot can be redone alone.
- Pin a short film on your own channel and cut the same scenes into vertical teasers later.

## Exercises

- Easy: Generate and save a 4-frame storyboard from a three-sentence story. Success: frames are in a sensible order and you exported a copy.
- Medium: Send the board to Cinema Templates and generate two scenes with start images. Success: the banner shows the right frame count and both clips play.
- Hard: Finish a 3-scene film with Suno music and export at Standard. Success: the MP4 plays start to end with scenes in order and music underneath.

---

## Reference

**Best for:** Beginners with a story or idea who want a multi-shot film without cameras: story first, then shots, then one edited video.

## What you need

- A MuAPI key saved in Settings -> API keys (generation uses your own MuAPI credits; cost per model is not documented in the app)
- An OpenAI key in Settings -> API keys if you want Storyboard Studio to write a custom story plan (without it the studio uses a generic story-arc template and tells you so)
- A story idea in a few sentences: who, where, what happens, how it ends
- One clear image per shot to use as a start frame (Cinema Templates need a start image for most cinematic templates; images up to 10MB)

## Steps

### Step 1: Write your story idea and let Storyboard Studio plan the shots.

**Studio:** Storyboard Studio

**Buttons:** Describe your storyboard, Generate storyboard, Total length, Frames

Open Storyboard Studio at #/storyboard. In 'Describe your storyboard' type your story in plain words, for example 'A 30-second film: a lone runner climbs a misty ridge at dawn, the city wakes below, she reaches the top'. A phrase like '30 second' sets the length. Optionally open Customize and set Total length (6 to 300 seconds, default 60) and Frames (3 to 12), and fill 'Characters, setting and look' so people and places stay the same in every frame. Click Generate storyboard. If you need help writing the story first, the Academy lesson 'Screenplay and story' in the AI Filmmaking track covers it.

**Result:** A board of 3 to 12 frames, each with a shot, camera, seconds, 'What we see' and notes.

**Next:** Stay in Storyboard Studio and edit the frames in step 2.

### Step 2: Edit the frames, draw them and save the board.

**Studio:** Storyboard Studio

**Buttons:** What we see, Generate all frames, Retry failed, Save

On the board, fix each frame's 'What we see', Camera, Seconds and notes. Click Generate all frames to draw the images (use Retry failed if a frame fails). Type a Project name and click Save. Saved boards live only in your browser, so also use Export (PDF shot sheet, CSV shot list or JSON) to keep a copy. Storyboard frames are still pictures, not video.

**Result:** A saved storyboard with drawn frames that match your story.

**Next:** Click 'Send to video studio' (the button in the toolbar). It opens Cinema Templates with your storyboard loaded. This button sends the text plan and does not carry large inline images, so keep your frame pictures for step 3.

### Step 3: Open the storyboard in Cinema Templates and choose a template.

**Studio:** Cinema Templates

**Buttons:** Storyboard Loaded, Clear, Quick Mode

Cinema Templates opens with a 'Storyboard Loaded' banner showing your project name and the number of frames, and the toast 'Storyboard applied to template' appears. Your frames become the scenes in the Scene Timeline. If the banner is missing, go back and click 'Send to video studio' again. Pick a template card such as Cinematic Short Film (or Brand Film), choose Quick Mode, and fill the template fields (Genre, Story Premise and Tone for Cinematic Short Film). Click Clear on the banner only if you want to drop the storyboard.

**Result:** A template screen with your storyboard scenes loaded and the template fields filled in.

**Next:** Stay on this screen and generate in step 4.

### Step 4: Add a start image and generate the clip.

**Studio:** Cinema Templates

**Buttons:** Media Sources, Generate, Download

Under Media Sources add a start image (your storyboard frame picture or any clear image); most cinematic templates need one and show 'Please upload an image before generating.' without it. Leave the AI Enhancer on and read the Enhanced Prompt in the Output panel. Click Generate and wait, then use Download. A template's story length (for example 90 seconds for Cinematic Short Film) describes the story, not the clip: the real clip length depends on the model, so generate your scenes one at a time and join them later in Timeline.

**Result:** One generated cinematic clip for a scene, saved on your computer.

**Next:** Repeat steps 3 and 4 for each scene you want. Download each clip (or find it in Library) and import it in the Timeline Editor in step 7.

### Step 5: Optional: shoot extra single shots with real camera controls.

**Studio:** Cinema Studio

**Buttons:** Start frame, Use This Setup, Generate, Download

Open Cinema Studio at #/cinema when you want one shot with your own camera choices. Switch to Video, type your scene in the prompt box, optionally attach a Start frame, open the Quick camera builder, pick Movement and Film Look and press Use This Setup. Then generate the shot (the generate button's tooltip is 'Generate cinema shot') and use Download. Camera, lens and movement are added to your prompt as words, not as physical settings. Cinema Studio has no extend or edit tools.

**Result:** Extra cinematic clips saved on your computer.

**Next:** There is no one-click button from Cinema Studio to Timeline Editor. Download the clip (or find it in Library), then import it in step 7.

### Step 6: Make a music track (and optional narration) for the film.

**Studio:** Audio Studio

**Buttons:** Suno Create Music, Style, Generate Audio, Download Audio

Open Audio Studio at #/audio. Choose Suno Create Music, describe the mood of your film, pick a Style and a Duration (15s, 30s, 60s or 120s; you cannot type an exact length), then click Generate Audio. Play it and click Download Audio. For narration, pick a speech model such as Minimax Speech Turbo, type the words and generate again.

**Result:** A music file (and optional voice file) saved on your computer.

**Next:** Download Audio, then import the file in the Timeline Editor in step 7. You can trim it there.

### Step 7: Import your clips and music and cut them together.

**Studio:** Timeline Editor

**Buttons:** New project, Project name, Edit, Add Track, Music Tool

Open Timeline Editor at #/timeline and click New project, type a Project name and open it, then go to the Edit tab. In the media pool click the import button at the bottom (tooltip 'Import media files') or double-click empty space in the pool, and pick all your downloaded clips and the music file. Drag the clips onto a video track in story order and the music onto an audio track (Add Track if you need another one). Press Space to play and use the Blade tool (B) to trim. Turn Snap on (S) to avoid small gaps.

**Result:** Your whole film laid out on the timeline with music underneath.

**Next:** Stay in Timeline Editor and open the Export tab.

### Step 8: Export the film as an MP4.

**Studio:** Timeline Editor

**Buttons:** Export, Preset, Frame Rate, Aspect ratio, Render

Open the Export tab. Choose a Preset (Draft 720p, Standard 1080p or High Quality 4K; default Standard), a Frame Rate (24, 30 or 60; default 30) and the Aspect ratio that matches your clips, for example 16:9. Try Draft first for a quick check, then Standard or High Quality for the final. Click Render and wait for the progress to finish.

**Result:** You have a finished short film video, an MP4 you can play and download. The finished job appears in the Export tab progress area, where you click Open Export on the latest job: the finished video opens in a new browser tab, and you save it from there with your browser's download or Save video as option.

**Next:** This is the end of the journey. Render Studio (#/render) is a separate tool for re-exporting one finished video and is not needed here.

## Checkpoints

- After step 1: the frames tell your story in a sensible order.
- After step 2: the board is saved and exported as a backup.
- After step 3: the 'Storyboard Loaded' banner shows the right project name and frame count.
- After step 4: each clip downloads and plays.
- After step 7: the clips play in story order with music underneath.
- After step 8: the exported MP4 plays from start to end.

## Troubleshooting

- **'Describe what you want to make first.' in Storyboard Studio** Type a description in 'Describe your storyboard' (or a title or subject) before pressing Generate storyboard.
- **'Storyboard planned from a template. Add an OpenAI key in Settings for a custom story.'** This is expected without an OpenAI key. Edit the frames by hand or add an OpenAI key in Settings -> API keys.
- **A frame shows 'Failed. Try again.'** Click Regenerate on that frame or Retry failed, and check your key and credits.
- **Cinema Templates opens without the 'Storyboard Loaded' banner** Go back to Storyboard Studio, make sure at least one frame has a description, and click 'Send to video studio' again.
- **'Please upload an image before generating.' in Cinema Templates** Attach a start image under Media Sources, then click Generate.
- **Cinema Studio does nothing when I press generate** The prompt box is empty. Type a scene description and try again.
- **My saved storyboard is gone** Saved boards live in your browser storage. Open the 'Saved storyboards' list or type the project name and click Load, and use Export (JSON or PDF) as a backup.
- **The Render button in Timeline Editor is greyed out** Add at least one clip to the timeline in the Edit tab first.

## Tips

- Fill 'Characters, setting and look' in Storyboard Studio so people and places stay the same in every frame.
- Keep the story to 3 to 6 frames for a first film.
- Generate each scene separately and join them in Timeline; do not expect one long clip.
- Download important results soon after generating; Library also keeps everything you generate.
