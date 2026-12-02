export default {
  video: {
    title: "Turn a Prompt or One Photo into a Shareable Video Clip",
    summary: "Pick the right Video Studio mode, generate a short clip from text, a photo or existing footage, then caption and publish it.",
    time: "~35 minutes",
    problem: "You run a small shop or channel and need a fresh 6-second clip every day, but you have no footage, no editor and no shoot budget. You lose an hour comparing models and get clips that do not look like your product.",
    concept: [
      "Video Studio picks the mode for you: prompt only is text-to-video, a start image is image-to-video, an uploaded video is video-to-video.",
      "Attaching or clearing media resets the model to the first in that list, so pick your model again afterwards.",
      "Use image-to-video when the subject must look exactly like your picture; the prompt then only describes motion.",
      "The workflow menu holds special jobs: 'Keyframes (start + end)', 'References', 'Edit video', 'Extend uploaded video' and 'Motion transfer'.",
      "Style Preset only appends a phrase like 'cinematic style' to your prompt, so set it to None if it fights your wording.",
      "Keep one subject and one action per prompt, and name the camera move, such as 'slow dolly in'."
    ],
    doIt: [
      "With nothing attached, type 'A barista pours latte art into a white cup, slow dolly in', choose 9:16 and 5s, then press Generate.",
      "Click Regenerate for a second take, keep the better one and Download it right away.",
      "Attach a product photo as the start frame, type 'Slow orbit around the product, soft studio light', and re-pick your model.",
      "Run the same photo and prompt in two models and keep the one that preserves your product's shape.",
      "In the workflow menu choose 'Keyframes (start + end)', attach two frames, and check the clip starts and ends on them.",
      "On the result click 'Add AI Captions', then 'Open in Render' or 'Publish to Social'."
    ],
    launchIt: [
      "Sell a pack of vertical product clips: three client photos animated, captioned and delivered as downloads.",
      "Use text-to-video for b-roll cutaways on your own channel instead of hunting stock footage.",
      "Offer clean-up for footage clients own: run watermark removal and deliver the cleaned copy.",
      "Log which model works best per product type so repeat jobs go faster."
    ],
    exercises: [
      "Easy: generate one 5 second text-to-video clip at 9:16, then Regenerate. Success: two downloads and a reason you prefer one.",
      "Medium: animate one product photo in two models with the same prompt. Success: you name the model that kept the product shape.",
      "Hard: make a 3 clip captioned vertical mini-campaign (photo animation, keyframes, b-roll). Success: three captioned downloads in one look and ratio."
    ]
  },

  cinema: {
    title: "Direct a Film-Look Shot with Real Camera and Lens Choices",
    summary: "Choose a camera body, lens, focal length, movement and film look in Cinema Studio to get a shot that feels shot on location.",
    time: "~35 minutes",
    problem: "Your AI clips look flat and generic. A client asks for a moody trailer shot with anamorphic lenses and a slow push-in, and you do not know how to write that into a prompt, so you burn credits on vague tries.",
    concept: [
      "Cinema Studio writes your camera, lens, focal length, aperture, movement and film look into one long prompt for the model you picked.",
      "Wide 14 to 24mm feels immersive, 85mm at f/1.4 suits portraits, and f/11 keeps everything in focus.",
      "Movement (Dolly In, Orbit, FPV Drone, Dolly Zoom) and Film Look (Moody Noir, Golden Hour) live in the Quick camera builder; press 'Use This Setup'.",
      "These are prompt words only, so models can render the same lens differently; repeat the look in your scene text if needed.",
      "The Video / Image switch lets you test a look as a cheap still before spending on video.",
      "Change one cinematography setting at a time and keep the scene to one shot."
    ],
    doIt: [
      "Write the scene only: 'A detective lights a cigarette under a flickering streetlamp in the rain'.",
      "Open camera settings and choose Studio Digital S35, Vintage Prime, 35mm and f/1.4; check the summary card.",
      "In the Quick camera builder set Movement Dolly In and Film Look Moody Noir, then press 'Use This Setup'.",
      "Set 21:9, pick the model, then the resolution, and generate; wait for 'SHOOTING...' to finish.",
      "Switch to Image, make a still you like, then attach it as the Start frame in Video mode.",
      "Use Copy Prompt and save it as your reusable recipe."
    ],
    launchIt: [
      "Package a hero-shot service: one 21:9 cinematic shot plus a 9:16 cut, with the look recipe documented.",
      "Sell atmospheric b-roll sets in one film look for YouTubers and filmmakers.",
      "Pitch looks as stills first, then animate only the one the client picks.",
      "Download clips as generated; this studio has no extend or edit tools."
    ],
    exercises: [
      "Easy: generate one shot with Golden Hour and Orbit. Success: both appear on the summary card and the warm light is visible.",
      "Medium: render one scene with Classic Anamorphic and again with Warm Cinema Prime. Success: you describe one difference or note the model ignored it.",
      "Hard: make a still, animate it as a Start frame with Dolly Zoom, and save the recipe. Success: a clip, a copied prompt and one improvement note."
    ]
  },

  "cinema-template": {
    title: "Make a Brand Film or Promo from a Template and a Photo",
    summary: "Fill a few questions in a Cinema Template, add a start image, and let the studio write the full cinematic prompt, scene beats and voiceover.",
    time: "~40 minutes",
    problem: "A restaurant, realtor or gym wants a polished promo, but writing a full cinematic prompt, scene structure and voice-over for every client takes longer than the job is worth. You need a repeatable structure from one interview and one photo.",
    concept: [
      "You pick a card (46 templates), answer its questions, and the AI Enhancer builds the Enhanced Prompt, Scene Beats, Voiceover and Negative Prompt.",
      "Quick Mode asks the essentials, Advanced adds fields; switching mode resets the form, so choose it first.",
      "Media decides the route: text is text-to-video, an image is image-to-video, a video is video-to-video, shown by a badge.",
      "Most cinematic templates need a good, well-lit start image.",
      "Video Intent (Tone, Lighting Preset, Color Grade) is saved automatically and is the fastest way to change the feel.",
      "A 90 second template does not mean a 90 second clip; generate scenes separately for long stories."
    ],
    doIt: [
      "Open the Brand Film card in Quick Mode (heart it for Favorites).",
      "Fill Brand Name 'Harbor Bakery', a one-line Brand Story and Core Values 'warmth, patience, craft'.",
      "Under Media Sources add a bright shopfront photo and check the badge reads Image -> Video.",
      "In Video Intent set Tone, Lighting Preset Golden Hour and your Aspect Ratio.",
      "Read the Enhanced Prompt and Scene Beats, trim what does not fit, and edit last because changes elsewhere rebuild it.",
      "Click Generate, Download, and press Save to reopen the project later."
    ],
    launchIt: [
      "Offer a local business promo package: questionnaire, one photo, one template, a clip plus the drafted voiceover text.",
      "Reuse one template across clients in a niche, changing only fields and start image.",
      "For longer pieces, generate scenes separately and assemble them in Render or Timeline.",
      "Add a Movie Poster key-art deliverable (2:3 or 1:1) to film or event projects."
    ],
    exercises: [
      "Easy: fill a Quick Mode template for a made-up brand and generate. Success: a downloaded clip and you can explain the route badge.",
      "Medium: generate one template with two Tone and Lighting combinations. Success: you can show both looks and pick one.",
      "Hard: generate three scenes from Narrative & Story templates and assemble them in Render. Success: one exported clip with three scenes."
    ]
  },

  storyboard: {
    title: "Plan Every Shot Before You Spend a Credit on Video",
    summary: "Turn a one-paragraph idea into a 3 to 12 frame storyboard with shot types, camera moves and narration, then export a client-ready shot sheet.",
    time: "~40 minutes",
    problem: "You pitch a 30-second ad concept and the client replies 'I cannot picture it'. Or you generate clips one by one and the story does not flow and the character changes face. You need to fix the plan before paying for video.",
    concept: [
      "Stage one is the brief and 'Generate storyboard'; stage two is the board with Shot, Camera, Seconds and 'What we see' per frame.",
      "With an OpenAI key the story is custom; without one a generic story arc is used, so edit the frames.",
      "Write the length in the idea ('a 30-second launch ad') and use Customize for type, tone, frames and call to action.",
      "'Characters, setting and look' repeats in every frame; add 'Use the previous frame as a reference' for consistency.",
      "Frames are stills; '▶ Animate' or 'Send to video studio' turns them into video.",
      "Projects save in this browser only, so export JSON or a PDF shot sheet."
    ],
    doIt: [
      "Type 'A 30-second launch ad for a trail-running shoe'; in Customize set Commercial, Upbeat, 6 frames and a call to action.",
      "In 'Characters, setting and look' write 'Mara, 30s, red jacket, short dark hair. Misty ridge at sunrise.' then Generate storyboard.",
      "Edit each 'What we see' to one clear visual and vary shots; use '✨ Start from shot preset' on blanks.",
      "Tick 'Use the previous frame as a reference', click 'Generate all frames', and 'Retry failed' if needed.",
      "Open Compare frames to check Mara matches, and regenerate any frame that drifts.",
      "Check the timeline total, then Save and Export 'PDF shot sheet' and 'JSON'."
    ],
    launchIt: [
      "Sell the storyboard as paid pre-production: client approves the PDF shot sheet before any video is made.",
      "Pitch three boards in different tones (Upbeat, Luxury, Humorous) so the client picks a direction.",
      "Give freelancers the CSV shot list with camera and seconds per shot.",
      "Animate approved key frames or send the board to Cinema Templates."
    ],
    exercises: [
      "Easy: generate a 4 frame board from one line and edit two descriptions. Success: the timeline total is near your target length.",
      "Medium: add a character note, generate all frames with the previous-frame reference, and Compare. Success: you fix one drifting frame.",
      "Hard: make a 6 frame board, export the PDF and JSON, and animate one frame. Success: two files and one clip matching its frame."
    ]
  },

  animate: {
    title: "Bring Any Still Image to Life with Controlled Motion",
    summary: "Write one motion prompt, choose duration and resolution, and turn a product photo, poster or illustration into a 3 to 12 second clip.",
    time: "~30 minutes",
    problem: "You have strong product photos and posters but platforms reward motion and you have no video. Hiring an editor for a slow pan on every image is overkill, and other tools warp the subject or ignore your prompt.",
    concept: [
      "Animate is image-to-video: one image, a Motion Prompt, Duration (3, 5, 10, 12s) and Resolution (480p, 720p, 1080p), then Animate.",
      "The default is Seedance Lite; press the Model button to 'Choose a model', and actually pick one or it falls back silently.",
      "Describe one motion; a chip fills the box only when clicked, and an empty prompt in default mode uses the slow pan.",
      "Test at 5s and 480p first, since the page does not check what each model supports.",
      "Morphing comes from big moves on complex images; use a gentler prompt, shorter length or a Negative Prompt.",
      "Reference, First Last Frame and Omni Reference models need extra inputs, so use Video Studio."
    ],
    doIt: [
      "Choose Upload image and add a clean product photo under 10 MB; check the preview appears.",
      "Click the chip 'Zoom into the subject with gentle focus pull', keep 5s and 480p, and press Animate.",
      "Check the subject stays stable; if it warps, use a subtler move and run again.",
      "Press Model to 'Choose a model', pick another, and compare both clips with the same image and prompt.",
      "Add Negative Prompt 'distortion, flicker', raise to 720p or 1080p for the final, and Download.",
      "Try 'From Photo Studio' with a saved photoshoot and 'Particle dust floating in light beams'."
    ],
    launchIt: [
      "Offer photos-to-motion packs: each product photo becomes a 5 second clip for stories and listings.",
      "Animate your own poster or cover art for a looping visual on your channel.",
      "Turn approved storyboard frames into clips for a pitch reel.",
      "Join several clips in Timeline, since each clip is one move."
    ],
    exercises: [
      "Easy: animate one photo with a chip at 5s and 480p. Success: a downloaded clip where the subject does not warp.",
      "Medium: run one photo and prompt in two models. Success: you name the truer model and raise its resolution for the final.",
      "Hard: animate three product photos with three single motions and join them in Timeline. Success: a 15 second sequence with no distortion."
    ]
  },

  avatar: {
    title: "Build a Talking Spokesperson from One Photo and a Voice Track",
    summary: "Upload a face image and a voice recording in Avatar Studio, choose a model, and produce a captioned talking-presenter video.",
    time: "~30 minutes",
    problem: "You need a presenter for explainers, product intros or lessons, but you do not want to film yourself every time and each retake costs an afternoon. You have a good portrait and a script and want it delivered without a camera.",
    concept: [
      "One form: choose a model, upload 'Source Video/Image' and 'Audio (for lip sync)', then 'Generate Avatar Video'.",
      "Image models (Kling Avatar, Infinite Talk) animate a photo; video models (VEED, Creatify, LatentSync) re-sync a clip.",
      "You bring the audio; text cannot be typed to be spoken, so make the voice in Audio Studio first.",
      "The form shows only what the model needs, so a missing prompt or Native Audio control means a different model.",
      "Generate is not blocked without audio, so check the upload to avoid a wasted run.",
      "To change the look, edit the face in Character Studio or Image Studio first."
    ],
    doIt: [
      "In Audio Studio generate a 20 second narration of your script and download it.",
      "Open Avatar Studio and choose Kling Avatar v2 Standard, or keep the default LTX LipSync for a first test.",
      "Upload a front-facing, well-lit portrait and then the narration; confirm both show.",
      "Click 'Generate Avatar Video', wait for 'Avatar generated successfully!', and check lips and face.",
      "Click '💬 Add AI Captions', wait for the preview, then Download Video or Publish to Social.",
      "Repeat with a second model on the same inputs and keep the cleaner one."
    ],
    launchIt: [
      "Offer a recurring presenter: a client headshot and script become a weekly captioned update.",
      "Create course or tutorial intros with one consistent presenter.",
      "Re-voice existing clips with a video lip sync model when a script changes.",
      "Get permission to use any face or voice, and disclose AI presenters where needed."
    ],
    exercises: [
      "Easy: make a 10 second talking portrait with the default model. Success: the lips follow the audio.",
      "Medium: run the same photo and audio in two models and caption the better. Success: you name the better match and captions update.",
      "Hard: produce a 30 second voiced, captioned spokesperson clip. Success: a download with clean audio and a stable face."
    ]
  },

  lipsync: {
    title: "Dub Any Clip or Make a Portrait Speak with Lip Sync",
    summary: "Use Portrait Image mode to make a photo talk, or Video mode to re-sync a clip to new audio, and choose a resolution that fits.",
    time: "~30 minutes",
    problem: "A client wants their promo in Spanish, or a script changed after the shoot and the voice no longer matches the mouth. Re-filming is costly and subtitles alone feel cheap. Or you only have a headshot that needs to deliver a greeting.",
    concept: [
      "Portrait Image mode turns one photo plus audio into a talking video; Video mode re-syncs the mouth in a clip to new audio.",
      "Switching mode resets the model to the first in that group, so choose mode first, then model.",
      "You supply the audio from Audio Studio; the optional prompt only describes talking style and appears on some models.",
      "Resolution shows only for models that offer it, such as Infinite Talk (480p, 720p) and LTX (up to 1080p).",
      "Clear front-facing faces, clean audio and clips under about 60 seconds give the best results.",
      "History keeps 30 entries in this browser only, so download what matters."
    ],
    doIt: [
      "In Audio Studio create a 20 second greeting without music and download it.",
      "Keep '🖼 Portrait Image', upload a front-facing photo and the audio, and use the default model.",
      "Click 'Generate ✨', check the lips match, and '↓ Download'.",
      "Switch to '🎬 Video', upload a short clip and new audio, pick a Video-group model like Sync Lipsync, and generate.",
      "On a model with resolution, such as Infinite Talk, rerun at 720p with '↻ Regenerate' and compare.",
      "Add '💬 Add AI Captions' to the best result and download."
    ],
    launchIt: [
      "Offer language versions of a client's short ads: they send translated audio, you return a lip-synced cut.",
      "Make personalised greeting videos from one approved portrait and a recorded message.",
      "Fix script changes without a reshoot by replacing the speech and charge it as a revision.",
      "Confirm the client owns the footage and has permission for any voice used."
    ],
    exercises: [
      "Easy: make a portrait speak a 10 second clip on defaults. Success: a downloaded MP4 where the lips follow the audio.",
      "Medium: re-sync a 15 second clip to new audio in Video mode. Success: matching lips with the background intact.",
      "Hard: render one portrait at two resolutions and caption the better one. Success: two downloads, a time note and one captioned final."
    ]
  },

  audio: {
    title: "Produce Voice-Overs, Music and Sound Effects for Your Videos",
    summary: "Choose the right model in Audio Studio to generate narration, a short jingle or sound effects, then download clean files for your edit.",
    time: "~35 minutes",
    problem: "Your videos look decent but sound amateur. Royalty-free music never fits, a voice artist for every revision is slow, and effects are scattered across sites. You need narration, a music bed and a few effects in one afternoon.",
    concept: [
      "The form changes with the model: music models show Style and Duration, speech models show voices, effect models take short descriptions.",
      "For speech the prompt is the words spoken, so write numbers and acronyms the way you want them said.",
      "For music, put genre, mood, tempo and instruments in the prompt.",
      "There are no tone, emotion or pitch controls, so write delivery into the prompt or use Eleven v4 or Gemini TTS.",
      "Edit tools like Add Vocals or Voice Cloning need an input track (MP3, WAV, M4A up to 20MB).",
      "The built-in Audio Editor is basic; download and mix in Timeline Studio, since history is browser-only."
    ],
    doIt: [
      "Choose Minimax Speech HD or Eleven v4, paste a 30 second script, pick a Voice and click 'Generate Audio'.",
      "Respell any mispronounced names in the script, regenerate, and 'Download Audio'.",
      "Switch to Suno Create Music, prompt 'calm lo-fi beat with soft piano, 80 bpm', Style Ambient, Duration 60s, and generate.",
      "Choose Suno Generate Sounds, type 'A car passing by', toggle Loop if needed, and download.",
      "Name files by purpose (vo-intro, bed-lofi, sfx-car) and mix them in Timeline Studio."
    ],
    launchIt: [
      "Sell a bundle: voice-over, music bed and two or three effects as separate files.",
      "Create 15 to 30 second intros and jingles for podcasts and channels, with two style options.",
      "Produce consistent narration for a talking avatar series.",
      "Clone a voice only with the owner's clear permission, on record."
    ],
    exercises: [
      "Easy: generate a 15 second voice-over from a 3 sentence script. Success: a clear file with every word pronounced correctly.",
      "Medium: generate a 30 second music bed naming genre, mood, tempo and instruments. Success: a download and one note on how Style changed it.",
      "Hard: make a voice-over, music bed and two effects for a 30 second video and mix them in Timeline Studio. Success: the voice stays clear over the music."
    ]
  },

  effects: {
    title: "Turn One Photo into a Viral Effect, Figurine or Camera Move",
    summary: "Pick a named preset in Effects Studio and get a styled image, a 5 second effect clip or an animated motion graphic without writing a long prompt.",
    time: "~35 minutes",
    problem: "You want scroll-stopping content: a figurine version of a client's portrait, a melting-cake teaser, a Dolly In on a still. But writing a prompt for each style is slow and inconsistent. You need ready effects to try on one photo in minutes.",
    concept: [
      "Click an effect, upload one image, add an optional prompt and Generate; the first three tabs give images, the last three videos.",
      "On video tabs the prompt fills the effect template, so name the subject, not the camera.",
      "On Kontext Effects write a specific instruction like 'make the person look 20 years older'.",
      "Video tabs always give a 720p, 5 second clip; use AI VFX Studio for 10 seconds.",
      "Use clear, well-lit, front-facing photos (images 10 MB, videos 50 MB), then Compare results.",
      "Motion graphics mode makes animated titles and charts from text and can Remix saved results."
    ],
    doIt: [
      "On Nano Banana search '3D Figurine', upload a clear portrait, Generate, then Compare and Download.",
      "On Video Effects pick Cakeify, upload an object photo, type the subject, and allow up to 3 minutes.",
      "On Motion Controls click Dolly In, upload a product photo, prompt 'a ceramic coffee mug', then 'Insert into Timeline'.",
      "On Kontext Effects choose Background Change and prompt 'change the background to a sunset beach'.",
      "Switch to Motion graphics, 16:9 and 8s, prompt 'Animated sales dashboard with glowing bar charts', then Edit to 'make bars gold'."
    ],
    launchIt: [
      "Sell social-profile makeovers: figurine, comic and decade looks from one portrait.",
      "Make short effect-clip teasers for products and pets, then caption and publish them.",
      "Offer animated chart intros and logo reveals as a quick add-on.",
      "Use Add to Library for your best effect and photo pairings."
    ],
    exercises: [
      "Easy: apply one still effect to a portrait and Compare. Success: a downloaded image and a note on what changed.",
      "Medium: apply three video effects to one photo and choose the best. Success: three clips, one chosen with a reason.",
      "Hard: build a 3 part teaser (Motion Controls move, Video Effects preset, Motion graphics title) in Timeline. Success: one exported video."
    ]
  },

  "ai-vfx": {
    title: "Add Explosions, Camera Moves and Transformations to a Single Image",
    summary: "Use AI VFX Studio to apply a camera move, a VFX element or a viral transformation to one photo, with control of aspect, length and quality.",
    time: "~30 minutes",
    problem: "You make promos and action-style content, and a still of a car, a building or a person is not exciting enough. Real VFX or even a camera move would need software and hours you do not have, in the platform shape you need.",
    concept: [
      "Three tabs: AI Effects (64), Motion Controls (47) and VFX (9, such as Building Explosion and Tornado).",
      "Click a card, add one image by upload or https link, optionally name the subject, and Generate.",
      "The prompt fills the effect template, so use a short noun phrase like 'a red sports car'.",
      "Match the image to the effect: a car for Car Explosion, a clear person for transformations.",
      "Aspect (9:16, 16:9, 1:1), Duration (5s, 10s), Size (480p, 720p) and Quality (Medium, High) default to quick tests.",
      "Output is 480p or 720p, so upscale finished clips in Video Tools."
    ],
    doIt: [
      "On Motion Controls click Dolly In, upload a watch photo, prompt 'a black leather watch', and set 16:9 Landscape.",
      "Test on 5s, 480p, Medium, then rerun the keeper at 720p and High and Download.",
      "On the VFX tab pick Car Explosion, paste an https link to a clear car photo, and test on defaults.",
      "On AI Effects pick Hulk Transformation, upload a half-body photo, and keep 9:16 Portrait.",
      "Try Duration 10s on the best idea and download keepers, since the grid holds only this visit."
    ],
    launchIt: [
      "Offer a hero teaser: one product photo becomes a 720p High camera-move clip in the client's ratio.",
      "Make action-style intros for gaming, car and event channels from photos you have rights to.",
      "Test which transformations earn the most attention for your own channel.",
      "Upscale or caption in Video Tools and join clips in Timeline."
    ],
    exercises: [
      "Easy: generate a Dolly In clip from a product photo on defaults. Success: a downloaded clip where the product stays recognisable.",
      "Medium: render one image and effect on defaults and at 720p High. Success: a short note comparing sharpness and waiting time.",
      "Hard: make three clips (camera move, VFX, AI Effect) in one aspect ratio and join them in Timeline. Success: one consistent sequence."
    ]
  },

  videotools: {
    title: "Upgrade, Translate and Recast Videos You Already Have",
    summary: "Use Video Tools to upscale, restyle, reframe, caption or translate existing footage, and make a character perform a real motion with Recast.",
    time: "~40 minutes",
    problem: "A client sends a soft, low-resolution video and wants it sharp, captioned and in a new shape for another platform. Or you want your mascot to perform a dance someone already filmed. Re-shooting is out of the question.",
    concept: [
      "The Tools tab has 13 tools, from upscalers and WAN 2.2 Edit Video to Luma Flash Reframe, HeyGen Video Translate and AI Captions (Vadoo).",
      "Most tools run on defaults, and the Prompt box shows only for WAN 2.2 Edit Video and Luma Modify Video.",
      "Upscalers change quality, not content, so try Pro or Topaz if the result looks the same.",
      "Recast makes one Character image perform a Motion video using Kling 3.0 Pro Motion Control, Runway Act Two or Wan2.2 Animate.",
      "Motion control has Motion transfer and Objects swap; more reference images match better.",
      "Videos are limited to 50 MB; do edits and captions first, then upscale last."
    ],
    doIt: [
      "Keep AI Video Upscaler, upload a short clip under 50 MB, press Process Video, and compare at full size.",
      "On the result click 'Add AI Captions', press 'Generate captions — free', fix words, pick Hormozi, and 'Render video — free'.",
      "Choose WAN 2.2 Edit Video, upload a clip, prompt 'make it look like a watercolor painting', and Process.",
      "On Recast upload a dance clip and a sharp mascot image, keep Kling 3.0 Pro Motion Control, set Orientation follow the video, and Generate.",
      "On Motion control pick Objects swap, upload a clip and product images, choose Seedance 2.5 Motion Control, and Generate."
    ],
    launchIt: [
      "Offer footage rescue: upscale and caption old videos, with SRT or VTT files included.",
      "Sell recast videos for brands with a mascot, driven by a real performance.",
      "Create product-swap variants of one clip with Objects swap.",
      "Only process footage you have the right to modify, and check translations with the client."
    ],
    exercises: [
      "Easy: upscale one short clip and caption it with the free AI Captions window. Success: a captioned download that is visibly sharper.",
      "Medium: run Recast with a mascot and a motion clip using both Orientation options. Success: you say which matched better.",
      "Hard: run Motion control Objects swap on a 5 to 10 second clip, then upscale and caption it. Success: one video with the swapped product and captions."
    ]
  },

  "media-hub": {
    title: "Save Source Videos, Transcribe Them and Turn Them into Notes",
    summary: "Download videos or audio you have the right to use, get a transcript with speaker labels, and export subtitles, notes or an article.",
    time: "~40 minutes",
    problem: "You repurpose interviews, podcasts and your own uploads, but they live at links. You retype subtitles, copy text by hand and lose time hunting for the right moment. You need the file, a searchable transcript and subtitles in one place.",
    concept: [
      "It runs on the SmartVidDownloader server, so files live there and 'Open File' lets you save them from a browser tab.",
      "Everyone allowed in shares one app (history, settings, cookies), and 'Also delete files' removes files for everyone.",
      "The flow is Add URL, Fetch, Download Video or Audio, Start Download; if the format is unavailable it uses the best available.",
      "One-Click Download allows several links; playlists need a preview; Subscribe queues new uploads from a channel.",
      "Transcripts add speaker labels; 'Adjust speakers' changes labels only, and export gives .txt, .md, .srt or Video + Subs.",
      "AI skills run on built-in OpenAI, so only use content you have the right to use."
    ],
    doIt: [
      "Open SmartVidDownloader, click 'Add URL', paste a link to a video you own, and click 'Fetch'.",
      "Pick Download Video, set a Time range like 00:00 to 05:00 in Advanced Options, and 'Start Download'.",
      "When finished, click 'Open File' and save it from the browser tab.",
      "Click 'Transcribe', use 'Adjust speakers' if voices are mixed, and fix wrong words.",
      "Click 'Export', choose Subtitles in .srt, or Video + Subs with Hard captions, and check the preview.",
      "Run 'Overview' then 'Rewrite as an article' in the sidebar and 'Export as Markdown'."
    ],
    launchIt: [
      "Offer transcript and notes for podcasters: cleaned transcript, SRT subtitles and a summary per episode.",
      "Deliver captioned versions of a client's long videos, soft for platforms and hard for social.",
      "Build research packs: licensed source footage, searchable transcripts and FAQ or mind map summaries.",
      "Work only with content you own or are licensed to use."
    ],
    exercises: [
      "Easy: download one short video you may use and save it with 'Open File'. Success: a playable file on your computer.",
      "Medium: transcribe it, fix two words and one speaker label, and export an .srt. Success: the subtitles play correctly with the video.",
      "Hard: turn a 10 minute talk into an .srt, a Markdown article and an FAQ. Success: three files with the article checked against the transcript."
    ]
  }
};
