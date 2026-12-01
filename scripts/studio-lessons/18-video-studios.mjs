export default {
  video: {
    title: "Turn a Prompt or One Photo into a Shareable Video Clip",
    summary: "Pick the right Video Studio mode, generate a short clip from text, a photo or existing footage, then caption and publish it.",
    time: "~35 minutes",
    problem: "You run a small shop or a channel and you need a fresh 6-second clip every day, but you have no footage, no editor and no budget for a shoot. You paste prompts into random tools, get clips that do not look like your product, and lose an hour comparing models. You need one screen where a prompt, a product photo or an old video can each become a usable clip.",
    concept: [
      "Video Studio reads what you attach and picks the mode for you. Prompt only runs text-to-video, a start-frame image runs image-to-video, an uploaded video runs video-to-video. Attaching or clearing media also resets the model to the first one in that list, so always pick your model again after attaching.",
      "Use image-to-video whenever the subject has to look exactly like your picture, such as a product, a mascot or a portrait. Text-to-video builds from words alone, so the subject can drift. With an image attached, the prompt only needs to describe the motion.",
      "The workflow menu holds the special jobs: 'Keyframes (start + end)' for a controlled transformation between two pictures, 'References' to follow the look of reference images, 'Edit video', 'Extend uploaded video' and 'Motion transfer' for footage you already own.",
      "Controls change with the model. Aspect ratio, duration, resolution and quality only offer what the selected model supports, so a missing button usually means a different model, not a bug. Choose the aspect ratio for where the clip will be posted before you generate.",
      "The Style Preset (Cinematic, Anime, Realistic, Watercolor, Noir) only appends a phrase like 'cinematic style' to your prompt. It is a hint, not a guarantee. If it fights your prompt, set it to None and describe the look in your own words.",
      "The common trap is one prompt with three subjects and four actions. Keep one subject and one action, and name the camera move in words such as 'slow dolly in' or 'static shot'."
    ],
    doIt: [
      "Open Video Studio from the side menu. With nothing attached, type 'A barista pours latte art into a white cup, slow dolly in, warm morning light' and choose 9:16 and a 5s duration. Press Generate and check that the progress overlay finishes and the result screen shows the clip.",
      "Click Regenerate once for a second take with the same settings. Compare the two takes for the cup shape and the camera move, and keep the better one. Download it right away, because the History strip should not be your only copy.",
      "Now attach a real product photo as the start frame. Confirm the prompt placeholder changes to 'Describe the motion or effect (optional)', then type 'Slow orbit around the product, soft studio light'. Re-pick your model, since attaching an image switched it.",
      "Test the same photo and prompt in two different models, changing only the model. Note which one keeps the label and shape of your product intact. That is the model you use for this client.",
      "Open the workflow menu, choose 'Keyframes (start + end)', attach a start frame and an end frame (for example a plain room and the same room furnished) and describe the transition. Check the clip begins and ends on your two pictures.",
      "On the result screen click 'Add AI Captions' and wait for the toast 'Preview updated with captions'. Then use 'Open in Render' to continue editing, or 'Publish to Social' to post."
    ],
    launchIt: [
      "Sell a small pack of vertical product clips: each client sends three product photos, you animate them with image-to-video, caption them and deliver the downloaded files plus one alternate take each.",
      "Use text-to-video for b-roll on your own channel, such as atmospheric cutaways behind a voice-over, so you spend less time hunting stock footage.",
      "Offer a clean-up add-on for clients who already have footage: run the video-to-video tools, such as watermark removal on clips they have the rights to, and deliver the cleaned copy.",
      "Keep a simple log of which model worked best for which type of product so your second delivery to the same client is faster than the first."
    ],
    exercises: [
      "Easy: generate one 5 second text-to-video clip at 9:16 from a one-action prompt, then click Regenerate. Success: you have two downloaded files and can say which take is better and why.",
      "Medium: animate a product photo in two different models using the same prompt, changing only the model. Success: you can name the model that kept the product shape and explain the difference in one sentence.",
      "Hard: build a 3 clip captioned vertical mini-campaign for one product (photo animation, keyframes transition and a text-to-video b-roll), each with AI captions added. Success: three captioned downloads that share one look and one aspect ratio."
    ]
  },

  cinema: {
    title: "Direct a Film-Look Shot with Real Camera and Lens Choices",
    summary: "Choose a camera body, lens, focal length, movement and film look in Cinema Studio to get a shot that feels shot on location.",
    time: "~35 minutes",
    problem: "Your AI clips look flat and generic, like stock footage with nothing behind it. Clients who want a moody trailer shot or a luxury product hero ask for anamorphic lenses and a slow push-in, and you do not know how to write that into a prompt. You waste credits on vague prompts that never produce a cinematic frame.",
    concept: [
      "Cinema Studio turns choices into prompt words. When you press generate it writes your camera, lens, focal length, aperture, movement and film look into one long cinematic prompt and sends that to the video model you picked. You choose from lists instead of memorizing technical phrases.",
      "Camera bodies (such as Grand Format 70mm Film or Classic 16mm Film) and lenses (such as Classic Anamorphic or Extreme Macro) set the overall look. Focal length and aperture set the framing: wide 14 to 24mm feels immersive, 85mm at f/1.4 suits portraits, f/11 keeps everything in focus.",
      "Movement and Film Look live in the Quick camera builder. Movements include Dolly In, Crane Up, Orbit, FPV Drone, Handheld and Dolly Zoom. Film looks include Anamorphic, Teal & Orange, Moody Noir, Documentary and Golden Hour. Press 'Use This Setup' or the choice is not saved.",
      "Everything here is wording added to the prompt. It does not change the model's real optics, and two models can render the same camera words differently. If a lens does not show, repeat the look in your scene description or try another model.",
      "The Video / Image switch is your cheap test bench. Image mode renders a cinematic still, so you can check the look before spending on a video, then use that still as the start frame.",
      "The common trap is changing five settings at once. Change one cinematography setting at a time so you can see what it actually does, and keep the scene description to one shot."
    ],
    doIt: [
      "Open Cinema Studio and write the scene only: 'A detective lights a cigarette under a flickering streetlamp in the rain'. Do not describe the camera in the prompt yet.",
      "Click the summary card to open the camera settings. Choose Studio Digital S35, Vintage Prime, 35mm and f/1.4. Check the summary card now shows those choices.",
      "Open the Quick camera builder, set Movement to Dolly In and Film Look to Moody Noir, then press 'Use This Setup'. Confirm the summary card shows your movement and look.",
      "Set the aspect ratio to 21:9, pick a model and resolution (pick the resolution after the model, since it resets on model change) and generate. Wait for 'SHOOTING...' to finish and judge whether the push-in and noir grade are visible.",
      "Switch to Image mode and generate a still of the same scene. Pick a still you like, switch back to Video and attach it as the Start frame to animate that exact look.",
      "Use Copy Prompt on the result and paste it into your notes under a name like 'noir street, S35, vintage prime, dolly in'. This is your reusable recipe."
    ],
    launchIt: [
      "Package a 'hero shot' service for local brands: one cinematic product or location shot at 21:9 and a vertical 9:16 cut, with the look recipe documented so the client can request the same style again.",
      "Sell atmospheric b-roll sets for YouTubers and filmmakers: five shots in one film look, delivered as downloaded clips with the matching prompt recipes.",
      "Use Image mode as a look-development pitch: show a client three stills in different film looks, let them choose, then animate only the winner so you do not burn credits on rejected directions.",
      "Remember the studio has no extend or edit tools: deliver clips as generated, or download them and use Video Studio for edits."
    ],
    exercises: [
      "Easy: generate one shot with Film Look set to Golden Hour and Movement set to Orbit. Success: the summary card shows both settings before you generate and you can point to the warm light in the result.",
      "Medium: render the same scene twice, once with Classic Anamorphic and once with Warm Cinema Prime, changing nothing else. Success: you can describe one visible difference or honestly note that the model ignored the lens.",
      "Hard: create a still in Image mode, animate it as a Start frame with a Dolly Zoom, then save the prompt recipe. Success: a downloaded clip, a copied prompt and a one-line note on what you would change next."
    ]
  },

  "cinema-template": {
    title: "Make a Brand Film or Promo from a Template and a Photo",
    summary: "Fill a few questions in a Cinema Template, add a start image, and let the studio write the full cinematic prompt, scene beats and voiceover.",
    time: "~40 minutes",
    problem: "A restaurant owner, a realtor or a gym wants a polished promo, but you are not a prompt engineer and writing a full cinematic prompt, scene structure and voice-over for every client takes longer than the job is worth. You need a repeatable structure that turns a client interview and one good photo into a finished clip.",
    concept: [
      "Cinema Templates is guided. You pick a card from the grid (46 templates, 45 video and 1 movie poster), answer the template's own questions, and the AI Enhancer expands them into an Enhanced Prompt, Scene Beats, a Voiceover and a Negative Prompt.",
      "Quick Mode asks only the essentials, such as Brand Name, Brand Story and Core Values for a Brand Film. Advanced adds fields like Main Character or Central Conflict. Switching mode resets the form, so choose the mode first and fill the fields after.",
      "The route depends on the media. Text only goes to text-to-video, an image goes to image-to-video, a video goes to video-to-video, and a badge shows which one will run. Most cinematic templates are image-driven, so a good, well-lit start image is not optional.",
      "The Video Intent panel (Video Type, Aspect Ratio, Tone, Lighting Preset, Color Grade and more) sets creative direction once and is saved automatically and shared with Storyboard Studio. It is the quickest way to change the feel of a result without rewriting anything.",
      "A template does not guarantee the duration it describes. A 90 second template does not mean a 90 second clip, so for longer stories you generate scenes separately and assemble them.",
      "The common trap is editing the prompt first and then changing fields, which rebuilds it and wipes your edit. Fill the fields, set Video Intent, and edit the Enhanced Prompt last, just before Generate."
    ],
    doIt: [
      "Open Cinema Templates, find the Brand Film card and click it (heart it to add it to Favorites). Stay in Quick Mode.",
      "Fill Brand Name 'Harbor Bakery', Brand Story 'A family bakery that has fed the same street since 1998, one loaf at a time', and Core Values 'warmth, patience, craft'. If you skip a required field Generate will say 'Please fill in required fields'.",
      "Under Media Sources add a bright photo of the shopfront or a fresh loaf as the start image. Check the route badge reads Image -> Video.",
      "In Video Intent set Tone to luxury or emotional, Lighting Preset to Golden Hour and the Aspect Ratio you will post in. Look for the note 'Video intent is saved automatically'.",
      "Open the Output panel and read the Enhanced Prompt and Scene Beats. Trim anything that does not match the client's brand, and watch the length counter for the too-long warning.",
      "Click Generate, review the preview, then Download. Press Save so you can reopen the project for the next revision."
    ],
    launchIt: [
      "Offer a 'local business promo' package: one client questionnaire, one photo, one Brand Film or Industry Specific template, delivered as a downloaded clip plus the voiceover text the studio drafted.",
      "Reuse the same template for several clients in one niche (restaurants, salons, real estate) and change only the fields and start image, so your time per project drops.",
      "For longer pieces, generate each scene template separately and assemble them in Render or Timeline, delivering them as a short film or a multi-scene ad.",
      "Use the Movie Poster template to add a key-art deliverable (poster ratios are 2:3 or 1:1) to a film or event project."
    ],
    exercises: [
      "Easy: open a template, fill Quick Mode with a made-up brand and generate with a start image. Success: a downloaded clip and a route badge you can explain.",
      "Medium: generate the same template twice with two different Tone and Lighting Preset combinations. Success: you can show a client both looks and say which one fits better.",
      "Hard: pick a Narrative & Story or Scene Construction template, generate three separate scenes, and assemble them in Render or Timeline. Success: one exported clip with three connected scenes."
    ]
  },

  storyboard: {
    title: "Plan Every Shot Before You Spend a Credit on Video",
    summary: "Turn a one-paragraph idea into a 3 to 12 frame storyboard with shot types, camera moves and narration, then export a client-ready shot sheet.",
    time: "~40 minutes",
    problem: "You pitch a 30-second ad concept in an email and the client replies 'I cannot picture it'. Or you generate video clips one by one, then discover the story does not flow and the character changes face between shots. You need a cheap way to show and fix the plan before any expensive video generation.",
    concept: [
      "Storyboard Studio has two stages. First you describe the story and press 'Generate storyboard', and the studio plans the shots. Then you work on the board, one card per frame with Shot, Camera, Seconds, 'What we see', narration and director notes.",
      "It plans 3 to 12 frames. With an OpenAI key the story is written for your idea. Without one the studio uses a built-in story arc (Hook, Setup, Problem, Turn, Detail, Action, Experience, Scale, Payoff) and says so, so the result is generic until you edit the frames.",
      "Put the length in your description ('a 30-second launch ad') and the studio sets the total length. Use Customize for Video type, Tone, Total length, Frames, Audience and Call to action. The planner follows about one frame per 5 seconds.",
      "The box 'Characters, setting and look (kept the same in every frame)' is repeated in every frame prompt. Combine it with 'Use the previous frame as a reference' in Generation settings, and use Compare frames to check consistency.",
      "This studio makes still frames, not video. The plan becomes video through '▶ Animate' on a single frame, or 'Send to video studio' which opens Cinema Templates with a 'Storyboard Loaded' banner.",
      "The common trap is relying on browser saving. Projects live in this browser only, so export JSON or a PDF shot sheet as a backup."
    ],
    doIt: [
      "Open Storyboard Studio and type 'A 30-second launch ad for a trail-running shoe, a runner at dawn on a mountain ridge'. Open Customize and set Video type Commercial, Tone Upbeat, Frames 6 and add a Call to action.",
      "In 'Characters, setting and look' write 'Mara, 30s, red jacket, short dark hair. Misty mountain ridge at sunrise.' Untick 'Also generate frame images' if you want to edit the plan first, then click 'Generate storyboard'.",
      "Read each card. Change one 'What we see' to a single clear visual, set shot types for variety (Wide Shot, Close-Up, Low Angle) and use '✨ Start from shot preset' on any blank description.",
      "Open Generation settings, tick 'Use the previous frame as a reference', then click 'Generate all frames'. Watch the progress count and use 'Retry failed' if any frame fails.",
      "Open the tools menu and choose 'Compare frames' to put two frames side by side. Check Mara's jacket and hair match, and regenerate the frame that drifts.",
      "Check the timeline strip total against your target length, name the project and press Save, then use Export and choose 'PDF shot sheet' and 'JSON' for the client and for backup."
    ],
    launchIt: [
      "Sell the storyboard as a paid pre-production step: send the client the PDF shot sheet for approval before you generate any video, and only then quote the production.",
      "Package a 'concept pitch' for agencies and small brands: three storyboards in different tones (Upbeat, Luxury, Humorous) so the client chooses a direction.",
      "Use the CSV shot list as a working document for a freelance team, with one row per shot with camera and seconds.",
      "Turn approved frames into video with '▶ Animate' on key frames, or 'Send to video studio' to continue in Cinema Templates."
    ],
    exercises: [
      "Easy: generate a 4 frame storyboard from a one-line idea and edit the 'What we see' text on two frames. Success: the timeline total is within a few seconds of your target length.",
      "Medium: write a Characters, setting and look note, generate all frames with the previous-frame reference on, and use Compare frames. Success: you can name one frame that drifted and fix it with Regenerate.",
      "Hard: create a 6 frame board, export the PDF shot sheet and JSON, then animate one frame with '▶ Animate'. Success: two exported files and one animated clip that matches its frame."
    ]
  },

  animate: {
    title: "Bring Any Still Image to Life with Controlled Motion",
    summary: "Write one motion prompt, choose duration and resolution, and turn a product photo, poster or illustration into a 3 to 12 second clip.",
    time: "~30 minutes",
    problem: "You have great photos of a product, a poster or artwork, but social platforms reward motion and you have no video. Hiring an editor for a slow pan on every image is overkill, and the tools you tried either warp the subject or ignore what you asked for. You need a simple way to add one controlled move to a still.",
    concept: [
      "Animate Studio is image-to-video in its simplest form. You supply one image (an upload, a photoshoot from Photo Studio, or a frame sent from Storyboard Studio), write a Motion Prompt, pick Duration (3, 5, 10 or 12 seconds) and Resolution (480p, 720p or 1080p) and press Animate.",
      "By default it uses Seedance Lite. Press the Model button until it reads 'Choose a model' to pick another image-to-video model and reveal advanced fields such as Negative Prompt, Seed and Guidance Scale. If you switch but do not pick a model, it silently uses the default.",
      "The motion prompt should name one motion. The five suggestion chips are good starts: slow pan, zoom with focus pull, drift with parallax, fade in with light bloom, floating dust. A chip fills the box only when you click it, and in default mode an empty prompt uses the slow pan.",
      "Test cheap, finish high. The page offers all durations and resolutions to every model and does not check support, so start at 5s and 480p, and raise them for the keeper. If a model rejects a setting, step back.",
      "Large moves on complex images cause morphing. The fix is a gentler prompt, a shorter duration, a different model or a Negative Prompt such as distortion or flicker.",
      "Models named Reference, First Last Frame or Omni Reference need extra inputs this page does not collect. For those, go to Video Studio."
    ],
    doIt: [
      "Open Animate Studio, choose Upload image and add a clean, high-contrast product photo of 10 MB or less. Check a small preview appears under the picker.",
      "Click the chip 'Zoom into the subject with gentle focus pull' so the Motion Prompt box fills in. Keep Duration at 5 seconds and Resolution at 480p, then press Animate.",
      "Watch the result card. Look for the subject staying stable and the length and resolution shown in the details line. If the subject distorts, shorten the prompt to a subtler move and run again.",
      "Press the Model button to 'Choose a model', pick one other image-to-video model, keep the same image and prompt, and press Animate again. Compare both clips in your generation history.",
      "Pick your preferred model, add a Negative Prompt 'distortion, flicker', raise Resolution to 1080p (or 720p if it errors) and animate the final version. Press Download straight away.",
      "If you have a photoshoot made in Photo Studio, switch the source to 'From Photo Studio', choose it from the drop-down and animate it with 'Particle dust floating in light beams'."
    ],
    launchIt: [
      "Offer a 'photos to motion' pack to small shops: each product photo becomes a 5 second looping clip for stories and listings, delivered as downloads.",
      "Animate your own poster, artwork or album cover to make a looping visual for your channel or a streaming audio post.",
      "Turn approved storyboard frames into clips for a pitch reel, keeping the camera move from the frame's own notes.",
      "Join several short clips into one piece in Timeline, since each Animate clip is a single move."
    ],
    exercises: [
      "Easy: animate one photo with a suggestion chip at 5s and 480p. Success: a downloaded clip where the subject does not visibly warp.",
      "Medium: run the same photo and prompt in the default model and one chosen model. Success: you can state which model kept the subject truer and by how much you raised the resolution for the final.",
      "Hard: animate three product photos with three different single motions and a shared Negative Prompt, then join them in Timeline. Success: one 15 second sequence with no distorted frames."
    ]
  },

  avatar: {
    title: "Build a Talking Spokesperson from One Photo and a Voice Track",
    summary: "Upload a face image and a voice recording in Avatar Studio, choose a model, and produce a captioned talking-presenter video.",
    time: "~30 minutes",
    problem: "You need a presenter for explainers, product intros or course lessons, but you do not want to film yourself every time, and a single retake costs an afternoon. You have a good portrait and a script, and want a recurring on-screen presenter who delivers the lines without a camera.",
    concept: [
      "Avatar Studio is one form: choose a model, upload a Source Video/Image, upload Audio (for lip sync) and click 'Generate Avatar Video'. It animates the face you supply. It does not design avatars and has no avatar library.",
      "There are two kinds of models. Image-driven models such as Kling Avatar, Infinite Talk Image to Video and WAN 2.2 Speech to Video animate a still photo from audio. Video lip sync models such as VEED LipSync, Creatify LipSync, LatentSync and InfiniteTalk Video to Video re-sync an existing clip to new audio.",
      "The audio drives the mouth, and you must bring your own. Text cannot be typed to be spoken here, so create the voice in Audio Studio first. Clean audio without background music gives better lip matching.",
      "The form shows only what the selected model needs. The prompt box appears with FLUX 3 Avatar, the Native Audio toggle only for supporting models, and the Advanced panel may be empty. If a control is missing, check the model.",
      "Generate is not blocked when audio is missing. You can spend a generation on a silent result, so always check the audio is uploaded before you click.",
      "To change how the avatar looks, make or edit the face in Character Studio or Image Studio first. Well-lit, front-facing photos work best."
    ],
    doIt: [
      "In Audio Studio, generate a 20 second narration of your script, for example 'Hi, I am Sam from Brightside Dental, and here are three tips for healthier gums', and download it.",
      "Open Avatar Studio and click the model button. Choose Kling Avatar v2 Standard (or keep the default LTX LipSync for a first test) and note the form that appears.",
      "Upload a clear, front-facing, well-lit portrait under 'Source Video/Image', then upload the narration under 'Audio (for lip sync)'. Confirm both uploads show before continuing.",
      "Click 'Generate Avatar Video' and wait for 'Avatar generated successfully!'. Play the result and check the mouth matches the words and the face stays stable.",
      "Click '💬 Add AI Captions', wait for the preview to update, then press Download Video or Publish to Social.",
      "Test a second model with the same photo and audio and keep the cleaner one. Always use a short audio clip first before a long script."
    ],
    launchIt: [
      "Offer a recurring presenter service: a client gives you a headshot and approved script, you produce a weekly 20 to 40 second captioned update video without anyone filming.",
      "Create course or tutorial intros with one consistent presenter, delivering the video and the caption file so the client can reuse them.",
      "Build a re-voice service with a video lip sync model: replace the speech in an existing clip when a script changes, rather than re-shooting.",
      "Get explicit permission to use anyone's face or voice, and state in your offer that the presenter is AI-generated if the client needs that disclosure."
    ],
    exercises: [
      "Easy: make a 10 second talking portrait with the default model. Success: the downloaded video shows lips moving with the audio.",
      "Medium: generate the same photo and audio in two models and add AI Captions to the better one. Success: you can name which model matched lips best and the captioned preview updates.",
      "Hard: produce a 30 second spokesperson clip with a script written, voiced in Audio Studio and captioned here. Success: a downloaded captioned video where the audio is clean and the face is stable throughout."
    ]
  },

  lipsync: {
    title: "Dub Any Clip or Make a Portrait Speak with Lip Sync",
    summary: "Use Portrait Image mode to make a photo talk, or Video mode to re-sync a clip to new audio, and choose a resolution that fits.",
    time: "~30 minutes",
    problem: "A client wants their promo in Spanish, or you fixed a script after the shoot, and now the voice no longer matches the speaker's mouth. Re-filming is expensive and subtitles alone feel cheap. Or you only have one headshot and need it to deliver a greeting. You need the lips to match the new sound.",
    concept: [
      "Lip Sync Studio has two input modes. Portrait Image takes one face photo plus audio and makes a talking video. Video takes an existing video plus new audio and changes the mouth movement to match it. The toggle at the top decides which models you see.",
      "Switching mode resets the model to the first in that group, so choose your mode first and your model second. Models are grouped as Portrait Image models and Video models, and a video-only model cannot be used with a photo.",
      "You must supply the audio. Create speech from text or a cloned voice in Audio Studio, download it, and upload it here. The optional prompt only describes talking style or motion and appears only for models that accept it.",
      "Resolution appears only for models that offer it. Infinite Talk and Wan 2.2 give 480p and 720p, LTX gives 480p, 720p and 1080p. Higher resolution looks sharper but takes longer, so test at the default and raise it for the final.",
      "Input quality decides the result. Clear, front-facing portraits with the face uncovered and large in frame, clean audio with little noise, and clips kept under about 60 seconds are the studio's own recommendations.",
      "Jobs are remembered if you refresh ('Resuming N pending generation(s)...'), but History only holds 30 entries in this browser. Download anything important."
    ],
    doIt: [
      "In Audio Studio, create a 20 second greeting such as 'Thanks for your order, here is how to get started', and download it. Keep it free of music.",
      "Open Lip Sync Studio, keep '🖼 Portrait Image' selected, upload a front-facing photo (10 MB or less) and the audio file. Keep the default model and resolution.",
      "Click 'Generate ✨', wait for the canvas to fill, and check the mouth is in time with the words. Press '↓ Download' (the file is named like lipsync-<id>.mp4).",
      "Switch to '🎬 Video' and upload a short clip of someone speaking (50 MB or less) and a translated or re-recorded audio file. Pick a Video-group model such as Sync Lipsync and generate.",
      "Raise the resolution on a model that offers it, for example Infinite Talk from 480p to 720p, and regenerate with '↻ Regenerate' to compare sharpness against time taken.",
      "Use '💬 Add AI Captions' on the best result, then download."
    ],
    launchIt: [
      "Offer language versions of a client's short ads: they supply the video and the translated audio, you deliver a lip-synced version per language.",
      "Create personalised greeting or onboarding videos from one approved portrait and a recorded message for each customer segment.",
      "Fix post-production script changes without a reshoot by replacing the speech in the original clip, and charge it as a revision service.",
      "Always confirm the client owns the footage and has permission for any voice used, and keep the original audio file with your delivery."
    ],
    exercises: [
      "Easy: make a portrait speak a 10 second audio clip at the default settings. Success: a downloaded MP4 where the lips follow the audio.",
      "Medium: re-sync a 15 second clip to new audio in Video mode, using one model. Success: the downloaded clip shows lip movement matching the new audio and the original background intact.",
      "Hard: make the same portrait video at two resolutions and add captions to the better one. Success: two downloads, a note on the time difference and one captioned final."
    ]
  },

  audio: {
    title: "Produce Voice-Overs, Music and Sound Effects for Your Videos",
    summary: "Choose the right model in Audio Studio to generate narration, a short jingle or sound effects, then download clean files for your edit.",
    time: "~35 minutes",
    problem: "Your videos look decent but sound amateur. Royalty-free music never quite fits, hiring a voice artist for every revision is slow, and sound effects are scattered across sites. You need narration, a music bed and a few effects in the same afternoon, from one place.",
    concept: [
      "Audio Studio is one form that changes with the model. Music models (such as Suno Create Music, MiniMax Music, Lyria) show Style and Duration. Speech models (MiniMax, ElevenLabs, Gemini, Fish Audio) show voices. Sound effect models (Suno Generate Sounds, MM Audio V2) take short descriptions. Switching model resets the model-specific options.",
      "For speech, the prompt is the actual words to be spoken. Write numbers and acronyms the way you want them said and keep the script short for clearer speech. For music, the prompt is a description: put genre, mood, tempo and instruments in it.",
      "There are no tone, emotion or pitch controls on current models, and the studio shows a hint instead. Put the delivery in the prompt (for example 'in a warm, slow, cheerful voice') or choose a model with its own expressive settings such as Eleven v4 or Gemini TTS.",
      "Duration buttons are fixed at 15s, 30s, 60s and 120s, and each model decides what it can really make. Lyria 3, for example, is described as producing clips up to 30 seconds. Generate the nearest length and trim later.",
      "Edit tools such as Add Vocals, Add Instrumental, Voice Cloning and Mashup need an input track ('MP3, WAV, M4A up to 20MB'). If you only have text, first generate a track with Suno Create Music, download it, then upload it.",
      "The built-in Audio Editor is a simple trim and fade preview. For real mixing, download and use Timeline Studio or Workbench. History is kept only in this browser, so download what you like."
    ],
    doIt: [
      "Choose a speech model such as Minimax Speech HD or Eleven v4, paste a 30 second script in the Prompt and pick a Voice. Click 'Generate Audio', then listen and note any mispronounced words.",
      "Fix the script, not the model: respell the problem names or numbers the way they should sound, regenerate, and press 'Download Audio' on the good take.",
      "Switch to Suno Create Music and enter 'calm lo-fi beat with soft piano, 80 bpm, warm and gentle' as the prompt. Pick Style Ambient and Duration 60s, generate and download.",
      "Choose Suno Generate Sounds and type 'A car passing by'. Toggle Loop if you need a loopable effect, generate and download. Do the same for two more effects such as a door closing and room ambience.",
      "Take the narration into Lip Sync Studio or Avatar Studio if you need a talking presenter, or into Timeline Studio to mix it with the music bed and effects.",
      "Name each download by purpose (vo-intro, bed-lofi, sfx-car) so you can find it later."
    ],
    launchIt: [
      "Sell a narration-and-music bundle: a client sends a script, you deliver the voice-over, a matching music bed and two or three effects as separate files for their editor.",
      "Create short intros, outros and jingles (15 to 30 seconds) for podcasts and channels, with two style options for the client to choose from.",
      "Produce consistent voice tracks for a talking avatar series, so every episode uses the same narrator and a repeatable process.",
      "If you clone a voice, only do it with the owner's clear permission, and keep that permission on record."
    ],
    exercises: [
      "Easy: generate a 15 second voice-over from a 3 sentence script and download it. Success: a clear file with every word pronounced correctly.",
      "Medium: generate a 30 second music bed from a prompt that names genre, mood, tempo and instruments. Success: a downloaded file and one sentence about how the Style choice changed the feel.",
      "Hard: produce a voice-over, a 30 second music bed and two sound effects for one 30 second video, and mix them in Timeline Studio. Success: one exported video where the voice stays clearly audible over the music."
    ]
  },

  effects: {
    title: "Turn One Photo into a Viral Effect, Figurine or Camera Move",
    summary: "Pick a named preset in Effects Studio and get a styled image, a 5 second effect clip or an animated motion graphic without writing a long prompt.",
    time: "~35 minutes",
    problem: "You want scroll-stopping content, a figurine version of a client's portrait, a melting-cake product teaser, a Dolly In on a still, but writing prompts for each style is slow and inconsistent. You need a catalogue of ready effects you can try on one photo in minutes.",
    concept: [
      "Effects Studio is preset-driven: you click a named effect, upload one image, optionally add a short prompt and press Generate. There are six tabs: Image Effects, Nano Banana and Kontext Effects give still images, and Video Effects, Motion Controls and Video FX v2 give videos. Choose the tab by output type first.",
      "On the video tabs the optional prompt is dropped into the effect's template, so describe the subject (a ceramic coffee mug), not the camera. On Kontext Effects the prompt is the instruction, so write it specifically, such as 'make the person look 20 years older'; an empty prompt sends only the effect name.",
      "Video tabs always return a 720p, 5 second clip. If you need 10 seconds or a choice of resolution, use AI VFX Studio. Each effect can time out after about 3 minutes, so retry with a simpler photo if it fails.",
      "Input photo quality matters most for face effects: clear, well lit, front-facing and high resolution. Images are limited to 10 MB and videos to 50 MB.",
      "Compare shows input and output side by side for the latest result, so try several effects on the same photo and decide with Compare. The Advanced panel (Guidance, Steps, Seed, Negative Prompt, Effect Strength) is saved in your browser, and a fixed Seed helps repeat a look.",
      "A top toggle switches to Motion graphics mode, where you describe an animated title, chart or logo reveal and can Remix a previous result. You can only remix results whose animation code was saved."
    ],
    doIt: [
      "Open Effects Studio and the Nano Banana tab. Use Search effects... to find '3D Figurine', click the card, upload a clear portrait and press Generate. Press Compare to judge how strongly it changed the photo.",
      "Press Add to Library or Download on the best result so you do not lose it.",
      "Switch to the Video Effects tab, search 'cake', pick Cakeify, upload a photo of an everyday object and type the subject in 'Optional prompt...'. Generate and wait up to 3 minutes.",
      "Open Motion Controls, click Dolly In, upload a product photo and prompt 'a ceramic coffee mug'. Review the 5 second clip, then use 'Insert into Timeline' to keep editing.",
      "Try Kontext Effects with Time of Day or Background Change and a specific prompt, for example 'change the background to a sunset beach'.",
      "Switch the top toggle to Motion graphics, choose 16:9 and 8s, type 'Animated sales dashboard with glowing bar charts and rising numbers' and press Generate. Then switch to Edit, pick the result and ask 'make bars gold'."
    ],
    launchIt: [
      "Sell social-profile makeovers: figurine, comic and decade looks for creators and small teams, delivered as a set of styled stills from one portrait.",
      "Create short effect-clip teasers for products and pets using the video tabs, and caption and publish them as content for a client or your own channel.",
      "Offer animated chart intros and logo reveals from Motion graphics mode as a quick add-on for presentations and videos.",
      "Keep a list of your best effect and photo pairings, and use Add to Library so repeat jobs start from known results."
    ],
    exercises: [
      "Easy: apply one still effect to one portrait and press Compare. Success: a downloaded styled image and a sentence on what changed.",
      "Medium: apply three different video effects to the same photo and pick the best with a one-line reason. Success: three clips, one chosen, all saved or downloaded.",
      "Hard: build a 3 clip teaser from one product photo using a Motion Controls move, a Video Effects preset and a Motion graphics title, assembled in Timeline. Success: one exported video with all three parts."
    ]
  },

  "ai-vfx": {
    title: "Add Explosions, Camera Moves and Transformations to a Single Image",
    summary: "Use AI VFX Studio to apply a camera move, a VFX element or a viral transformation to one photo, with control of aspect, length and quality.",
    time: "~30 minutes",
    problem: "You make short promos and action-style content, and a still image of a car, a building or a person is not exciting enough. Real VFX or even a basic camera move would need software and hours you do not have. You want a Dolly In, an explosion or a transformation on a photo you already own, in the platform shape you need.",
    concept: [
      "AI VFX Studio has an input bar at the top and a gallery of effect cards in three tabs: AI Effects (64 transformations such as Hulk Transformation or Cakeify), Motion Controls (47 camera moves such as Dolly In, 360 Orbit, FPV Drone Cam) and VFX (9 elements such as Building Explosion, Tornado, Levitate).",
      "The flow is always the same: click an effect card, add one image by upload or https link, optionally name the subject and press Generate. Without a card or an image it shows 'Select an effect first' or 'Add an image (upload or https URL) first'. You cannot type a custom effect.",
      "The prompt box is not a scene description. It is dropped into the effect's template, so give it a short noun phrase such as 'a red sports car'. If an effect ignores your prompt, reword it that way.",
      "Match the image to the effect. Car Explosion works best when the image clearly shows a car, building effects need a building, and transformations need a clear person. A sharp, well-lit image with a clear subject matters most.",
      "Controls are Aspect (9:16 default, 16:9, 1:1), Duration (5s or 10s), Size (480p default or 720p) and Quality (Medium default or High). Defaults are quick for testing. Choose Aspect first, test on defaults, then rerender the keeper at 720p and High.",
      "Output is 480p or 720p, not full HD, and one image at a time. To enlarge a finished clip, use an upscaler in Video Tools."
    ],
    doIt: [
      "Open AI VFX Studio and the Motion Controls tab. Click Dolly In, upload a clean photo of a watch, type 'a black leather watch' as the prompt and set Aspect to 16:9 Landscape.",
      "Keep 5s, 480p and Medium for a first test and press Generate. Wait for Video ready and judge whether the move is smooth and the product holds its shape.",
      "If it is good, regenerate with Size 720p and Quality High, then press Download on the result card.",
      "Open the VFX tab and click Car Explosion. Paste an https link to a clear car photo instead of uploading it, test on defaults, then repeat at 720p High if you like it.",
      "Open the AI Effects tab, pick Hulk Transformation or Kamehameha, upload a clear half-body photo and keep 9:16 Portrait for short-form platforms.",
      "Set Duration to 10s on the best idea to see if a longer clip works, and download all keepers because the results grid only holds this visit."
    ],
    launchIt: [
      "Offer a 'hero teaser' product package: one photo becomes a camera-move clip at 720p High in the client's aspect ratio, delivered as a download.",
      "Create action-style intros and openers for gaming, car and event channels using VFX tab effects on scene photos you have the rights to use.",
      "Make quick meme or fan-style clips for your own channel from AI Effects and test which transformations earn the most attention.",
      "Upscale or caption the final in Video Tools, and combine several VFX clips in Timeline for a longer sequence."
    ],
    exercises: [
      "Easy: generate a Zoom In or Dolly In clip from a product photo on default settings. Success: a downloaded clip where the product stays recognisable.",
      "Medium: render the same image and effect on the defaults and at 720p High. Success: a short written comparison of sharpness against waiting time.",
      "Hard: create three clips (one camera move, one VFX, one AI Effect) in a single aspect ratio and assemble them in Timeline. Success: one exported sequence with a consistent shape and no unusable shot."
    ]
  },

  videotools: {
    title: "Upgrade, Translate and Recast Videos You Already Have",
    summary: "Use Video Tools to upscale, restyle, reframe, caption or translate existing footage, and make a character perform a real motion with Recast.",
    time: "~40 minutes",
    problem: "A client sends a soft, low-resolution video and wants it sharp, captioned and in another shape for a new platform. Or you want your mascot to perform a dance that someone already filmed. Re-shooting is not an option, and bouncing between several tools eats the budget. You need to improve and transform footage that already exists.",
    concept: [
      "Video Tools opens on the Tools tab, where a model button chooses one of 13 tools: upscalers (AI Video Upscaler, Pro, Topaz Video Upscale, Wan 3.0 Upscale), editors (WAN 2.2 Edit Video, Luma Modify Video), Luma Flash Reframe, AI Clipping, Remix Video, HeyGen Video Translate, Seedance Watermark Remover and AI Captions (Vadoo). Upload a Source Video and press Process Video.",
      "Most tools show very few options and run with defaults, and the Prompt box appears only on tools that take one, such as WAN 2.2 Edit Video and Luma Modify Video. Upscalers change quality, not content, so a result that looks the same as the input is normal; try the Pro or Topaz tool.",
      "Recast drives one Character image with the motion of a Motion video. Choose Kling 3.0 Pro Motion Control, Runway Act Two or Wan2.2 Animate. Orientation video follows the video, Orientation image follows the image, and Runway Act Two takes no prompt.",
      "Motion control rebuilds a performance with one or more character images. Motion transfer recreates the choreography and camera movement with new characters. Objects swap keeps the scene as filmed and swaps characters, products or clothes. The Seedance models allow 4 to 15 or 4 to 30 seconds, and more reference images give a better match.",
      "Plan the order of work: do edits and captions first and upscale last, so you do not repeat expensive steps. Download each result before the next step.",
      "Video files are limited to 50 MB, so trim or compress large clips. The Free AI Captions window, also behind the 'Add AI Captions' button in other studios, runs Whisper in your browser, so nothing is uploaded and no credits are used."
    ],
    doIt: [
      "Open Video Tools, keep AI Video Upscaler, upload a short low-resolution clip under 50 MB and press Process Video. Compare the result at full size and download it.",
      "On the result, click 'Add AI Captions'. In the window pick your video, press 'Generate captions — free', fix any wrong words in Script & Words, choose a look in Motion & Style such as Hormozi, and press 'Render video — free'.",
      "Choose WAN 2.2 Edit Video or Luma Modify Video, upload a clip and write 'make it look like a watercolor painting' in the prompt. Process and judge how well the style holds.",
      "Open the Recast tab, upload a dance clip as Motion video and a sharp, well-lit mascot image as Character image, keep Kling 3.0 Pro Motion Control and set Orientation to follow the video. Generate and review.",
      "Open Motion control, select Objects swap, upload a clip as Motion video and product reference images as Character images, choose Seedance 2.5 Motion Control and a duration that fits your clip. Generate.",
      "Remove or request permission before you use anything with a watermark, and only process footage you have the right to modify."
    ],
    launchIt: [
      "Offer a footage rescue service: upscale, caption and deliver a client's old videos in a clean file, with the captions also exported as SRT or VTT.",
      "Sell recast videos for brands with a mascot: you use a real performance as the motion source and deliver the mascot version for social media.",
      "Create product-swap variants of one filmed clip with Objects swap, so a brand can test several products in the same scene.",
      "Translate and caption videos for other language audiences, and agree on checks for accuracy with the client before publishing."
    ],
    exercises: [
      "Easy: upscale one short clip and caption it with the free AI Captions window. Success: one downloaded captioned video that is visibly sharper.",
      "Medium: run a Recast with a mascot image and a short motion clip, trying both Orientation options. Success: you can say which orientation gave the better match.",
      "Hard: use Motion control Objects swap on a 5 to 10 second clip with several reference images, then upscale and caption the result. Success: one finished video with the swapped product and captions."
    ]
  },

  "media-hub": {
    title: "Save Source Videos, Transcribe Them and Turn Them into Notes",
    summary: "Download videos or audio you have the right to use, get a transcript with speaker labels, and export subtitles, notes or an article.",
    time: "~40 minutes",
    problem: "You collect interviews, podcasts and your own platform uploads to repurpose, but they live at links. You copy text by hand, retype subtitles and lose time hunting for the right moment. You need the file, a searchable transcript with who said what, and subtitles or notes, all in one place.",
    concept: [
      "SmartVidDownloader runs on the SmartVidDownloader server, not on your computer. Downloads, transcripts and speech models live on the server, and 'Open File' opens a file in a new browser tab so you can save it. You must be signed in and on the allowlist, and the session lasts 8 hours.",
      "Everyone with access shares one app: the same history, subscriptions, settings and cookies. A deleted file ('Also delete files') is removed for everyone with no recycle bin, so use Remove without that option unless the whole team agrees.",
      "The download flow is Add URL, Fetch, choose Download Video or Download Audio, then Start Download. After Fetch you see the formats the site really offers, a Time range under Advanced Options, and subtitles. If the chosen quality is not delivered the app falls back to the best available.",
      "One-Click Download uses your default type, quality and container and is needed to paste several links at once. Playlists must be previewed first, then you tick videos or set a Range. Subscriptions queue new uploads from a channel or feed, with filters and 'Download only the latest video'.",
      "A transcript turns speech into text with speaker labels. 'Adjust speakers' changes only the labels, the words stay the same. Check labels before exporting, since similar or overlapping voices can be wrong. Export gives .txt, .md or .srt, or Video + Subs with Soft or Hard (burned-in) captions.",
      "AI skills (Overview, Bullet Points, Generate FAQ, Create a mindmap, Translate, Rewrite as an article) run on the built-in AI, so transcript text is sent to OpenAI when you run one. Only download and reuse content you have the right to use, and use Manual approval for the agent on a shared server."
    ],
    doIt: [
      "Open SmartVidDownloader from the side menu and wait for the app to load. Click 'Add URL', paste the link to a video you own or are licensed to use, and click 'Fetch'.",
      "Pick Download Video, open Advanced Options, and set a Time range such as 00:00 to 05:00 if you only need part of it. Click 'Start Download' and follow progress in the queue. Use 'Retry Download' or 'Troubleshoot' if it fails.",
      "When it finishes, click 'Open File' and save it from the browser tab, since the file is on the server and not on your computer.",
      "Open the finished item and click 'Transcribe'. Wait through the steps Preparing audio, Detecting speech and Identifying speakers. Use 'Adjust speakers' if two voices are mixed up, and edit wrong words in the transcript.",
      "Click 'Export', pick the Subtitles style and the .srt format, or pick Video + Subs with Hard captions for a burned-in version. Check the Export Preview before saving.",
      "In the transcript sidebar run 'Overview' and then 'Rewrite as an article', and use 'Export as Markdown'. Optionally, add a channel under 'Subscribe' with 'Download only the latest video'."
    ],
    launchIt: [
      "Offer a transcript and notes service for creators and podcasters: you deliver a cleaned transcript, SRT subtitles and an article or bullet-point summary of each episode.",
      "Provide captioned versions of a client's own long videos, with soft captions for platforms that support them and burned-in captions for social media.",
      "Build a research pack for a team: source footage downloaded within the rules, searchable transcripts and FAQ or mind map summaries.",
      "Respect rights and privacy: work only with content you own or are licensed to use, keep cookies files limited to accounts your team may share, and export deliverables in the formats the client asked for."
    ],
    exercises: [
      "Easy: download one short video you are allowed to use and save it from 'Open File'. Success: a playable file on your computer.",
      "Medium: transcribe the video, fix two wrong words and one speaker label, and export an .srt. Success: a subtitle file that plays correctly with the video.",
      "Hard: turn a 10 minute talk into a package of an .srt, a Markdown article and an FAQ. Success: three files, with the article checked against the transcript for accuracy."
    ]
  }
};
