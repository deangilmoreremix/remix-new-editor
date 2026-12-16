// Hand-written Academy lessons for track 23 (Start-to-Finish Workflows).
// Facts come from src/data/askJourneys/<id>.json; the voice follows the older tracks.
export default {
  "explainer-promo": {
    "title": "Ship an Explainer or Launch Film Without Filming",
    "summary": "Turn an idea or your website into a finished MP4 explainer or promo, rendered in your own browser, by choosing the right one of two studios.",
    "time": "~40 minutes",
    "problem": "A founder launches Friday with no footage and no animator. She has an idea (three metrics and a headline) and a live website. Pick the wrong studio and you get something generic, so you need to know which tool fits which starting point.",
    "concept": [
      "Two alternative paths, not a pipeline: Video Agent for an idea or data, Motion Director for a film of your real website.",
      "Both run on your own OpenAI key from Settings -> API keys; check it with Test before you start.",
      "Video Agent plays the animation live, so you tune it by chatting instead of regenerating.",
      "The agent invents data you do not give it, so type exact text, colors and numbers in the prompt.",
      "Motion Director needs the full website address and a length, or it defaults to 20 seconds (films run 5 to 90).",
      "Both render the MP4 inside your browser tab, so keep the tab open and in front."
    ],
    "steps": [
      {
        "title": "Describe your animation in Video Agent",
        "studio": "video-agent",
        "body": "Open Video Agent from the Agents group and type exactly what should appear in 'What do you want to create?'. Include the words, colors and numbers, because the agent invents data you leave out.",
        "example": "Navy background, white headline Launching Friday, bar chart 120, 240, 480",
        "expect": "The agent writes the animation and it starts playing in the live preview.",
        "feature": "describe-your-animation"
      },
      {
        "title": "Tune the preview by chatting",
        "studio": "video-agent",
        "body": "Ask for one change at a time in 'Tune your animation...'. To point at a problem, click 'Use current frame of Preview as image in chat', and type exact values if a chart is wrong.",
        "example": "Make the bars teal and slow the headline fade",
        "expect": "The preview shows the right text and colors before you spend time polishing.",
        "feature": "follow-up-chat-tune-your-animation"
      },
      {
        "title": "Set length and render the MP4",
        "studio": "video-agent",
        "body": "Open Settings and set Duration (frames) and FPS; length is frames divided by FPS. Close it, click Render & Download, keep the tab open and in front, then click Download video.",
        "example": "450 frames at 30 FPS is 15 seconds",
        "expect": "The button becomes Download video and the status usually reads 'Saved to your library'.",
        "feature": "render-and-download"
      },
      {
        "title": "Brief Motion Director with your site",
        "studio": "motion-director",
        "body": "Path B is an alternative to steps 1 to 3, for when you have a website. Type #/motion-director in the address bar (it is not in the side menu), write your full address and a length in 'Describe your motion video', pick an Aspect ratio and click Generate. A SmartVideo GO plan is required.",
        "example": "Make a 30 second launch film for https://your-product.com",
        "expect": "The director starts reading your site and planning the film.",
        "feature": "describe-your-motion-video-chat-composer"
      },
      {
        "title": "Answer the director and approve the storyboard",
        "studio": "motion-director",
        "body": "If the director asks which look to use, choose Use Ink Press, Let the director pick shots or Work it out together. In the guided flow confirm with Looks right - next, Use my recommendation and Looks right - write the storyboard. Type any changes.",
        "example": "Use Ink Press",
        "expect": "A built film plays in the chat result card.",
        "feature": "storyboard-planning-with-your-options"
      },
      {
        "title": "Edit and export the film",
        "studio": "motion-director",
        "body": "Click Open in Motion Workbench, fix text with the Edit agent, then click Export video. Tick Fast draft (720p) for a quick check or Without music if you want silence, and keep the tab open.",
        "example": "make the headline bigger",
        "expect": "The export shows 'Exported' and offers the MP4 to show or download; it plays start to end.",
        "feature": "export-video"
      }
    ],
    "launchIt": [
      "Sell the outcome: a launch film or animated explainer delivered as an MP4 (Motion Director offers 16:9, 9:16 and 1:1).",
      "Ask clients for exact copy, colors and numbers up front so the first draft is usable.",
      "Make a launch film or animated chart for each release of your own product to feed your channel."
    ],
    "exercises": [
      "Easy: In Video Agent, start from the Metric counters chip and use three real numbers. Success: the preview shows your numbers.",
      "Medium: Build a 15 second Video Agent animation with a logo from a public web address and download it. Success: the MP4 plays with the logo.",
      "Hard: Make one announcement both ways, Video Agent and Motion Director from your site. Success: two MP4s plus a three-line note on when to use each."
    ]
  },
  "photo-to-clip": {
    "title": "Make a Still Photo Move in a Clean Short Clip",
    "summary": "Take one photo from clean source to a downloaded animated clip, and learn when to use Animate Studio or Video Studio.",
    "time": "~30 minutes",
    "problem": "A shop owner has one great product photo and a client wants it moving by tonight. Text-only prompts give random results, but a photo fixes the first frame. The skill is a clear image, one simple move and a cheap test before you spend on high resolution.",
    "concept": [
      "Image Studio and Edit Studio only prepare the photo; skip them if it is already clean.",
      "Animate Studio is the simple route for one photo; Video Studio adds keyframes, more models, aspect ratio and Extend.",
      "Nothing hands off automatically: download the photo, then upload it in the animation studio.",
      "Describe the motion in one sentence, such as 'Slow orbit around the product, soft studio light'.",
      "You need a MuAPI key in Settings -> API keys and a signed-in account; generation uses your own MuAPI credits.",
      "Test at 5 seconds and 480p first, then rerun at 720p or 1080p once the motion is right."
    ],
    "steps": [
      {
        "title": "Create the photo in Image Studio (optional)",
        "studio": "image",
        "body": "If you have no photo, type a simple specific sentence in 'Describe the image you want to create', set the Aspect Ratio for where you will post, click Generate and then Download. Skip this if you already have a photo.",
        "example": "a red fox in a snowy forest, soft morning light",
        "expect": "An image file on your device, also in History and the Library.",
        "feature": "text-to-image"
      },
      {
        "title": "Clean the photo in Edit Studio (optional)",
        "studio": "edit",
        "body": "Click a tool card such as Remove Background, upload under 'Source image' (10MB max), click Apply Edit and check the Compare slider. Download the result, then upload it in the animation studio.",
        "example": "Remove Background on a product photo",
        "expect": "A cleaned-up image with an obvious subject, saved on your device.",
        "feature": "remove-background"
      },
      {
        "title": "Animate the photo in Animate Studio",
        "studio": "animate",
        "body": "Choose the 'Upload image' tab, add a JPEG, PNG or WebP under 10MB, write a Motion Prompt or tap a suggestion chip, and pick 5 seconds and 480p for a fast first test. Leave the model on Seedance Lite and click Animate.",
        "example": "Slow orbit around the product, soft studio light",
        "expect": "A 5 second clip appears in the result card, starting from your photo.",
        "feature": "motion-prompt-and-suggestion-chips"
      },
      {
        "title": "Or animate it in Video Studio for more control",
        "studio": "video",
        "body": "Attach the photo as the start frame so the workflow switches to 'Animate image'. Use 'Select AI video model' to set model, aspect ratio, duration and resolution, then click Generate. Choose this when you need Keyframes (start + end).",
        "example": "Camera pushes in slowly",
        "expect": "A generated clip on the Video Studio result screen, starting from your photo.",
        "feature": "animate-image-image-to-video"
      },
      {
        "title": "Check the clip and try another take",
        "studio": "video",
        "body": "Play it and check the subject still looks like your photo. If the motion is wrong, click Regenerate, shorten the prompt to one simple move, or in Animate Studio run Animate again with a new Motion Prompt. Extend only shows when the model has a continuation model.",
        "expect": "The subject matches your photo and the motion matches what you asked for."
      },
      {
        "title": "Download your finished clip",
        "studio": "video",
        "body": "Click Download on the result screen (Animate Studio has it in the result card). Earlier results are also kept in History and the Library.",
        "expect": "The downloaded file plays on your device.",
        "feature": "result-actions"
      }
    ],
    "launchIt": [
      "Sell moving versions of photos clients already own, as a small package of clips with one retry on motion.",
      "Show the still photo next to the clip; the subject staying recognizable is your proof.",
      "Turn each new photo you publish into a 5 second moving version for your own stories or reels."
    ],
    "exercises": [
      "Easy: Animate one photo in Animate Studio at 5 seconds and 480p. Success: the clip plays and the subject looks like your photo.",
      "Medium: Animate the same photo with two different Motion Prompts and compare. Success: you download the better clip and say why.",
      "Hard: Make a photo in Image Studio, remove its background in Edit Studio, then animate it in Video Studio. Success: one clip starts from your edited image."
    ]
  },
  "product-ad": {
    "title": "Turn One Product Photo Into a Finished Video Ad",
    "summary": "Go from a single product photo to an exported MP4 ad with motion, music or voice-over, using four studios in the right order.",
    "time": "~45 minutes",
    "problem": "A seller has one photo of a candle on a messy desk and wants a short moving ad. Filming means lights and a day of work. Here you clean the shot, animate it, add sound, then assemble and export, because a bad product shot is cheapest to fix at the start.",
    "concept": [
      "The order is Product Shot Studio, Animate Studio, Audio Studio, Timeline Editor: picture, motion, sound, assembly.",
      "No studio hands off to the next, so download each file and import it in the next one.",
      "Fix the shot first: show the whole product on a plain background, and try the 'Studio white background' scene.",
      "Test cheap: animate at 5 seconds and 480p, export a Draft, and spend on quality only for the final.",
      "Keep music and voice on separate audio tracks so you can fix each one alone.",
      "Every generation uses your own MuAPI credits, so save a MuAPI key in Settings -> API keys first."
    ],
    "steps": [
      {
        "title": "Make a clean product shot",
        "studio": "commercial",
        "body": "Open Product Shot Studio at #/commercial with the toggle on Product shot, upload your photo under Product Media and keep the scene 'Studio white background'. Click Generate Product Shot, then Download.",
        "example": "One sharp photo with the whole product visible on a plain background",
        "expect": "The whole product is visible, not cropped or distorted.",
        "feature": "product-media-upload"
      },
      {
        "title": "Animate the product shot",
        "studio": "animate",
        "body": "Choose Upload image, add the shot and describe what moves in Motion Prompt. Use Duration 5 and Resolution 480p for the test, click Animate, then Download; make 2 or 3 clips from different shots for a longer ad.",
        "example": "camera slowly pushes in, soft light sweeps across the product",
        "expect": "The motion looks right at 5 seconds and 480p before you spend more.",
        "feature": "motion-prompt-and-suggestion-chips"
      },
      {
        "title": "Create music or a voice-over",
        "studio": "audio",
        "body": "For music choose Suno Create Music, describe it, pick a Style and a Duration (15s to 120s) and click Generate Audio. For speech keep Minimax Speech Turbo, type your sentence, choose a Voice and generate. Click Download Audio.",
        "example": "Upbeat acoustic track, 30s",
        "expect": "You can play the music or voice and it is downloaded.",
        "feature": "prompt"
      },
      {
        "title": "Build the ad on the timeline",
        "studio": "timeline",
        "body": "Click New project, name it and open the Edit tab. Import your clips and audio with the import button, drag clips in order onto a video track, and use Add Track so music and voice sit on separate audio tracks.",
        "example": "Press Space to play and B to cut",
        "expect": "The clips play in order and the audio is on its own track.",
        "feature": "import-media-files"
      },
      {
        "title": "Export the ad as an MP4",
        "studio": "timeline",
        "body": "Open the Export tab, pick a Preset (Draft 720p, Standard 1080p, High Quality 4K), a Frame Rate and an Aspect ratio such as 9:16, then click Render. Do a Draft first and Standard for the final. Render stays grey until a clip is on the timeline.",
        "example": "Standard, 30 fps, 9:16",
        "expect": "Open Export on the latest job opens the finished MP4 in a new browser tab, with picture and sound.",
        "feature": "export-tab"
      }
    ],
    "launchIt": [
      "Sell a product ad service: the client sends one sharp photo and a motion idea, you deliver an MP4 in their platform's ratio.",
      "Offer variants such as another scene or music-only versus voice-over so clients can test.",
      "For your own shop, keep a folder per product with the shot, clips and audio so you can re-export later."
    ],
    "exercises": [
      "Easy: Make a clean shot in Product Shot Studio. Success: the whole product is visible, not cropped or distorted, and it is downloaded.",
      "Medium: Animate the shot for 5 seconds and add a Suno track on its own audio track. Success: the clip plays with music audible.",
      "Hard: Build a 15 to 20 second vertical ad from two or three shots with music, exported at 9:16 Standard. Success: the MP4 plays vertically with picture and sound."
    ]
  },
  "short-film": {
    "title": "Direct a Multi-Shot Short Film From One Story Idea",
    "summary": "Plan a story as frames, generate cinematic clips scene by scene, add music and cut it all into one exported short film.",
    "time": "~60 minutes",
    "problem": "You have a story: a runner climbs a misty ridge at dawn while the city wakes below. One long prompt gives one random clip, not a film. So plan the shots first, generate each scene separately, add music and join them, and any single scene can be redone.",
    "concept": [
      "The order is Storyboard Studio, Cinema Templates, optional Cinema Studio, Audio Studio, Timeline Editor.",
      "Fill 'Characters, setting and look' so people and places stay the same in every frame; keep a first film to 3 to 6 frames.",
      "'Send to video studio' sends the text plan, and frame pictures are not confirmed to come along, so add a start image per scene yourself.",
      "An OpenAI key lets Storyboard Studio write a custom plan; without one it uses a generic story arc. Generation needs a MuAPI key.",
      "A template's story length describes the story, not the clip, so generate scenes one at a time and join them in Timeline.",
      "Saved storyboards live only in your browser; export a PDF, CSV or JSON copy and download each clip right away."
    ],
    "steps": [
      {
        "title": "Write the story and generate the board",
        "studio": "storyboard",
        "body": "Type your story in 'Describe your storyboard'; a phrase like '30 second' sets the length. Optionally open Customize for Total length and Frames and fill 'Characters, setting and look', then click Generate storyboard.",
        "example": "A 30-second film: a lone runner climbs a misty ridge at dawn, the city wakes below",
        "expect": "A board of 3 to 12 frames, each with a shot, camera, seconds and 'What we see'.",
        "feature": "describe-and-generate-a-storyboard"
      },
      {
        "title": "Edit, draw and save the frames",
        "studio": "storyboard",
        "body": "Fix each frame's 'What we see', Camera and Seconds, click Generate all frames (Retry failed if one fails), type a Project name and Save. Boards live only in your browser, so Export a PDF, CSV or JSON copy, then click 'Send to video studio'.",
        "expect": "A saved board whose frames tell your story in a sensible order.",
        "feature": "save-load-and-export"
      },
      {
        "title": "Open the board in Cinema Templates",
        "studio": "cinema-template",
        "body": "Check the 'Storyboard Loaded' banner shows the right project name and frame count. Pick Cinematic Short Film, choose Quick Mode and fill Genre, Story Premise and Tone.",
        "example": "Genre: adventure, Tone: hopeful",
        "expect": "The banner shows your project name and frame count, and your frames appear in the Scene Timeline.",
        "feature": "storyboard-hand-off"
      },
      {
        "title": "Add a start image and generate each scene",
        "studio": "cinema-template",
        "body": "Add a start image under Media Sources (a frame picture or any clear image); most cinematic templates need one. Leave the AI Enhancer on, click Generate and Download, then repeat steps 3 and 4 for each scene.",
        "expect": "Each scene clip downloads and plays.",
        "feature": "media-sources-and-routing"
      },
      {
        "title": "Make the music track",
        "studio": "audio",
        "body": "Choose Suno Create Music, describe the film's mood, pick a Style and a Duration (15s, 30s, 60s or 120s), then Generate Audio and Download Audio. For narration use a speech model such as Minimax Speech Turbo.",
        "example": "Slow rising orchestral, dawn mood",
        "expect": "A music file saved on your computer.",
        "feature": "style-music"
      },
      {
        "title": "Cut the film together on the timeline",
        "studio": "timeline",
        "body": "Click New project, open the Edit tab and import every clip and the music. Drag clips onto a video track in story order and the music onto an audio track, trimming with B and turning Snap on with S.",
        "expect": "The clips play in story order with music underneath.",
        "feature": "import-media-files"
      },
      {
        "title": "Export the short film",
        "studio": "timeline",
        "body": "Open the Export tab, pick a Preset and the Aspect ratio that matches your clips, such as 16:9. Try Draft first, then Standard or High Quality, and click Render.",
        "example": "Standard, 30 fps, 16:9",
        "expect": "Open Export on the latest job opens the MP4 in a new browser tab, and it plays start to end.",
        "feature": "export-tab"
      }
    ],
    "launchIt": [
      "Sell the planning too: a storyboard PDF shot sheet is a deliverable a client can approve before any clips are generated.",
      "Offer short branded story films or trailers, delivered scene by scene so one shot can be redone alone.",
      "Pin a short film on your own channel and cut the same scenes into vertical teasers later."
    ],
    "exercises": [
      "Easy: Generate and save a 4-frame storyboard from a three-sentence story. Success: frames are in a sensible order and you exported a copy.",
      "Medium: Send the board to Cinema Templates and generate two scenes with start images. Success: the banner shows the right frame count and both clips play.",
      "Hard: Finish a 3-scene film with Suno music and export at Standard. Success: the MP4 plays start to end with scenes in order and music underneath."
    ]
  },
  "social-shorts": {
    "title": "Produce Captioned Vertical Shorts for TikTok and Reels",
    "summary": "Go from a trending prompt idea to a captioned, vertical MP4 short you can post, using Viral, Video, Video Tools and Timeline.",
    "time": "~40 minutes",
    "problem": "A small brand must post vertical shorts weekly, but the team runs out of ideas, clips come out in the wrong shape and many feeds autoplay silently. Start from a proven prompt, generate in 9:16, add captions, then cut and export vertical.",
    "concept": [
      "The order is Viral Studio, Video Studio, optional AI Clipping, AI Captions, Timeline Editor.",
      "Viral Studio only shows prompts; 'Create This Style' opens Video Studio with the prompt filled in.",
      "Set 9:16 at generation time; if it is missing, the model does not support it, so choose another model.",
      "Video Tools generates nothing and needs full account access: AI Clipping cuts a long video (50 MB max), AI Captions (Vadoo) adds captions.",
      "Nothing hands off to Timeline, so download each file and import it there."
    ],
    "steps": [
      {
        "title": "Pick a trending prompt idea",
        "studio": "viral",
        "body": "Click Videos, use search or a category such as Product Ads or Cinematic, and open a card you like. Click Create This Style to fill Video Studio, or Copy Prompt to paste it yourself.",
        "example": "Category: Product Ads",
        "expect": "The prompt is copied or already filled into Video Studio.",
        "feature": "create-this-style"
      },
      {
        "title": "Generate a vertical clip",
        "studio": "video",
        "body": "Keep the prompt to one subject and one action and set Aspect ratio to 9:16. Click Generate, then Download, and repeat to make 2 to 4 clips; attach a start frame for more predictable results.",
        "expect": "The clip is vertical (9:16) and plays.",
        "feature": "text-to-video"
      },
      {
        "title": "Cut a long video into clips (optional)",
        "studio": "videotools",
        "body": "Only if you have a long video of your own, open Video Tools, choose AI Clipping, upload it under Source Video (50 MB or less), click Process Video and then Download Video.",
        "expect": "The result player shows the processed video, and Download Video saves it to your device.",
        "feature": "ai-clipping"
      },
      {
        "title": "Add animated captions",
        "studio": "videotools",
        "body": "Choose AI Captions (Vadoo), upload a clip under Source Video, click Process Video and then Download Video. The page has no language or caption-style settings. Captions matter because many feeds autoplay silently.",
        "expect": "Captions are readable on the clip.",
        "feature": "ai-captions-vadoo"
      },
      {
        "title": "Assemble the clips on the timeline",
        "studio": "timeline",
        "body": "Click New project, open the Edit tab and import your downloaded files. Drag clips onto a video track, press B to cut slow parts, and keep music on its own track with Add Track or the Music Tool.",
        "expect": "The clips play in order with no gaps.",
        "feature": "import-media-files"
      },
      {
        "title": "Export the vertical video",
        "studio": "timeline",
        "body": "In the Export tab set Aspect ratio to 9:16, Preset to Standard and Frame Rate to 30, then check the Contain or Cover fit so the picture fills the frame. Click Render, then Open Export on the latest job to open the MP4 in a new browser tab.",
        "example": "9:16, Standard, 30 fps",
        "expect": "The exported MP4 opens in a new tab, is vertical and plays with sound.",
        "feature": "export-tab"
      }
    ],
    "launchIt": [
      "Sell a weekly short-form package: you bring ideas, clips, captions and export, they approve and post.",
      "Run one Viral prompt in two models and post the stronger clip.",
      "For your own channel, make 2 to 4 clips per prompt, caption them all and post the best cut."
    ],
    "exercises": [
      "Easy: Open a Video prompt from Viral Studio in Video Studio. Success: the prompt is in the box and a 9:16 clip generates.",
      "Medium: Generate two 9:16 clips and caption one with AI Captions (Vadoo). Success: the captions are readable with sound off.",
      "Hard: Build a 15 second vertical short from three clips with music and captions at 9:16, Standard, 30 fps. Success: it plays in order with sound."
    ]
  },
  "talking-video": {
    "title": "Make a Photo Speak Your Script With Lip Sync",
    "summary": "Turn a portrait and a written script into a finished talking video by building the voice first and syncing it second.",
    "time": "~40 minutes",
    "problem": "A coach wants weekly tip videos but hates being on camera. A photo and a script can be enough, but the sync studios cannot take typed text; they run on an audio file. So the order is portrait, voice, sync, then check the mouth before you download.",
    "concept": [
      "The order is Image Studio, optional Character Studio, Audio Studio, then Lip Sync Studio or Avatar Studio.",
      "Lip Sync Studio and Avatar Studio are alternatives; Avatar Studio is a simpler single form with Kling Avatar models.",
      "A clear, front-facing, well-lit portrait and clean speech help the mouth match the audio.",
      "Character Studio only keeps the same person in a new outfit or scene, so skip it for a one-off video.",
      "Keep audio under 60 seconds, test a short line first, and get permission for any face and voice."
    ],
    "steps": [
      {
        "title": "Make a portrait (or use your own)",
        "studio": "image",
        "body": "If you have no clear front-facing portrait, describe one in 'Describe the image you want to create', click Generate and then Download. Front-facing, clear, well-lit faces work best for lip sync.",
        "example": "a front-facing portrait with the face clearly visible",
        "expect": "A portrait image file on your device.",
        "feature": "text-to-image"
      },
      {
        "title": "Keep the same person across images (optional)",
        "studio": "character",
        "body": "Upload a clear face under Reference Face and describe clothes and place in Character Description, not the face. Leave the model on Flux PuLID, click Generate Character and Download.",
        "example": "wearing a navy blazer, in a bright office",
        "expect": "A portrait of the same person on your device.",
        "feature": "reference-face"
      },
      {
        "title": "Create the narration",
        "studio": "audio",
        "body": "Choose a speech model (default Minimax Speech Turbo) and type the exact words in the Prompt box. Click Generate Audio, press Play to listen, then Download Audio; keep it under 60 seconds.",
        "example": "Welcome. Here is this week's tip.",
        "expect": "You played it and it says the right words.",
        "feature": "prompt"
      },
      {
        "title": "Make the portrait talk in Lip Sync Studio",
        "studio": "lipsync",
        "body": "Set Input to Portrait Image, click Upload portrait image and Upload audio file, and wait for the check marks. Pick a model (Infinite Talk is preselected) and click Generate.",
        "example": "Portrait under 10MB, audio under 10MB",
        "expect": "Both uploads show a check mark with the file name and a talking video appears.",
        "feature": "portrait-image-mode"
      },
      {
        "title": "Or use Avatar Studio instead",
        "studio": "avatar",
        "body": "Choose a model at the top (default LTX LipSync), upload the portrait under 'Source Video/Image' and narration under 'Audio (for lip sync)'. Leave Native Audio off and click 'Generate Avatar Video'.",
        "expect": "A talking avatar video on the Avatar Studio page.",
        "feature": "audio-for-lip-sync"
      },
      {
        "title": "Check the mouth match and download",
        "studio": "lipsync",
        "body": "Play the video and check the face looks like your photo and the mouth follows the audio. If not, click Regenerate, use a clearer portrait or cleaner speech, or try another model. Then click Download (Download Video in Avatar Studio).",
        "expect": "The finished video plays and the downloaded file plays on your device.",
        "feature": "result-actions"
      }
    ],
    "launchIt": [
      "Sell presenter videos for people who will not film themselves: tips, welcomes, course intros.",
      "Confirm in writing that you have permission for the face and any voice used.",
      "Build a series on your own channel with one portrait and a new short script each week."
    ],
    "exercises": [
      "Easy: Generate a 10 second narration in Audio Studio. Success: it says exactly your script and is downloaded.",
      "Medium: Make a talking video in Lip Sync Studio from a front-facing portrait. Success: both uploads show check marks and the mouth follows the speech.",
      "Hard: Make the same video in Lip Sync Studio and Avatar Studio. Success: two downloads plus a note on which matched the mouth better."
    ]
  },
  "text-to-video": {
    "title": "Go From Idea to Video Clip With Just a Prompt",
    "summary": "Write one clear prompt, pick a model and shape in Video Studio, generate, review and download your first AI video clip.",
    "time": "~25 minutes",
    "problem": "You have an idea but no footage, and your first tries come back wrong: three subjects, five actions, a paragraph of style words. Text-to-video rewards the opposite, one subject and one action. This is the simplest video loop in the app, so learn it first.",
    "concept": [
      "Everything happens in Video Studio; Image Studio is only an optional detour for a first frame.",
      "Write one subject and one action, like 'A slow dolly in on a steaming coffee cup on a wooden table, morning light'.",
      "Only values the chosen model supports are listed; if 9:16 or 16:9 is missing, choose another model.",
      "Attaching an image makes it 'Animate image', where your prompt only describes the motion.",
      "Review is part of the work: Regenerate to compare takes; Extend shows only when a continuation model exists.",
      "You need a MuAPI key in Settings -> API keys and a signed-in account; generation uses your own MuAPI credits."
    ],
    "steps": [
      {
        "title": "Open Video Studio and type one idea",
        "studio": "video",
        "body": "Open Video Studio from the side menu and leave the workflow on 'Text to video'. Click 'Describe the video you want to create' and type one subject doing one action. With no prompt, Generate shows 'Please enter a prompt to generate a video.'",
        "example": "A slow dolly in on a steaming coffee cup on a wooden table, morning light",
        "expect": "Your one-sentence description is in the prompt box and no file is needed.",
        "feature": "text-to-video"
      },
      {
        "title": "Pick a model and video shape",
        "studio": "video",
        "body": "Keep the default model and aspect ratio on a first run, or click 'Select AI video model' and set aspect ratio, duration, resolution and quality. Only values the model supports are listed; if 9:16 or 16:9 is missing, choose another model.",
        "expect": "A model, aspect ratio and duration are set and show on the settings buttons.",
      },
      {
        "title": "Make a first frame (optional)",
        "studio": "image",
        "body": "Type your picture idea in 'Describe the image you want to create', click Generate and Download, then attach it in Video Studio as the start frame. The run becomes 'Animate image' and your prompt only describes motion.",
        "example": "a steaming coffee cup on a wooden table",
        "expect": "An image file saved on your device.",
        "feature": "text-to-image"
      },
      {
        "title": "Generate and review the clip",
        "studio": "video",
        "body": "Click Generate and wait for the progress overlay (it has a cancel option). If a sign-in box appears, sign in, check your MuAPI key is saved and click Generate again. Play the clip, then click Regenerate for another take or shorten the prompt.",
        "expect": "A clip appears on the result screen and in the History strip.",
        "feature": "result-actions"
      },
      {
        "title": "Download your finished video",
        "studio": "video",
        "body": "Click Download on the result screen to save the video. You can also click 'Add AI Captions' or 'Open in Render' first, and play the downloaded file once to check it.",
        "expect": "The downloaded file plays on your device.",
      }
    ],
    "launchIt": [
      "Sell short concept clips, teasers and b-roll for presentations, showing two or three takes per prompt.",
      "Keep a log of prompts that worked, with the model used, so later jobs start from proven wording.",
      "Draft b-roll for your own longer videos and keep only the winners."
    ],
    "exercises": [
      "Easy: Generate one clip from a one-sentence prompt with all defaults. Success: it plays and matches your subject and action.",
      "Medium: Run the same prompt in two different models. Success: two clips downloaded and a one-line note on which looked better.",
      "Hard: Generate from a first-frame image made in Image Studio plus a one-sentence motion prompt. Success: the clip starts from your picture and plays."
    ]
  },
  "ugc-ad-batch": {
    "title": "Build a Batch of UGC Ads With One AI Creator",
    "summary": "Create one AI creator, give them a script and a voice, then repeat with new hooks to produce a testable batch of UGC-style ads.",
    "time": "~60 minutes",
    "problem": "A brand wants five talking-to-camera ads for one product to test different openings. Five random AI faces cannot be compared. A batch works when everything stays constant (face, product, proof, call to action) and you change one thing, usually the hook.",
    "concept": [
      "The order is Character Studio, Video Studio, Audio Studio, Lip Sync Studio, Library, Timeline Editor.",
      "Character Studio has one reference and no training or seed lock, so reuse the same Reference Face and describe clothes and place, not the face.",
      "Write the script like speech: hook, pitch, proof, call to action. For a batch, change only the hook line.",
      "Lip Sync Studio takes a Video clip or a Portrait Image plus your audio; keep each audio file short (under 60 seconds).",
      "No studio hands off to the next; Library saves everything you generate, so collect the batch there and name files by ad number.",
      "Keep the hook in the first 2 seconds, and test each export with sound off and on."
    ],
    "steps": [
      {
        "title": "Make your AI creator",
        "studio": "character",
        "body": "Leave the model on Flux PuLID and upload one clear front-facing face under Reference Face. Describe outfit, place and mood in Character Description, click Generate Character, use Generate Again for variations and Download your favorite.",
        "example": "wearing a casual hoodie, sitting in a car, natural daylight",
        "expect": "A portrait of your creator saved on your computer.",
        "feature": "reference-face"
      },
      {
        "title": "Animate the portrait into a clip",
        "studio": "video",
        "body": "Attach the portrait as the start frame so the workflow becomes 'Animate image'. Describe one action, set the aspect ratio to 9:16 if offered, click Generate and Download.",
        "example": "The creator looks at the camera, smiles and holds up the product",
        "expect": "A short clip of your creator saved on your computer.",
        "feature": "animate-image-image-to-video"
      },
      {
        "title": "Turn your script into a voice-over",
        "studio": "audio",
        "body": "Pick a speech model such as Minimax Speech Turbo, write the exact spoken words in Prompt like a real person talks, Generate Audio and Download Audio. For a batch change only the hook line.",
        "example": "Hook line + same pitch and call to action",
        "expect": "A speech audio file for one ad that does not sound read-aloud.",
        "feature": "prompt"
      },
      {
        "title": "Make your creator say the script",
        "studio": "lipsync",
        "body": "Next to Input choose Video (clip up to 50 MB) or Portrait Image (up to 10 MB), upload it and your audio with Upload audio file, and wait for the check marks. Click Generate, check the mouth against the audio, then Download.",
        "expect": "A talking video where the mouth matches the audio.",
        "feature": "video-mode"
      },
      {
        "title": "Collect the batch from Library",
        "studio": "library",
        "body": "Click Videos, search with 'Search by prompt or model...' and sort by Newest first; use the Audio filter for voice files. Hover each item you need and click Download, then name the files by ad number and hook.",
        "expect": "Your clips and voice files are downloaded to your computer, ready to name by ad.",
        "feature": "search-and-sort"
      },
      {
        "title": "Assemble each ad on the timeline",
        "studio": "timeline",
        "body": "Click New project, import your files and put the talking clip first. Use Add Track for product shots over the pitch and proof, cut with B, and keep the hook in the first 2 seconds.",
        "expect": "One ad plays from hook to call to action.",
        "feature": "tracks"
      },
      {
        "title": "Export the ad, then repeat with a new hook",
        "studio": "timeline",
        "body": "In the Export tab choose a Preset, Frame Rate and Aspect ratio, fix bars with Contain or Cover, click Render, then Open Export. Test with sound off and on, then change only the hook for the next ad.",
        "example": "9:16 if offered",
        "expect": "The MP4 opens in a new browser tab and plays with the right aspect ratio, with sound on and off.",
        "feature": "export-tab"
      }
    ],
    "launchIt": [
      "Sell a test batch of three to five variants of one product with the same creator and a different hook each.",
      "Label every export by ad number and hook line, and report results against that one variable.",
      "Lock the constants, vary one thing and keep the winner; always have permission for any face and voice."
    ],
    "exercises": [
      "Easy: Make one creator portrait in Character Studio from a reference face. Success: it is downloaded and clearly looks like the reference.",
      "Medium: Make one talking clip with an Audio Studio voice and Lip Sync Studio. Success: the mouth matches the audio and the file is downloaded.",
      "Hard: Export three ads sharing face, product and call to action with three hooks. Success: three MP4s named by hook that play with sound off and on."
    ]
  }
};
