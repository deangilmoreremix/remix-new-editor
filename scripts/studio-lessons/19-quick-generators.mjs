export default {
  'text-to-image': {
    title: 'Go from a rough idea to a generated image in minutes',
    summary: 'Use the Text to Image launcher to pick a model or a proven example prompt, then open Image Studio pre-filled and generate your first image.',
    time: '~15 minutes',
    problem: 'You run a small coffee shop and need a hero image for tomorrow\'s promo post. You have a vague idea ("cozy cafe, morning light") but dozens of model names and a blank prompt box leave you stuck. You need a starting point that already works.',
    concept: [
      'Text to Image is a menu, not a generator: it has no prompt box or Generate button, and every card opens Image Studio.',
      'The Available Models grid shows 27 featured models out of the 84 text-to-image models in Image Studio, tagged by family.',
      'Example Prompts are templates: Try this puts the prompt and the badge model into Image Studio, and you swap in your own subject.',
      'A model is pre-selected only if Image Studio has the same name; cards like SDXL or Ideogram v3 open on your last-used model instead.',
      'GTM Boost turns a rough marketing idea into a prompt and sends it to Image Studio when you click Apply.',
    ],
    steps: [
      {
        "title": "Scan the Available Models grid",
        "body": "Open #/text-to-image and look at the Available Models grid. This page is a menu, so nothing generates here; you are only choosing two families that fit your job.",
        "example": "Flux and Nano, one from each family badge",
        "expect": "You have two model names noted and know the grid shows 27 of the 84 models.",
        "feature": "available-models"
      },
      {
        "title": "Start from an example prompt",
        "body": "Click Try this on the Example Prompts card closest to your idea. It opens Image Studio with the prompt in the box and the badge model selected when the name matches.",
        "example": "The Flux Dev cityscape example",
        "expect": "Image Studio is open with the prompt text already filled in.",
        "feature": "example-prompts"
      },
      {
        "title": "Rewrite the prompt for your subject",
        "body": "Swap the example subject for your own in the Image Studio prompt box. Keep it to one scene so the model has a single clear job.",
        "example": "Cozy cafe interior, warm morning light, steaming latte on a wooden table",
        "expect": "The prompt describes your subject, light and setting in one or two sentences."
      },
      {
        "title": "Check the model and set the ratio",
        "body": "Look at the model button in Image Studio, because cards with no exact match open on your last-used model. Re-pick the model if needed, then set the aspect ratio for where the image will be used.",
        "example": "Square for a feed post",
        "expect": "The model button shows the model you want and the ratio matches the placement."
      },
      {
        "title": "Generate and refine one thing at a time",
        "body": "Click Generate in Image Studio. Check the subject, the light and any garbled details, and change only one part of the prompt per retry so you learn what helped.",
        "expect": "You have a generated image and know what you would change for the next try."
      },
      {
        "title": "Try GTM Boost for a marketing prompt",
        "body": "Back on the launcher, click GTM Boost, write your idea, pick an angle, audience and goal, then click Boost and Apply. Image Studio opens with the boosted prompt for you to compare.",
        "example": "Spring latte promo for commuters",
        "expect": "Image Studio opens with a prompt written by GTM Boost in the prompt box.",
        "feature": "gtm-boost"
      }
    ],
    launchIt: [
      'Use the winning image as a promo post, menu banner or thumbnail, generated at the final ratio.',
      'Sell local businesses three image options from three models so they can choose from a comparison.',
      'Save the prompts that worked as a personal library for faster client turnarounds.',
    ],
    exercises: [
      'Easy: Click Try this on any example and generate in Image Studio. Success: one image exists and you can name its model.',
      'Medium: Click three model cards and check the model button each time. Success: you note which pre-selected correctly.',
      'Hard: Use GTM Boost for a real business and generate three variations at a real ratio. Success: you pick one and justify it.',
    ],
  },

  'image-to-image': {
    title: 'Pick the right way to edit or restyle a photo you already have',
    summary: 'Learn which route fits a photo edit: Edit Studio for focused tools, or Image Studio with a reference image for free-form restyling.',
    time: '~20 minutes',
    problem: 'A client sends a plain product photo and wants the messy background removed, a watercolor poster version, and a cleaner web look. One tool will not do all of it. You need to know which of the two editing routes fits each request.',
    concept: [
      'Image to Image is a launcher: it has no upload, prompt box or Generate button, only links to the studios.',
      'Get Started Free and Start Editing open Edit Studio; model cards, examples and GTM Boost open Image Studio.',
      'The grid mixes editing models (Nano Banana Edit, Flux Kontext, Seededit) with tools like AI Background Remover and AI Face Swap.',
      'Image Studio switches to image-to-image models only after you add a reference image; examples arrive with no photo attached.',
      'Most clicked models are not pre-selected, so add your image first, then pick the editing model with the model button.',
    ],
    steps: [
      {
        "title": "Sort the request into the right studio",
        "body": "Decide first whether the job is a defined tool or a style change. Remove Background or Face Swap belong in Edit Studio, while a free-form restyle belongs in Image Studio with a reference image.",
        "example": "Remove the background vs make a watercolor poster",
        "expect": "Each request is assigned to Edit Studio or Image Studio before you click anything.",
        "feature": "available-models"
      },
      {
        "title": "Run the defined job in Edit Studio",
        "body": "Open #/image-to-image and click Start Editing, which opens Edit Studio. Choose the matching tool, upload your photo and run it.",
        "example": "Remove Background on the product photo",
        "expect": "You get a clean cutout and the edges look right at full size.",
        "feature": "start-editing"
      },
      {
        "title": "Pick an example transformation",
        "body": "For the style change, click the example card; it opens Image Studio with the text in the prompt box. No image is attached yet, so do not generate.",
        "example": "Convert to watercolor painting style with soft colors",
        "expect": "Image Studio is open with the example text in the prompt box.",
        "feature": "example-transformations"
      },
      {
        "title": "Add your photo and choose an editing model",
        "body": "In Image Studio add your photo as a reference image, which switches it to image-to-image models. Then pick an editing model with the model button, since the clicked card is rarely pre-selected.",
        "example": "Nano Banana Edit",
        "expect": "The model list shows image-to-image models and your chosen model is selected."
      },
      {
        "title": "Say what must stay, then generate",
        "body": "Add what to protect to the prompt, click Generate and check the result against the original. If the product changed shape, tighten the wording.",
        "example": "Keep the product shape and label text readable",
        "expect": "The style changed but the product is still recognizable."
      }
    ],
    launchIt: [
      'Offer a photo refresh package: a clean cutout from Edit Studio plus a stylized version from Image Studio.',
      'Post a before and after of one photo in two styles as honest content for your channel.',
      'Keep the original, and add an Upscale Suite pass when the final file needs to be bigger for print.',
    ],
    exercises: [
      'Easy: Click Start Editing and run Remove Background on one photo in Edit Studio. Success: you get a clean cutout.',
      'Medium: Use the watercolor example with your own reference photo in Image Studio. Success: subject kept, style changed, model named.',
      'Hard: Make a cutout in Edit Studio and a restyled poster in Image Studio from one photo. Success: both intact, with a line on why each studio.',
    ],
  },

  'text-to-video': {
    title: 'Start a video clip from words with a model and prompt ready to go',
    summary: 'Use the Text to Video launcher to choose a video model or example prompt, then generate a clip in Video Studio with duration and ratio set.',
    time: '~20 minutes',
    problem: 'You need a five-second background clip for a promo video, but you have no footage and no budget for a shoot. With over a hundred models and no idea how to describe motion, you do not know where to begin.',
    concept: [
      'Text to Video is a starting page: no prompt box, duration, ratio or Generate button, and every control opens Video Studio.',
      'It shows 28 featured models out of the 115 text-to-video models in Video Studio; durations and resolutions depend on the model.',
      'Example Prompts show how to write for video, like a drone shot flying over a futuristic city at sunset.',
      'Some cards (Kling v2.5, Seedance v2.0, Hailuo 2.3) have no match, so Video Studio opens on Seedance Lite; check the model button.',
      'Use this launcher when you start from words; pick Image to Video for a picture and Video to Video for footage.',
    ],
    steps: [
      {
        "title": "Pick the example closest to your shot",
        "body": "Open #/text-to-video and read the Example Prompts. Click Try this on the one whose camera movement matches your need; it opens Video Studio with the prompt filled in.",
        "example": "A drone shot flying over a futuristic city at sunset",
        "expect": "Video Studio opens with the example text in the prompt box.",
        "feature": "example-prompts"
      },
      {
        "title": "Confirm the model in Video Studio",
        "body": "Check the model button, because cards like Kling v2.5 or Hailuo 2.3 have no match and Video Studio falls back to Seedance Lite. Re-pick the model you want.",
        "example": "Search the picker for your model name",
        "expect": "The model button shows the model you intend to use.",
        "feature": "available-models"
      },
      {
        "title": "Rewrite the prompt with a camera move",
        "body": "Describe subject, camera move and light in one or two sentences. Say how the camera moves, as the example prompts do.",
        "example": "Slow push-in on a steaming espresso cup, morning window light, soft background blur",
        "expect": "The prompt names a subject, a camera move and the light."
      },
      {
        "title": "Set aspect ratio and duration",
        "body": "Set these in Video Studio, not on the launcher, since durations and resolutions depend on the model. Match the final placement.",
        "example": "Vertical for a Reel or Short",
        "expect": "Ratio and duration match where the clip will be used."
      },
      {
        "title": "Generate and check the result",
        "body": "Click Generate in Video Studio. Watch for the camera move you asked for, warping on the subject and a usable last frame.",
        "expect": "You have a clip and know whether the move, subject and ending are usable."
      },
      {
        "title": "Refine by changing one thing",
        "body": "If it misses, change only the camera move, the subject or the model. Changing several at once hides what actually helped.",
        "expect": "The second clip differs from the first in just one respect."
      }
    ],
    launchIt: [
      'Use the clip as B-roll, a looping background or an ad opener in your editor.',
      'Offer clients three short clips from different models for one brief so they choose a look first.',
      'Keep a personal list of camera-move phrases like push-in and drone flyover for faster prompts.',
    ],
    exercises: [
      'Easy: Click Try this and generate in Video Studio. Success: you have a finished clip and can name its model.',
      'Medium: Click a model card with no exact match and fix the model in Video Studio. Success: the clip uses the model you intended.',
      'Hard: Prompt a real product, generate at a real ratio, then regenerate changing only the camera move. Success: you explain which clip is better.',
    ],
  },

  'image-to-video': {
    title: 'Bring a still image to life with the right motion prompt',
    summary: 'Use the Image to Video launcher to find motion wording, then attach your own image in Video Studio and animate it with an image-to-video model.',
    time: '~20 minutes',
    problem: 'You have a strong product photo, but feeds reward movement and a still gets scrolled past. You want a short animated version without reshooting. The trap: generating right away makes a new clip from text instead of animating your picture.',
    concept: [
      'Image to Video is a launcher with no upload or Generate button; an example only supplies a motion prompt to Video Studio.',
      'The page passes no model and no image, so Video Studio opens on its text-to-video list (default Seedance Lite).',
      'Attaching a start image in Video Studio switches it to image-to-video; only then pick a model like Kling I2V or Seedance I2V.',
      'Write motion, not content: a smooth camera pan left or a gentle breathing animation, since the image already shows the scene.',
      'The grid shows 19 featured models out of 188 image-to-video models, so treat it as a map of families.',
    ],
    steps: [
      {
        "title": "Browse the model families first",
        "body": "Open #/image-to-video and scan the Available Models grid: 19 featured of 188. Clicking a card does not select it in Video Studio, so note one or two names to search for later.",
        "example": "Kling I2V or Seedance I2V",
        "expect": "You have one or two model names written down to pick after your image is attached.",
        "feature": "available-models"
      },
      {
        "title": "Choose a motion example",
        "body": "Click Try this on an example. It opens Video Studio with only the motion prompt filled in; no image or model is passed.",
        "example": "Create a dynamic zoom out effect",
        "expect": "Video Studio is open with the motion text in the prompt box.",
        "feature": "example-animations"
      },
      {
        "title": "Attach your image first",
        "body": "Click the image (start frame) button in Video Studio and attach your picture. This switches it to image-to-video; generating before this makes a text-to-video clip instead.",
        "example": "Your product photo",
        "expect": "The studio shows your image as the start frame in image-to-video mode."
      },
      {
        "title": "Pick an image-to-video model",
        "body": "Open the model picker and search for a model name from your list, because the card you clicked was not carried over. Choose it only after the image is attached.",
        "example": "Kling I2V or Seedance I2V",
        "expect": "The picker lists image-to-video models and yours is selected."
      },
      {
        "title": "Write motion only",
        "body": "The image already shows the scene, so describe movement and camera work, and say what must stay still.",
        "example": "Slow zoom out revealing the full product, background stays still",
        "expect": "The prompt names a movement and does not re-describe the picture."
      },
      {
        "title": "Generate and check the first frame",
        "body": "Click Generate in Video Studio. Check that the first frame matches your image and the subject does not warp.",
        "expect": "The clip starts from your image and the subject keeps its shape."
      },
      {
        "title": "Tune the amount of motion",
        "body": "If the motion is too wild, soften the wording with words like gentle or slow. If it barely moves, name the camera move more directly.",
        "expect": "A second clip whose movement is calmer or clearer than the first one."
      }
    ],
    launchIt: [
      'Turn product photos into short animated ads, keeping the still as the poster frame.',
      'Post one animated illustration or portrait as a Reel or Short, with several moves from one image.',
      'Make the still in Image Studio first and sell still plus motion as a bundle.',
    ],
    exercises: [
      'Easy: Click an example, attach a photo in Video Studio and generate. Success: the clip starts from your photo.',
      'Medium: Animate one image with a camera pan and a zoom out. Success: two clips and a note on which suits the image.',
      'Hard: Make a product image, then animate it with a model chosen after attaching it. Success: product shape and label stay intact.',
    ],
  },

  'video-to-video': {
    title: 'Transform footage you already have instead of shooting new clips',
    summary: 'Understand how video-to-video works: open Video Studio, attach your clip, and choose a workflow like watermark removal, editing, extending or motion transfer.',
    time: '~20 minutes',
    problem: 'You have a clip that is almost right: it has an unwanted watermark, ends too early, or needs a different look without a reshoot. You need to know where video-to-video jobs actually start and what the clip must satisfy first.',
    concept: [
      'Video to Video is a starting page with two buttons: Get Started Free and GTM Boost, both opening Video Studio.',
      'Attaching a video with the video button in Video Studio switches it to its video-to-video model list.',
      'The list has 77 entries, starting with AI Video Watermark Remover, plus Edit video, Extend uploaded video and Motion transfer.',
      'Some workflows need a prompt or a character image; watermark removal needs no prompt.',
      'Video uploads are limited to 50MB, so trim long clips and keep the original safe.',
    ],
    steps: [
      {
        "title": "State the job in one sentence",
        "body": "Before clicking, decide what you want from the clip, because that picks the workflow. Options in Video Studio include watermark removal, Edit video, Extend uploaded video and Motion transfer.",
        "example": "Remove the logo, or extend the last scene",
        "expect": "You have one sentence naming the job and the workflow."
      },
      {
        "title": "Check the file before you upload",
        "body": "Video uploads are limited to 50MB, so trim or compress long clips and keep the original safe. Only use footage you own or are licensed to edit.",
        "expect": "Your clip is under 50MB and a copy of the original is stored."
      },
      {
        "title": "Open Video Studio from the launcher",
        "body": "Open #/video-to-video and click Get Started Free. For help wording an edit, click GTM Boost, describe the video, click Boost, then Apply.",
        "example": "Describe the clip and the look you want",
        "expect": "Video Studio opens, in text-to-video until you attach a video.",
        "feature": "get-started-free"
      },
      {
        "title": "Attach the clip and pick a workflow",
        "body": "Click the video button in Video Studio and attach your clip. The studio switches to its video-to-video list of 77 entries, starting with AI Video Watermark Remover.",
        "expect": "The model list changes and you can select the workflow you chose.",
        "feature": "video-to-video-in-video-studio"
      },
      {
        "title": "Add a prompt only if asked, then Generate",
        "body": "Some workflows need a prompt or a character image; watermark removal needs no prompt. Fill what the workflow asks for, then click Generate.",
        "example": "Warm cinematic color grade, keep the action unchanged",
        "expect": "A new clip is generated with the inputs the workflow required."
      },
      {
        "title": "Compare with the original",
        "body": "Play the result next to your original and check motion, faces and edges. Keep both versions until you are sure.",
        "expect": "You can say what changed and whether the result is usable."
      }
    ],
    launchIt: [
      'Offer clip cleanup and restyling as a service, for clients who want a fix instead of a reshoot.',
      'Stretch limited footage into several variations of one clip for your channel.',
      'Tell clients what you changed, and only work on footage you own or are licensed to edit.',
    ],
    exercises: [
      'Easy: Click Get Started Free and attach a short clip in Video Studio. Success: AI Video Watermark Remover appears first.',
      'Medium: Write a prompt with GTM Boost, Apply it, and run an edit workflow. Success: you describe what changed in one sentence.',
      'Hard: Run two workflows (for example edit and extend) on one clip. Success: you keep the better one and note each input needed.',
    ],
  },

  'video-watermark': {
    title: 'Clean watermarks and logos off your own videos',
    summary: 'Learn the Video Studio watermark remover step by step, and which of the four tool cards fits your clip, for footage you own or are licensed to edit.',
    time: '~15 minutes',
    problem: 'A recording has a leftover logo, channel watermark or overlaid caption and you need a clean version fast. The page looks like a tool, but nothing is uploaded there, so people click around and get no result.',
    concept: [
      'The Video Watermark Remover page is an information page; all buttons and cards open Video Studio, where removal happens.',
      'Four cards: AI Video Watermark Remover, AI Video Logo Remover, Seedance 2 Watermark Remover and Video Background Remover.',
      'The Logo Remover card uses the same model, which also removes captions; for still-photo objects use Image Studio\'s AI Object Eraser.',
      'No prompt is needed: after upload the prompt reads Video ready, click Generate to remove watermark.',
      'Only edit footage you own or are licensed to edit; removal runs on your API key and upload needs credits.',
    ],
    steps: [
      {
        "title": "Pick the card that fits the problem",
        "body": "The Available Tools cards all open Video Studio with a model chosen for you. Use the watermark card for logos and captions, the Seedance 2 card for its watermark, and Video Background Remover to cut out the subject.",
        "example": "AI Video Watermark Remover for a channel logo",
        "expect": "You know which card matches your clip.",
        "feature": "logo-seedance-and-background-remover-cards"
      },
      {
        "title": "Open Video Studio and sign in",
        "body": "Click Remove Watermarks Free to open Video Studio. Removal runs on your API key and upload needs credits; without a key the sign-in window opens first.",
        "expect": "Video Studio is open and you are signed in with credits.",
        "feature": "remove-watermarks-free-button"
      },
      {
        "title": "Prepare a short test clip",
        "body": "Trim a short test clip first, and keep the original untouched in another folder. Only use footage you own or are licensed to edit.",
        "expect": "A short test clip plus a safe copy of the original."
      },
      {
        "title": "Upload with the video button",
        "body": "Click the video button left of the prompt (tooltip Upload video to remove watermark) and choose the clip. The model switches to AI Video Watermark Remover and the prompt is greyed out.",
        "expect": "The prompt reads Video ready, click Generate to remove watermark, and the button shows a green tick.",
        "feature": "removing-a-watermark-in-video-studio"
      },
      {
        "title": "Generate and review the result",
        "body": "Leave the prompt alone and click Generate. Play the output all the way through, looking at the area where the watermark was for blur or ghosting.",
        "expect": "A clean video with no blur or ghosting where the mark was. If it looks good, download it."
      }
    ],
    launchIt: [
      'Offer footage clean-up for clients\' own branded clips, with their permission documented.',
      'Clean up your own older clips before you repost them, and keep the original file.',
      'Pair it with Upscale Suite when the clean video also needs more resolution, and deliver the original too.',
    ],
    exercises: [
      'Easy: Click Remove Watermarks Free and attach a clip with the video button. Success: the prompt greys out with the Video ready message.',
      'Medium: Run the remover on a short clip you own with a logo. Success: you download it and note any ghosting or blur.',
      'Hard: Process a clip with moving background behind the mark and compare side by side. Success: original kept, with a client note on rights.',
    ],
  },
};
