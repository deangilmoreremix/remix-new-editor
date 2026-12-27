export default {
  "video": {
    "title": "Turn a Prompt or One Photo into a Shareable Video Clip",
    "summary": "Pick the right Video Studio mode, generate a short clip from text, a photo or existing footage, then caption and publish it.",
    "time": "~35 minutes",
    "problem": "You run a small shop or channel and need a fresh 6-second clip every day, but you have no footage, no editor and no shoot budget. You lose an hour comparing models and get clips that do not look like your product.",
    "concept": [
      "Video Studio picks the mode for you: prompt only is text-to-video, a start image is image-to-video, an uploaded video is video-to-video.",
      "Attaching or clearing media resets the model to the first in that list, so pick your model again afterwards.",
      "Use image-to-video when the subject must look exactly like your picture; the prompt then only describes motion.",
      "The workflow menu holds special jobs: 'Keyframes (start + end)', 'References', 'Edit video', 'Extend uploaded video' and 'Motion transfer'.",
      "Style Preset only appends a phrase like 'cinematic style' to your prompt, so set it to None if it fights your wording.",
      "Keep one subject and one action per prompt, and name the camera move, such as 'slow dolly in'."
    ],
    "steps": [
      {
        "title": "Write a one-action text prompt",
        "body": "With nothing attached, Video Studio runs text-to-video. Keep one subject and one action, and name the camera move so the model has a clear job. Choose 9:16 and 5s for a social clip, then press Generate.",
        "example": "A barista pours latte art into a white cup, slow dolly in",
        "expect": "The progress overlay finishes and the result screen shows your clip.",
        "feature": "text-to-video"
      },
      {
        "title": "Regenerate and keep the better take",
        "body": "Click Regenerate to get a second take with the same settings, then compare the two. Download the one you prefer straight away, because the History strip should not be your only copy.",
        "example": "Regenerate once, then Download",
        "expect": "You have two takes and one saved file you can explain choosing.",
        "feature": "result-actions"
      },
      {
        "title": "Animate a product photo",
        "body": "Attach a product photo as the start frame; the studio switches to image-to-video and the prompt only needs to describe motion. Attaching media resets the model, so pick your model again afterwards.",
        "example": "Slow orbit around the product, soft studio light",
        "expect": "The prompt placeholder reads 'Describe the motion or effect (optional)' and the clip starts from your photo.",
        "feature": "animate-image-image-to-video"
      },
      {
        "title": "Compare two models on one photo",
        "body": "Run the same photo and prompt in two different models, changing only the model. Keep the one that preserves your product's shape and label best.",
        "example": "Same photo, same prompt, two models",
        "expect": "You can name the model that kept the product recognisable."
      },
      {
        "title": "Try Keyframes between two pictures",
        "body": "Open the workflow menu and choose 'Keyframes (start + end)', then attach a start frame and an end frame. Describe the transition in the prompt so the clip moves from one picture to the other.",
        "example": "A plain room, then the same room furnished",
        "expect": "The clip begins on your start frame and ends on your end frame.",
        "feature": "keyframes-start-end"
      },
      {
        "title": "Caption and send it on",
        "body": "On the result screen click 'Add AI Captions' and wait for the preview to update. Then use 'Open in Render' to keep editing or 'Publish to Social' to post.",
        "example": "Add AI Captions, then Publish to Social",
        "expect": "The preview shows captions, and Render or the publish dialog opens.",
        "feature": "result-actions"
      }
    ],
    "launchIt": [
      "Sell a pack of vertical product clips: three client photos animated, captioned and delivered as downloads.",
      "Use text-to-video for b-roll cutaways on your own channel instead of hunting stock footage.",
      "Offer clean-up for footage clients own: run watermark removal and deliver the cleaned copy.",
      "Log which model works best per product type so repeat jobs go faster."
    ],
    "exercises": [
      "Easy: generate one 5 second text-to-video clip at 9:16, then Regenerate. Success: two downloads and a reason you prefer one.",
      "Medium: animate one product photo in two models with the same prompt. Success: you name the model that kept the product shape.",
      "Hard: make a 3 clip captioned vertical mini-campaign (photo animation, keyframes, b-roll). Success: three captioned downloads in one look and ratio."
    ]
  },
  "cinema": {
    "title": "Direct a Film-Look Shot with Real Camera and Lens Choices",
    "summary": "Choose a camera body, lens, focal length, movement and film look in Cinema Studio to get a shot that feels shot on location.",
    "time": "~35 minutes",
    "problem": "Your AI clips look flat and generic. A client asks for a moody trailer shot with anamorphic lenses and a slow push-in, and you do not know how to write that into a prompt, so you burn credits on vague tries.",
    "concept": [
      "Cinema Studio writes your camera, lens, focal length, aperture, movement and film look into one long prompt for the model you picked.",
      "Wide 14 to 24mm feels immersive, 85mm at f/1.4 suits portraits, and f/11 keeps everything in focus.",
      "Movement (Dolly In, Orbit, FPV Drone, Dolly Zoom) and Film Look (Moody Noir, Golden Hour) live in the Quick camera builder; press 'Use This Setup'.",
      "These are prompt words only, so models can render the same lens differently; repeat the look in your scene text if needed.",
      "The Video / Image switch lets you test a look as a cheap still before spending on video.",
      "Change one cinematography setting at a time and keep the scene to one shot."
    ],
    "steps": [
      {
        "title": "Write the scene without camera words",
        "body": "Type only the subject, action and place, and let the controls add the camera language. The Cinema Prompt Builder card shows the full compiled wording. Keep it to one shot.",
        "example": "A detective lights a cigarette under a flickering streetlamp in the rain",
        "expect": "The prompt box holds a short, single-shot scene description.",
        "feature": "cinema-prompt-builder"
      },
      {
        "title": "Choose camera, lens, focal length and aperture",
        "body": "Click the summary card to open the camera settings and pick a Camera, Lens, Focal Length and Aperture. These are turned into plain-English camera wording in the prompt.",
        "example": "Studio Digital S35, Vintage Prime, 35mm, f/1.4",
        "expect": "The summary card now shows your four choices.",
        "feature": "camera-and-lens-controls"
      },
      {
        "title": "Set movement and film look",
        "body": "Open the Quick camera builder, choose Movement and Film Look, then press 'Use This Setup'. Without that press the choices are not saved.",
        "example": "Movement Dolly In, Film Look Moody Noir",
        "expect": "The summary card shows your movement and look.",
        "feature": "camera-movement"
      },
      {
        "title": "Pick model, ratio and resolution, then generate",
        "body": "Choose 21:9 for a cinematic frame, pick your model, and only then pick the resolution, since it resets on model change. Press generate and wait for 'SHOOTING...' to finish.",
        "example": "21:9, 2K",
        "expect": "The clip shows a visible push-in and a dark noir grade, even if loosely followed."
      },
      {
        "title": "Test the look as a still first",
        "body": "Switch from Video to Image to render a cinematic still of the same scene. Pick one you like, switch back to Video and attach it as the Start frame to animate that exact look.",
        "example": "Image mode, then attach the still as Start frame",
        "expect": "The video starts from the still you chose.",
        "feature": "video-image-switch"
      },
      {
        "title": "Save the recipe",
        "body": "Use Copy Prompt on the result and store the text with your settings so you can repeat the look for the client.",
        "example": "noir street, S35, vintage prime, dolly in",
        "expect": "You have a copied prompt and a note of the settings.",
        "feature": "result-screen"
      }
    ],
    "launchIt": [
      "Package a hero-shot service: one 21:9 cinematic shot plus a 9:16 cut, with the look recipe documented.",
      "Sell atmospheric b-roll sets in one film look for YouTubers and filmmakers.",
      "Pitch looks as stills first, then animate only the one the client picks.",
      "Download clips as generated; this studio has no extend or edit tools."
    ],
    "exercises": [
      "Easy: generate one shot with Golden Hour and Orbit. Success: both appear on the summary card and the warm light is visible.",
      "Medium: render one scene with Classic Anamorphic and again with Warm Cinema Prime. Success: you describe one difference or note the model ignored it.",
      "Hard: make a still, animate it as a Start frame with Dolly Zoom, and save the recipe. Success: a clip, a copied prompt and one improvement note."
    ]
  },
  "cinema-template": {
    "title": "Make a Brand Film or Promo from a Template and a Photo",
    "summary": "Fill a few questions in a Cinema Template, add a start image, and let the studio write the full cinematic prompt, scene beats and voiceover.",
    "time": "~40 minutes",
    "problem": "A restaurant, realtor or gym wants a polished promo, but writing a full cinematic prompt, scene structure and voice-over for every client takes longer than the job is worth. You need a repeatable structure from one interview and one photo.",
    "concept": [
      "You pick a card (46 templates), answer its questions, and the AI Enhancer builds the Enhanced Prompt, Scene Beats, Voiceover and Negative Prompt.",
      "Quick Mode asks the essentials, Advanced adds fields; switching mode resets the form, so choose it first.",
      "Media decides the route: text is text-to-video, an image is image-to-video, a video is video-to-video, shown by a badge.",
      "Most cinematic templates need a good, well-lit start image.",
      "Video Intent (Tone, Lighting Preset, Color Grade) is saved automatically and is the fastest way to change the feel.",
      "A 90 second template does not mean a 90 second clip; generate scenes separately for long stories."
    ],
    "steps": [
      {
        "title": "Pick a template card",
        "body": "Open Cinema Templates and click the Brand Film card. Heart it to add it to Favorites, and stay in Quick Mode so you only answer the essentials.",
        "example": "Brand Film, Quick Mode",
        "expect": "The create screen opens with Brand Name, Brand Story and Core Values.",
        "feature": "template-browser"
      },
      {
        "title": "Fill the template questions",
        "body": "Answer each required field in a sentence or two; the AI Enhancer builds on what you write. A missing required field makes Generate say 'Please fill in required fields'.",
        "example": "Brand Name: Harbor Bakery. Core Values: warmth, patience, craft",
        "expect": "All required fields are filled with no warning on Generate.",
        "feature": "quick-mode-vs-advanced"
      },
      {
        "title": "Add a start image and check the route",
        "body": "Under Media Sources add a bright, well-lit photo as the start image. Most cinematic templates are image-driven, and a badge shows which route will run.",
        "example": "A photo of the shopfront or a fresh loaf",
        "expect": "The route badge reads Image -> Video.",
        "feature": "media-sources-and-routing"
      },
      {
        "title": "Set the Video Intent",
        "body": "In the Video Intent panel choose Tone, Lighting Preset, Color Grade and Aspect Ratio. It is saved automatically and changes the feel quickly.",
        "example": "Tone luxury, Lighting Golden Hour, 9:16",
        "expect": "The note 'Video intent is saved automatically' appears.",
        "feature": "video-intent-panel"
      },
      {
        "title": "Edit the Output tabs last",
        "body": "Read the Enhanced Prompt and Scene Beats in the Output panel and trim anything off-brand. Edit last, because changing fields or mode rebuilds the prompt.",
        "example": "Check the length counter warning",
        "expect": "The Enhanced Prompt matches your brand and is not too long.",
        "feature": "editable-output-tabs"
      },
      {
        "title": "Generate, download and save",
        "body": "Click Generate, review the preview, then Download. Press Save so you can reopen the project for revisions.",
        "example": "Download, then Save",
        "expect": "'Project saved!' appears and the clip is downloaded.",
        "feature": "result-preview"
      }
    ],
    "launchIt": [
      "Offer a local business promo package: questionnaire, one photo, one template, a clip plus the drafted voiceover text.",
      "Reuse one template across clients in a niche, changing only fields and start image.",
      "For longer pieces, generate scenes separately and assemble them in Render or Timeline.",
      "Add a Movie Poster key-art deliverable (2:3 or 1:1) to film or event projects."
    ],
    "exercises": [
      "Easy: fill a Quick Mode template for a made-up brand and generate. Success: a downloaded clip and you can explain the route badge.",
      "Medium: generate one template with two Tone and Lighting combinations. Success: you can show both looks and pick one.",
      "Hard: generate three scenes from Narrative & Story templates and assemble them in Render. Success: one exported clip with three scenes."
    ]
  },
  "storyboard": {
    "title": "Plan Every Shot Before You Spend a Credit on Video",
    "summary": "Turn a one-paragraph idea into a 3 to 12 frame storyboard with shot types, camera moves and narration, then export a client-ready shot sheet.",
    "time": "~40 minutes",
    "problem": "You pitch a 30-second ad concept and the client replies 'I cannot picture it'. Or you generate clips one by one and the story does not flow and the character changes face. You need to fix the plan before paying for video.",
    "concept": [
      "Stage one is the brief and 'Generate storyboard'; stage two is the board with Shot, Camera, Seconds and 'What we see' per frame.",
      "With an OpenAI key the story is custom; without one a generic story arc is used, so edit the frames.",
      "Write the length in the idea ('a 30-second launch ad') and use Customize for type, tone, frames and call to action.",
      "'Characters, setting and look' repeats in every frame; add 'Use the previous frame as a reference' for consistency.",
      "Frames are stills; '▶ Animate' or 'Send to video studio' turns them into video.",
      "Projects save in this browser only, so export JSON or a PDF shot sheet."
    ],
    "steps": [
      {
        "title": "Describe the story and customize",
        "body": "Write your idea with its length in the text, then open Customize to set type, tone, frames and call to action. The studio reads '30-second' to set the total length.",
        "example": "A 30-second launch ad for a trail-running shoe; Commercial, Upbeat, 6 frames",
        "expect": "The Customize fields show your choices.",
        "feature": "customize-panel"
      },
      {
        "title": "Lock the character and look",
        "body": "Fill 'Characters, setting and look' so the same text repeats in every frame prompt. Untick 'Also generate frame images' to plan first and draw later, then click 'Generate storyboard'.",
        "example": "Mara, 30s, red jacket, short dark hair. Misty ridge at sunrise.",
        "expect": "A board of about 6 frames appears with shot, camera and seconds.",
        "feature": "describe-and-generate-a-storyboard"
      },
      {
        "title": "Edit each frame's shot and description",
        "body": "Change 'What we see' to one clear visual per frame and vary the Shot list. Use '✨ Start from shot preset' on any blank description.",
        "example": "Wide Shot, Close-Up, Low Angle",
        "expect": "Each frame has one clear visual and a different shot type.",
        "feature": "frame-cards"
      },
      {
        "title": "Draw all frames with consistency",
        "body": "Tick 'Use the previous frame as a reference' in Generation settings, then click 'Generate all frames'; it needs an OpenAI or MuAPI key. Use 'Retry failed' if some frames fail.",
        "example": "Progress shows like 3/6",
        "expect": "'All frames generated' appears, or failed frames are retried.",
        "feature": "generate-all-frames-retry-failed"
      },
      {
        "title": "Compare frames and fix drift",
        "body": "Open the tools menu and choose 'Compare frames' to put two frames side by side. Regenerate any frame where the character drifts.",
        "example": "Frame 1 against Frame 4",
        "expect": "The character matches across frames, or you know which to regenerate.",
        "feature": "compare-frames"
      },
      {
        "title": "Save and export the shot sheet",
        "body": "Check the timeline total against your target length, name the project and press Save. Then open Export for a 'PDF shot sheet' and 'JSON' backup.",
        "example": "PDF shot sheet and JSON",
        "expect": "Two files are exported and the project is saved.",
        "feature": "save-load-and-export"
      },
      {
        "title": "Send the approved plan on to video",
        "body": "On a frame that has an image click '▶ Animate' to open Animate Studio, or click 'Send to video studio' to open Cinema Templates with the whole board loaded.",
        "example": "Animate frame 1, or send all 6 frames",
        "expect": "Animate opens with that frame's image, or Cinema Templates shows a 'Storyboard Loaded' banner.",
        "feature": "send-to-video-studio-and-animate"
      }
    ],
    "launchIt": [
      "Sell the storyboard as paid pre-production: client approves the PDF shot sheet before any video is made.",
      "Pitch three boards in different tones (Upbeat, Luxury, Humorous) so the client picks a direction.",
      "Give freelancers the CSV shot list with camera and seconds per shot.",
      "Animate approved key frames or send the board to Cinema Templates."
    ],
    "exercises": [
      "Easy: generate a 4 frame board from one line and edit two descriptions. Success: the timeline total is near your target length.",
      "Medium: add a character note, generate all frames with the previous-frame reference, and Compare. Success: you fix one drifting frame.",
      "Hard: make a 6 frame board, export the PDF and JSON, and animate one frame. Success: two files and one clip matching its frame."
    ]
  },
  "animate": {
    "title": "Bring Any Still Image to Life with Controlled Motion",
    "summary": "Write one motion prompt, choose duration and resolution, and turn a product photo, poster or illustration into a 3 to 12 second clip.",
    "time": "~30 minutes",
    "problem": "You have strong product photos and posters but platforms reward motion and you have no video. Hiring an editor for a slow pan on every image is overkill, and other tools warp the subject or ignore your prompt.",
    "concept": [
      "Animate is image-to-video: one image, a Motion Prompt, Duration (3, 5, 10, 12s) and Resolution (480p, 720p, 1080p), then Animate.",
      "The default is Seedance Lite; press the Model button to 'Choose a model', and actually pick one or it falls back silently.",
      "Describe one motion; a chip fills the box only when clicked, and an empty prompt in default mode uses the slow pan.",
      "Test at 5s and 480p first, since the page does not check what each model supports.",
      "Morphing comes from big moves on complex images; use a gentler prompt, shorter length or a Negative Prompt.",
      "Reference, First Last Frame and Omni Reference models need extra inputs, so use Video Studio."
    ],
    "steps": [
      {
        "title": "Upload a clean source image",
        "body": "Choose Upload image and add one high-contrast photo with a clear subject, under 10 MB. Only images are accepted here.",
        "example": "A product photo on a plain background",
        "expect": "A small preview appears under the picker.",
        "feature": "source-upload-image"
      },
      {
        "title": "Pick a motion with a chip",
        "body": "Click a suggestion chip to fill the Motion Prompt, since it only fills when clicked. Describe one motion only.",
        "example": "Zoom into the subject with gentle focus pull",
        "expect": "The Motion Prompt box shows the chip text.",
        "feature": "motion-prompt-and-suggestion-chips"
      },
      {
        "title": "Start cheap, then animate",
        "body": "Keep Duration at 5 seconds and Resolution at 480p for a test, then press Animate. Check the subject stays stable.",
        "example": "5 seconds, 480p",
        "expect": "The result card shows the clip with its length and resolution.",
        "feature": "duration-and-resolution"
      },
      {
        "title": "Compare another model",
        "body": "Press the Model button until it reads 'Choose a model', pick an entry from MuAPI Model (I2V), and run the same image and prompt. If you pick none it uses Seedance Lite.",
        "example": "Same image and prompt, different model",
        "expect": "You can compare both clips in your generation history.",
        "feature": "model-seedance-lite-default-choose-a-model"
      },
      {
        "title": "Finish with a negative prompt and higher quality",
        "body": "With a model chosen, add a Negative Prompt and raise Resolution to 720p or 1080p for the keeper. Step back if the model rejects a setting, then Download.",
        "example": "distortion, flicker",
        "expect": "A sharper clip with less warping is downloaded.",
        "feature": "advanced-model-fields"
      },
      {
        "title": "Animate a Photo Studio shoot",
        "body": "Switch the source to 'From Photo Studio', select a saved photoshoot and animate it. This needs at least one photoshoot saved in this browser.",
        "example": "Particle dust floating in light beams",
        "expect": "The result card shows an animation of your shoot.",
        "feature": "source-from-photo-studio"
      }
    ],
    "launchIt": [
      "Offer photos-to-motion packs: each product photo becomes a 5 second clip for stories and listings.",
      "Animate your own poster or cover art for a looping visual on your channel.",
      "Turn approved storyboard frames into clips for a pitch reel.",
      "Join several clips in Timeline for a longer piece, since each clip is one move."
    ],
    "exercises": [
      "Easy: animate one photo with a chip at 5s and 480p. Success: a downloaded clip where the subject does not warp.",
      "Medium: run one photo and prompt in two models. Success: you name the truer model and raise its resolution for the final.",
      "Hard: animate three product photos with three single motions and join them in Timeline. Success: a 15 second sequence with no distortion."
    ]
  },
  "avatar": {
    "title": "Build a Talking Spokesperson from One Photo and a Voice Track",
    "summary": "Upload a face image and a voice recording in Avatar Studio, choose a model, and produce a captioned talking-presenter video.",
    "time": "~30 minutes",
    "problem": "You need a presenter for explainers, product intros or lessons, but you do not want to film yourself every time and each retake costs an afternoon. You have a good portrait and a script and want it delivered without a camera.",
    "concept": [
      "One form: choose a model, upload 'Source Video/Image' and 'Audio (for lip sync)', then 'Generate Avatar Video'.",
      "Image models (Kling Avatar, Infinite Talk) animate a photo; video models (VEED, Creatify, LatentSync) re-sync a clip.",
      "You bring the audio; text cannot be typed to be spoken, so make the voice in Audio Studio first.",
      "The form shows only what the model needs, so a missing prompt or Native Audio control means a different model.",
      "Generate is not blocked without audio, so check the upload to avoid a wasted run.",
      "To change the look, edit the face in Character Studio or Image Studio first."
    ],
    "steps": [
      {
        "title": "Prepare the voice track",
        "body": "Avatar Studio needs your own audio, so generate the narration in Audio Studio first and download it. Keep it short and without background music.",
        "example": "Hi, I am Sam, and here are three tips for healthier gums",
        "expect": "You have a clean audio file of about 20 seconds."
      },
      {
        "title": "Choose a model",
        "body": "Click the model button at the top and pick a model; the form updates to match. Try Kling Avatar v2 Standard, or keep the default LTX LipSync for a first test.",
        "example": "Kling Avatar v2 Standard",
        "expect": "The form shows the upload fields that model needs.",
        "feature": "model-selector"
      },
      {
        "title": "Upload the portrait",
        "body": "Under 'Source Video/Image' upload a clear, front-facing, well-lit portrait under 10 MB. You can also browse Pexels stock.",
        "example": "A front-facing headshot",
        "expect": "The source shows as uploaded.",
        "feature": "source-video-image-upload"
      },
      {
        "title": "Upload the audio and generate",
        "body": "Under 'Audio (for lip sync)' upload the narration (under 10 MB) and check it shows as added. Then click 'Generate Avatar Video'; the form does not block you if audio is missing.",
        "example": "narration.mp3",
        "expect": "'Avatar generated successfully!' appears and the video plays.",
        "feature": "audio-for-lip-sync"
      },
      {
        "title": "Caption and download",
        "body": "Click '💬 Add AI Captions', wait for the preview to update, then Download Video or Publish to Social.",
        "example": "Add AI Captions, then Download Video",
        "expect": "The preview shows captions and you have the downloaded file.",
        "feature": "result-actions"
      },
      {
        "title": "Compare a second model",
        "body": "Rerun with the same photo and audio in another model and keep the cleaner result.",
        "example": "Same photo and audio, second model",
        "expect": "You can name the model that matched the lips better.",
        "feature": "model-selector"
      }
    ],
    "launchIt": [
      "Offer a recurring presenter: a client headshot and script become a weekly captioned update.",
      "Create course or tutorial intros with one consistent presenter.",
      "Re-voice existing clips with a video lip sync model when a script changes.",
      "Get permission to use any face or voice, and disclose AI presenters where needed."
    ],
    "exercises": [
      "Easy: make a 10 second talking portrait with the default model. Success: the lips follow the audio.",
      "Medium: run the same photo and audio in two models and caption the better. Success: you name the better match and captions update.",
      "Hard: produce a 30 second voiced, captioned spokesperson clip. Success: a download with clean audio and a stable face."
    ]
  },
  "lipsync": {
    "title": "Dub Any Clip or Make a Portrait Speak with Lip Sync",
    "summary": "Use Portrait Image mode to make a photo talk, or Video mode to re-sync a clip to new audio, and choose a resolution that fits.",
    "time": "~30 minutes",
    "problem": "A client wants their promo in Spanish, or a script changed after the shoot and the voice no longer matches the mouth. Re-filming is costly and subtitles alone feel cheap. Or you only have a headshot that needs to deliver a greeting.",
    "concept": [
      "Portrait Image mode turns one photo plus audio into a talking video; Video mode re-syncs the mouth in a clip to new audio.",
      "Switching mode resets the model to the first in that group, so choose mode first, then model.",
      "You supply the audio from Audio Studio; the optional prompt only describes talking style and appears on some models.",
      "Resolution shows only for models that offer it, such as Infinite Talk (480p, 720p) and LTX (up to 1080p).",
      "Clear front-facing faces and clean audio under about 60 seconds give the best results.",
      "History keeps 30 entries in this browser only, so download what matters."
    ],
    "steps": [
      {
        "title": "Make the audio first",
        "body": "Lip Sync Studio is driven by an audio file, not typed text. Create a short greeting in Audio Studio without music and download it.",
        "example": "Thanks for your order, here is how to get started",
        "expect": "You have a clean audio file of about 20 seconds."
      },
      {
        "title": "Use Portrait Image mode",
        "body": "Keep '🖼 Portrait Image' selected, upload a front-facing photo under 10 MB and the audio file. Keep the default model and resolution.",
        "example": "A front-facing portrait",
        "expect": "Both uploads show a READY state.",
        "feature": "portrait-image-mode"
      },
      {
        "title": "Generate and check the lips",
        "body": "Click 'Generate ✨' and wait. If you reload mid-run, the studio resumes the job and adds it to History. Check the mouth is in time with the words, then download.",
        "example": "Download lipsync-<id>.mp4",
        "expect": "The canvas shows a talking video that follows your audio.",
        "feature": "pending-job-recovery-and-history"
      },
      {
        "title": "Raise the resolution",
        "body": "Infinite Talk, the default Portrait Image model, offers 480p and 720p. Pick 720p, press '↻ Regenerate' to reuse your inputs, and compare sharpness against waiting time.",
        "example": "480p versus 720p",
        "expect": "You can state the quality gain and time cost.",
        "feature": "resolution-picker"
      },
      {
        "title": "Dub a clip in Video mode",
        "body": "Switch to '🎬 Video' and upload a short clip under 50 MB and the new audio. The model resets to the first Video model, Sync Lipsync; pick another from the Video group if you prefer.",
        "example": "Sync Lipsync",
        "expect": "The result shows the same clip with lips matched to the new audio.",
        "feature": "video-mode"
      },
      {
        "title": "Caption and keep the result",
        "body": "Click '💬 Add AI Captions' on the best result and download it. History keeps only 30 entries in this browser, so save what matters.",
        "example": "Add AI Captions, then Download",
        "expect": "A captioned preview and a downloaded file.",
        "feature": "result-actions"
      }
    ],
    "launchIt": [
      "Offer language versions of a client's short ads: they send translated audio, you return a lip-synced cut.",
      "Make personalised greeting videos from one approved portrait and a recorded message.",
      "Fix script changes without a reshoot by replacing the speech, and bill it as a revision.",
      "Confirm the client owns the footage and has permission for any voice used."
    ],
    "exercises": [
      "Easy: make a portrait speak a 10 second clip on defaults. Success: a downloaded MP4 where the lips follow the audio.",
      "Medium: re-sync a 15 second clip to new audio in Video mode. Success: matching lips with the background intact.",
      "Hard: render one portrait at two resolutions and caption the better one. Success: two downloads, a time note and one captioned final."
    ]
  },
  "audio": {
    "title": "Produce Voice-Overs, Music and Sound Effects for Your Videos",
    "summary": "Choose the right model in Audio Studio to generate narration, a short jingle or sound effects, then download clean files for your edit.",
    "time": "~35 minutes",
    "problem": "Your videos look decent but sound amateur. Royalty-free music never fits, a voice artist for every revision is slow, and effects are scattered across sites. You need narration, a music bed and a few effects in one afternoon.",
    "concept": [
      "The form changes with the model: music models show Style and Duration, speech models show voices, effect models take short descriptions.",
      "For speech the prompt is the words spoken, so write numbers and acronyms the way you want them said.",
      "For music, put genre, mood, tempo and instruments in the prompt.",
      "There are no tone, emotion or pitch controls, so write delivery into the prompt or use Eleven v4 or Gemini TTS.",
      "Edit tools like Add Vocals or Voice Cloning need an input track (MP3, WAV, M4A up to 20MB).",
      "The built-in Audio Editor is basic; download and mix in Timeline Studio, since history is browser-only."
    ],
    "steps": [
      {
        "title": "Pick a speech model and write the script",
        "body": "Choose Minimax Speech HD or Eleven v4 in the model selector, paste your script into Prompt, pick a Voice and click 'Generate Audio'.",
        "example": "Welcome to Harbor Bakery. We open at seven every morning.",
        "expect": "A waveform player shows your narration.",
        "feature": "model-selector"
      },
      {
        "title": "Fix pronunciation in the script",
        "body": "Listen for mispronounced names or numbers, respell them the way they should sound, regenerate and press 'Download Audio'.",
        "example": "Write numbers and acronyms as spoken",
        "expect": "You have a clean take downloaded.",
        "feature": "prompt"
      },
      {
        "title": "Generate a music bed",
        "body": "Switch to Suno Create Music and describe genre, mood, tempo and instruments. Pick a Style and Duration, then generate.",
        "example": "calm lo-fi beat with soft piano, 80 bpm; Ambient; 60s",
        "expect": "A music track plays in the waveform player.",
        "feature": "style-music"
      },
      {
        "title": "Add a sound effect",
        "body": "Choose Suno Generate Sounds, type a short description and toggle Loop if you need a loopable sound. Then generate and download.",
        "example": "A car passing by",
        "expect": "A short effect appears in the player.",
        "feature": "model-specific-controls"
      },
      {
        "title": "Name files and mix them",
        "body": "Name each download by purpose and mix them in Timeline Studio. The built-in Audio Editor only does quick trim and fade, so keep it for small tweaks.",
        "example": "vo-intro, bed-lofi, sfx-car",
        "expect": "Three labelled files ready for your editor.",
        "feature": "waveform-player-and-audio-editor"
      }
    ],
    "launchIt": [
      "Sell a bundle: voice-over, music bed and two or three effects as separate files.",
      "Create 15 to 30 second intros and jingles for podcasts and channels, with two style options.",
      "Produce consistent narration for a talking avatar series.",
      "Clone a voice only with the owner's clear permission, on record."
    ],
    "exercises": [
      "Easy: generate a 15 second voice-over from a 3 sentence script. Success: a clear file with every word pronounced correctly.",
      "Medium: generate a 30 second music bed naming genre, mood, tempo and instruments. Success: a download and one note on how Style changed it.",
      "Hard: make a voice-over, music bed and two effects for a 30 second video and mix them in Timeline Studio. Success: the voice stays clear over the music."
    ]
  },
  "effects": {
    "title": "Turn One Photo into a Viral Effect, Figurine or Camera Move",
    "summary": "Pick a named preset in Effects Studio and get a styled image, a 5 second effect clip or an animated motion graphic without writing a long prompt.",
    "time": "~35 minutes",
    "problem": "You want scroll-stopping content: a figurine version of a client's portrait, a melting-cake teaser, a Dolly In on a still. But writing a prompt for each style is slow and inconsistent. You need ready effects to try on one photo in minutes.",
    "concept": [
      "Click an effect, upload one image, add an optional prompt and Generate; the first three tabs give images, the last three videos.",
      "On video tabs the prompt fills the effect template, so name the subject, not the camera.",
      "On Kontext Effects write a specific instruction like 'make the person look 20 years older'.",
      "Video tabs always give a 720p, 5 second clip; use AI VFX Studio for 10 seconds.",
      "Use clear, well-lit, front-facing photos under 10 MB, then press Compare to judge the result.",
      "Motion graphics mode makes animated titles and charts from text and can Remix saved results."
    ],
    "steps": [
      {
        "title": "Style a portrait on Nano Banana",
        "body": "Open the Nano Banana tab, search for an effect and click its card, then upload a clear portrait and press Generate. Use Compare to judge how strongly it changed the photo.",
        "example": "3D Figurine",
        "expect": "A styled still appears and Compare shows input beside output.",
        "feature": "nano-banana-tab"
      },
      {
        "title": "Make a video effect clip",
        "body": "On the Video Effects tab pick a preset, upload a photo and type the subject in 'Optional prompt...'. Allow up to 3 minutes for the 5 second 720p clip.",
        "example": "Cakeify with a photo of a mug",
        "expect": "The Output panel fills with a short effect video.",
        "feature": "video-effects-tab"
      },
      {
        "title": "Add a camera move to a still",
        "body": "On Motion Controls click a move, upload a product photo and describe the subject, not the camera. Use 'Insert into Timeline' to keep editing.",
        "example": "Dolly In, a ceramic coffee mug",
        "expect": "A 5 second clip shows the camera move on your product.",
        "feature": "motion-controls-tab"
      },
      {
        "title": "Edit a photo with Kontext Effects",
        "body": "On Kontext Effects pick an edit and write a specific instruction, since an empty prompt sends only the effect name.",
        "example": "Background Change: change the background to a sunset beach",
        "expect": "An edited still with the new background appears.",
        "feature": "kontext-effects-tab"
      },
      {
        "title": "Create a motion graphic and remix it",
        "body": "Switch the top toggle to Motion graphics, choose 16:9 and 8s, describe the graphic and Generate. Then switch to Edit, pick the result and Remix.",
        "example": "Animated sales dashboard with glowing bar charts; make bars gold",
        "expect": "A motion graphic plays, then the remix changes the bars.",
        "feature": "motion-graphics-vibe-motion-mode"
      }
    ],
    "launchIt": [
      "Sell social-profile makeovers: figurine, comic and decade looks from one portrait.",
      "Make short effect-clip teasers for products and pets, then caption and publish them.",
      "Offer animated chart intros and logo reveals as a quick add-on.",
      "Use Add to Library for your best effect and photo pairings."
    ],
    "exercises": [
      "Easy: apply one still effect to a portrait and Compare. Success: a downloaded image and a note on what changed.",
      "Medium: apply three video effects to one photo and choose the best. Success: three clips, one chosen with a reason.",
      "Hard: build a 3 part teaser (Motion Controls move, Video Effects preset, Motion graphics title) in Timeline. Success: one exported video."
    ]
  },
  "ai-vfx": {
    "title": "Add Explosions, Camera Moves and Transformations to a Single Image",
    "summary": "Use AI VFX Studio to apply a camera move, a VFX element or a viral transformation to one photo, with control of aspect, length and quality.",
    "time": "~30 minutes",
    "problem": "You make promos and action-style content, and a still of a car, a building or a person is not exciting enough. Real VFX or even a camera move would need software and hours you do not have, in the platform shape you need.",
    "concept": [
      "Three tabs: AI Effects (64), Motion Controls (47) and VFX (9, such as Building Explosion and Tornado).",
      "Click a card, add one image by upload or https link, optionally name the subject, and Generate.",
      "The prompt fills the effect template, so use a short noun phrase like 'a red sports car'.",
      "Match the image to the effect: a car for Car Explosion, a clear person for transformations.",
      "Aspect (9:16, 16:9, 1:1), Duration (5s, 10s), Size (480p, 720p) and Quality (Medium, High) default to quick tests.",
      "Output is 480p or 720p, so upscale finished clips in Video Tools."
    ],
    "steps": [
      {
        "title": "Pick a camera move card",
        "body": "Open the Motion Controls tab and click a move card to select it. You cannot type a custom effect.",
        "example": "Dolly In",
        "expect": "The card is highlighted as the selected effect.",
        "feature": "motion-controls-tab"
      },
      {
        "title": "Add one image and name the subject",
        "body": "Upload a sharp, well-lit image or paste an https link, then type a short noun phrase. The prompt fills the effect template.",
        "example": "a black leather watch",
        "expect": "The image shows in the input box and the prompt is set.",
        "feature": "image-input-upload-or-url"
      },
      {
        "title": "Test on defaults, then upgrade",
        "body": "Set Aspect first, keep 5s, 480p and Medium for a quick test, press Generate and wait for Video ready. Then rerun the keeper at 720p and High and Download.",
        "example": "16:9 Landscape, then 720p High",
        "expect": "A result card shows with a Download link.",
        "feature": "aspect-duration-size-quality-dropdowns"
      },
      {
        "title": "Try a VFX element",
        "body": "On the VFX tab pick an effect that matches your image and paste an https link to the photo. Test on defaults first.",
        "example": "Car Explosion with a clear car photo",
        "expect": "A short VFX clip appears in the results grid.",
        "feature": "vfx-tab"
      },
      {
        "title": "Try a transformation and a longer clip",
        "body": "On AI Effects pick a transformation with a clear half-body photo, keep 9:16 for short-form, and try Duration 10s on the best idea. Download keepers because the grid holds only this visit.",
        "example": "Hulk Transformation, 9:16, 10s",
        "expect": "A 10 second 9:16 clip shows the transformation and the file is downloaded.",
        "feature": "ai-effects-tab"
      }
    ],
    "launchIt": [
      "Offer a hero teaser: one product photo becomes a 720p High camera-move clip in the client's ratio.",
      "Make action-style intros for gaming, car and event channels from photos you have rights to.",
      "Test which transformations earn the most attention for your own channel.",
      "Upscale or caption in Video Tools and join clips in Timeline."
    ],
    "exercises": [
      "Easy: generate a Dolly In clip from a product photo on defaults. Success: a downloaded clip where the product stays recognisable.",
      "Medium: render one image and effect on defaults and at 720p High. Success: a short note comparing sharpness and waiting time.",
      "Hard: make three clips (camera move, VFX, AI Effect) in one aspect ratio and join them in Timeline. Success: one consistent sequence."
    ]
  },
  "videotools": {
    "title": "Upgrade, Translate and Recast Videos You Already Have",
    "summary": "Use Video Tools to upscale, restyle, reframe, caption or translate existing footage, and make a character perform a real motion with Recast.",
    "time": "~40 minutes",
    "problem": "A client sends a soft, low-resolution video and wants it sharp, captioned and in a new shape for another platform. Or you want your mascot to perform a dance someone already filmed. Re-shooting is out of the question.",
    "concept": [
      "The Tools tab has 13 tools, from upscalers and WAN 2.2 Edit Video to Luma Flash Reframe, HeyGen Video Translate and AI Captions (Vadoo).",
      "Most tools run on defaults, and the Prompt box shows only for WAN 2.2 Edit Video and Luma Modify Video.",
      "Upscalers change quality, not content, so try Pro or Topaz if the result looks the same.",
      "Recast makes one Character image perform a Motion video using Kling 3.0 Pro Motion Control, Runway Act Two or Wan2.2 Animate.",
      "Motion control has Motion transfer and Objects swap; more reference images match better.",
      "Videos are limited to 50 MB; if you also restyle a clip, edit first and upscale last."
    ],
    "steps": [
      {
        "title": "Upscale a soft clip",
        "body": "On the Tools tab keep AI Video Upscaler, upload a short clip under 50 MB and press Process Video. Compare the result at full size.",
        "example": "A low-resolution clip",
        "expect": "The player shows the clip with a Download Video button.",
        "feature": "ai-video-upscaler-ai-video-upscaler-pro-topaz-video-upscale-wan-3-0-upscale"
      },
      {
        "title": "Caption it with the free window",
        "body": "Click 'Add AI Captions' on the result and press 'Generate captions — free'. Fix wrong words in Script & Words, pick a look in Motion & Style, then press 'Render video — free'.",
        "example": "Look: Hormozi",
        "expect": "A video with burned-in captions that rendered in your browser."
      },
      {
        "title": "Restyle a clip with a prompt",
        "body": "Open the tool button at the top and choose WAN 2.2 Edit Video, upload a clip and write the change you want, then Process Video. Results depend on clip length and prompt clarity.",
        "example": "make it look like a watercolor painting",
        "expect": "The processed clip shows the new style.",
        "feature": "wan-2-2-edit-video-and-luma-modify-video"
      },
      {
        "title": "Recast a mascot",
        "body": "Open the Recast tab, upload a Motion video and a sharp mascot as the Character image, keep Kling 3.0 Pro Motion Control and set Orientation to follow the video. Generate and review.",
        "example": "A dance clip and a mascot image",
        "expect": "The mascot repeats the performance.",
        "feature": "recast-tab"
      },
      {
        "title": "Swap a product with Motion control",
        "body": "Open Motion control, choose Objects swap, upload the clip and product references, pick Seedance 2.5 Motion Control and a fitting duration, then Generate.",
        "example": "Product reference images",
        "expect": "The same scene shows the swapped product.",
        "feature": "motion-control-tab"
      }
    ],
    "launchIt": [
      "Offer footage rescue: upscale and caption old videos, with SRT or VTT files included.",
      "Sell recast videos for brands with a mascot, driven by a real performance.",
      "Create product-swap variants of one clip with Objects swap.",
      "Only process footage you have the right to modify, and check translations with the client."
    ],
    "exercises": [
      "Easy: upscale one short clip and caption it with the free AI Captions window. Success: a captioned download that is visibly sharper.",
      "Medium: run Recast with a mascot and a motion clip using both Orientation options. Success: you say which matched better.",
      "Hard: run Motion control Objects swap on a 5 to 10 second clip, then upscale and caption it. Success: one video with the swapped product and captions."
    ]
  },
  "media-hub": {
    "title": "Save Source Videos, Transcribe Them and Turn Them into Notes",
    "summary": "Download videos or audio you have the right to use, get a transcript with speaker labels, and export subtitles, notes or an article.",
    "time": "~40 minutes",
    "problem": "You repurpose interviews, podcasts and your own uploads, but they live at links. You retype subtitles, copy text by hand and lose time hunting for the right moment. You need the file, a searchable transcript and subtitles in one place.",
    "concept": [
      "It runs on the SmartVidDownloader server, so files live there and 'Open File' lets you save them from a browser tab.",
      "Everyone allowed in shares one app (history, settings, cookies), and 'Also delete files' removes files for everyone.",
      "The flow is Add URL, Fetch, Download Video or Audio, Start Download; if the format is unavailable it uses the best available.",
      "One-Click Download allows several links; playlists need a preview; Subscribe queues new uploads from a channel.",
      "Transcripts add speaker labels; 'Adjust speakers' changes labels only, and export gives .txt, .md, .srt or Video + Subs.",
      "AI skills run on built-in OpenAI, so only use content you have the right to use."
    ],
    "steps": [
      {
        "title": "Fetch a link you may use",
        "body": "Open SmartVidDownloader from the side menu, click 'Add URL', paste a link to a video you own or are licensed to use and click 'Fetch'. Wait for the video info to load.",
        "example": "A link to your own upload",
        "expect": "The Download dialog lists the available formats.",
        "feature": "download-by-link"
      },
      {
        "title": "Choose format and time range",
        "body": "Pick Download Video, open Advanced Options and set a Time range if you only need part of it. Click 'Start Download'.",
        "example": "00:00 to 05:00",
        "expect": "The item appears in the queue with progress.",
        "feature": "formats-and-quality"
      },
      {
        "title": "Watch the queue and save the file",
        "body": "Follow progress in the queue, using 'Retry Download' or 'Troubleshoot' if it fails. When done click 'Open File' and save from the browser tab, since files live on the server.",
        "example": "Open File, then save",
        "expect": "A playable file is on your computer.",
        "feature": "download-queue"
      },
      {
        "title": "Transcribe the download",
        "body": "Open the finished item and click 'Transcribe'. Wait through the steps: Preparing audio, Detecting speech and Identifying speakers. Then read the text next to the video.",
        "example": "Transcribe the interview you just saved",
        "expect": "A searchable transcript appears with speaker labels.",
        "feature": "transcripts"
      },
      {
        "title": "Fix speaker labels and wrong words",
        "body": "If voices are mixed up, click 'Adjust speakers', pick the real number and press 'Update speakers'. Then hover a line and click 'Edit' to correct wrong words.",
        "example": "Adjust speakers: 2 speakers",
        "expect": "The Speakers list shows the right people and the fixed words read correctly.",
        "feature": "speaker-labels"
      },
      {
        "title": "Export subtitles",
        "body": "Click 'Export', choose the Subtitles style in .srt or Video + Subs with Hard captions, and check the Export Preview before saving.",
        "example": "Subtitles, .srt",
        "expect": "A subtitle file or captioned video downloads.",
        "feature": "export"
      },
      {
        "title": "Turn it into an article",
        "body": "In the transcript sidebar run 'Overview', then 'Rewrite as an article', and use 'Export as Markdown'. Transcript text goes to OpenAI when you run an AI skill.",
        "example": "Rewrite as an article",
        "expect": "A Markdown article exported from the transcript.",
        "feature": "ai-skills"
      }
    ],
    "launchIt": [
      "Offer transcript and notes for podcasters: cleaned transcript, SRT subtitles and a summary per episode.",
      "Deliver captioned versions of a client's long videos, soft for platforms and hard for social.",
      "Build research packs: licensed source footage, searchable transcripts and FAQ or mind map summaries.",
      "Work only with content you own or are licensed to use."
    ],
    "exercises": [
      "Easy: download one short video you may use and save it with 'Open File'. Success: a playable file on your computer.",
      "Medium: transcribe it, fix two words and one speaker label, and export an .srt. Success: the subtitles play correctly with the video.",
      "Hard: turn a 10 minute talk into an .srt, a Markdown article and an FAQ. Success: three files with the article checked against the transcript."
    ]
  },
  "microdrama": {
    "title": "Turn One Story Idea into a Short Drama",
    "summary": "Type an idea or paste a scene script, choose the look and shape, follow the progress and download the finished drama.",
    "time": "~30 minutes",
    "problem": "You want a short story video, but you do not want to write a storyboard and generate and join every shot by hand.",
    "concept": [
      "Idea to Video writes the story and scenes for you. Script to Video starts from your own scene script.",
      "The visual style (Cinematic, Realistic, Anime, Fantasy or Documentary) sets the look of the characters, frames and clips.",
      "The video shape is 16:9, 9:16 or 1:1. Under Advanced, you can change the clip length. The video model is LTX 2 19B at 720p unless you pick another; there is no fallback to another model.",
      "You can use your own cast: up to 3 character photos and up to 3 product, place or object pictures (JPG, PNG or WebP, up to 10 MB), each with a name. A photo replaces that character's generated portrait; a picture is used in shots that mention its name. Only upload photos of yourself or of people who agreed to it.",
      "A drama is at most 6 shots (6 video clips) with at most 3 character portraits.",
      "Generation runs on your own MuAPI key and uses its paid credits. No cost estimate is shown.",
      "You can run one drama at a time. There is no voiceover, captions or editing of the script or shots.",
      "Videos are removed soon after you leave, so download yours as soon as it is ready."
    ],
    "steps": [
      {
        "title": "Choose the mode and write your story",
        "body": "Add your MuAPI key in Settings first. Then pick Idea to Video and type one clear story idea, or pick Script to Video and paste your scene script (a brief title is optional).",
        "example": "A night-shift nurse finds a letter dated ten years from now",
        "expect": "The Generate button becomes active."
      },
      {
        "title": "Add your own characters and pictures (optional)",
        "body": "Click Cast & pictures, add photos, give each a short name and use those names in your story. If a shot cannot be drawn from your upload, the drama stops with a message instead of leaving it out.",
        "example": "Character: Maya. Picture: Red Mug",
        "expect": "A thumbnail with its name for each upload, and a remove button."
      },
      {
        "title": "Pick the style and shape",
        "body": "Choose a visual style, then 16:9 for widescreen, 9:16 for phones or 1:1 for square.",
        "example": "Cinematic, 9:16",
        "expect": "The buttons show your choices."
      },
      {
        "title": "Set the advanced options",
        "body": "Choose the video model in the model picker. Open Advanced to choose the clip length and to add extra requirements such as mood, pacing or colours. Longer clips are likely to cost more credits.",
        "example": "5s clips, LTX 2 19B",
        "expect": "Your clip length and model are shown."
      },
      {
        "title": "Generate and follow the progress",
        "body": "Click Generate. This spends credits on your MuAPI key and can take many minutes. The card shows the stages from Story to Done, a percentage and a pipeline log.",
        "expect": "A new card with a progress bar; then the finished video."
      },
      {
        "title": "Download straight away",
        "body": "Play the video, then click Download to save it. Open shows it in a new tab. Videos are removed soon after you leave, so do not rely on the card as your copy.",
        "expect": "The video file is saved on your device."
      }
    ],
    "launchIt": [
      "Keep your own copy of every drama you want to use.",
      "Try 9:16 for a phone-first short story."
    ],
    "exercises": [
      "Easy: run one of the example ideas with 5s clips and download the result.",
      "Medium: write a two-character idea, choose a style and add one extra requirement.",
      "Hard: write your own scene script, use Script to Video and compare the result with your idea run."
    ]
  }
};
