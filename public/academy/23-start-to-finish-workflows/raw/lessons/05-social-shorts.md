# Make short videos for TikTok, Reels and Shorts

> You end up with a finished vertical short video (an MP4 exported from the Timeline Editor) with captions, ready to post on TikTok, Reels or YouTube Shorts.

**Best for:** Creators and small businesses who want regular short vertical videos and need ideas, clips, captions and a quick final cut.

## What you need

- A MuAPI key saved in Settings -> API keys (generation and video tools use your own MuAPI credits; cost per model is not documented in the app)
- An account with full access: Video Tools and Render show an upgrade prompt without it
- A topic or a prompt idea (Viral Studio can give you ready-made prompts)
- Optional: a long video of your own (50 MB or less) if you want AI Clipping to cut it into short segments

## Steps

### Step 1: Find a trending prompt idea for your short video.

**Studio:** Smart Video Viral

**Buttons:** Videos, Copy Prompt, Create This Style

Open Smart Video Viral at #/viral. Click Videos to show only video prompts, use the search box or a category such as Product Ads or Cinematic, and click a card you like. Click Copy Prompt to copy the prompt, or click Create This Style to open the right studio with the prompt filled in (for video items this is Video Studio). Viral Studio only shows prompts; it does not generate anything itself. 'Exclude Chinese' is on by default and hides Chinese-language prompts.

**Result:** A prompt you like, copied or already filled into a studio.

**Next:** Click Create This Style to carry the prompt into Video Studio. If you used Copy Prompt, paste it into the prompt box in Video Studio.

### Step 2: Generate a vertical clip in Video Studio.

**Studio:** Video Studio

**Buttons:** Text to video, Aspect ratio, Generate, Download, Add AI Captions

In Video Studio (#/video) check the prompt box ('Describe the video you want to create') holds your prompt. Keep it to one subject and one action. Leave the default model on your first run. Set Aspect ratio to 9:16 for vertical. For more predictable results attach a clear start-frame image and use the 'Animate image' workflow; otherwise stay on 'Text to video'. Press Generate and wait for the result. Use Download to save the clip. You can also press Add AI Captions on the result.

**Result:** A short vertical clip saved on your computer.

**Next:** Download it (or find it in Library). To caption or clean it in Video Tools, upload it there with Source Video. To cut it together, import it in Timeline Editor in step 5. Make 2 to 4 clips by repeating this step.

### Step 3: Optional: cut a long video into short segments with AI Clipping.

**Studio:** Video Tools

**Buttons:** AI Clipping, Source Video, Process Video, Download Video

Use this step only if you already have a long video of your own. Open Video Tools at #/videotools, stay on the Tools tab, click the model button at the top and choose AI Clipping. Under Source Video upload your video (50 MB or less) and press Process Video. When it finishes press Download Video. Video Tools does not generate new clips from text or images.

**Result:** Short segments cut from your long video.

**Next:** Download Video, then import the file in Timeline Editor in step 5.

### Step 4: Add animated captions to a clip.

**Studio:** Video Tools

**Buttons:** AI Captions, Source Video, Process Video, Add AI Captions, Download Video

In Video Tools choose the tool AI Captions (Vadoo), upload your clip under Source Video and press Process Video. You can also press Add AI Captions under the result of another tool when the result is a video file. Then press Download Video. This tool has no visible settings for language or caption style on the page.

**Result:** A captioned video saved on your computer.

**Next:** Download Video, then import the file in Timeline Editor in step 5.

### Step 5: Assemble your clips into one short video.

**Studio:** Timeline Editor

**Buttons:** New project, Project name, Edit, Music Tool, Add Track

Open Timeline Editor at #/timeline and click New project, type a Project name and open it, then go to the Edit tab. In the media pool click the import button at the bottom (tooltip 'Import media files') or double-click empty space in the pool, and pick your downloaded clips. Drag them onto a video track, press B (Blade) to cut out the slow parts and delete them. Add a soundtrack with the Music Tool (click its icon in the sidebar; the M key is Add Marker) or import a track you made in Audio Studio. Use Add Track to keep music on its own audio track.

**Result:** A tight vertical edit of your clips with music on the timeline.

**Next:** Stay in Timeline Editor and open the Export tab.

### Step 6: Export the vertical video.

**Studio:** Timeline Editor

**Buttons:** Export, Preset, Frame Rate, Aspect ratio, Render

Open the Export tab. Set Aspect ratio to 9:16, Preset to Standard and Frame Rate to 30 (these are the guide's quick social cut settings). Check the Contain or Cover fit so the picture fills the frame without bars. Click Render and wait for the progress to finish.

**Result:** You have a finished short vertical video, an MP4 you can play and download. The finished job appears in the Export tab progress area, where you click Open Export on the latest job: the finished video opens in a new browser tab, and you save it from there with your browser's download or Save video as option.

**Next:** This is the end of the journey. Post the file to your platform yourself, or use Publish to Social in Video Studio or Video Tools on a single clip.

## Checkpoints

- After step 1: the prompt is copied or filled into Video Studio.
- After step 2: the clip is vertical (9:16) and plays.
- After step 4: captions are readable on the clip.
- After step 5: the clips play in order with no gaps.
- After step 6: the exported MP4 is vertical and plays with sound.

## Troubleshooting

- **'No prompts match your filters.' in Viral Studio** Click 'Reset All Filters' or widen your search. 'Exclude Chinese' is on by default and may hide results.
- **'Please enter a prompt to generate a video.' in Video Studio** Type a prompt, or attach an image if you want image-to-video.
- **Nothing happens on Generate and a sign-in box appears** Sign in, make sure your MuAPI key is saved in Settings -> API keys and your account has credits, then press Generate again.
- **The 9:16 aspect ratio or the duration I want is missing** The selected model does not support it. Choose another model.
- **Alert 'Upload a source video first' in Video Tools** Upload a video (50 MB or less) under Source Video or pick a Pexels stock video, then press Process Video.
- **The Add AI Captions button is missing on a Video Tools result** It only appears when the result link looks like a video file. Use the AI Captions (Vadoo) tool instead.
- **File is too large in Video Tools** Videos must be 50 MB or less. Trim or compress the clip before uploading.
- **The Render button in Timeline Editor is greyed out** Add at least one clip to the timeline in the Edit tab first.

## Tips

- Prompts in Viral Studio were written for specific models, so results can differ in another model.
- Use one subject and one action per prompt and keep your first test short.
- Add AI Captions before posting for silent autoplay feeds.
- Use the Draft preset for a quick test export and Standard for the final.
