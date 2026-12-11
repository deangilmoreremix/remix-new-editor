// Feature inventory for the personalization modal: the single source for its hover help (lib/help/personalizationHelp.js), the Help
// drawer and the tour-video scripts. One row per control or feature a person can meet in the modal.
//
//   key      the control's visible label, lower-case with no icon or trailing punctuation (what helpKey() in lib/help/studioHelp.js
//            produces), so the hover layer finds the row from the text on the button.
//   area     where it lives: header | step1..step4 | advanced | result.
//   group    the tour video that shows it (see VIDEO_GROUPS). `videoId` is filled in once that clip is published.
//   summary  one line shown on hover (about 90 characters at most). `what` is the longer text shown after a pause.
//   tip      an id in guided/editor/editorTips.ts when the control already has a <Tip> there. That copy wins on hover, so the row is
//            kept for the Help drawer and the videos only (no second tooltip is built from it).
//
// The words describe what a control does, never a result: nothing in the modal is billed until a person clicks a paid action.

/** Tour videos, one per group, in the order they play in the Help drawer. `slug` names the narration script and the published clip. */
export const VIDEO_GROUPS = [
  { id: 'overview', slug: 'personalization-overview', title: 'The personalization window in 60 seconds' },
  { id: 'find-business', slug: 'personalization-find-business', title: 'Step 1: Find your business' },
  { id: 'your-video', slug: 'personalization-your-video', title: 'Step 2: Choose and check your video' },
  { id: 'personalize', slug: 'personalization-personalize', title: 'Step 3: Designs, layers and looks' },
  { id: 'captions-audio', slug: 'personalization-captions-audio', title: 'Captions, voiceover and audio' },
  { id: 'preview-approve', slug: 'personalization-preview-approve', title: 'Step 4: Preview, fix and approve' },
  { id: 'advanced', slug: 'personalization-advanced', title: 'Advanced Editing' },
  { id: 'email', slug: 'personalization-email-links', title: 'Email merge-tag links' },
];

const f = (key, area, group, label, summary, what, tip) => (tip ? { key, area, group, label, summary, what, tip } : { key, area, group, label, summary, what });

export const MODAL_FEATURES = [
  // ── Header ─────────────────────────────────────────────────────────────────
  f('advanced editing', 'header', 'advanced', 'Advanced Editing', 'Switch to the full editor with every tab.', 'Adds the Client, Assets, Full Body Recast and Overlays & Create tabs. Your choices carry over, nothing is lost when you switch.'),
  f('simple mode', 'header', 'overview', 'Simple Mode', 'Back to the four guided steps.', 'Simple Mode walks you through Find your business, Your video, Personalize and Preview and approve. Your choices carry over.'),
  f('expand to fullscreen', 'header', 'overview', 'Fullscreen', 'Make the window fill the screen.', 'More room for the preview and the layer lists.'),
  f('exit fullscreen', 'header', 'overview', 'Exit fullscreen', 'Return to the normal window size.'),
  f('close personalization modal', 'header', 'overview', 'Close', 'Close the window.', 'Your work in this session is kept, so you can reopen it where you left off.'),

  // ── Steps ──────────────────────────────────────────────────────────────────
  f('find your business', 'step1', 'find-business', 'Step 1: Find your business', 'Tell us who the video is for.', 'Search for a business, enter its website, or pick a saved profile. We read its logo, photos and details to brand your video.'),
  f('your video', 'step2', 'your-video', 'Step 2: Your video', 'Choose the video to brand.', 'Pick a demo video, a Motion Studio video or upload your own.'),
  f('personalize', 'step3', 'personalize', 'Step 3: Personalize', 'Pick a design and edit the text and layers.', 'A layout is applied for you. Change the design, wording, colours, timing and captions here.'),
  f('preview and approve', 'step4', 'preview-approve', 'Step 4: Preview and approve', 'Check the result, fix issues and approve.', 'Watch the personalized video, run the one-click fixes and final checks, then approve and share it.'),
  f('continue', 'step1', 'overview', 'Continue', 'Go to the next step.', 'Needs a business in step 1 and a video in step 2. The hint beside the button says what is missing.'),

  // ── Step 1: Find your business ─────────────────────────────────────────────
  f('search by name and location', 'step1', 'find-business', 'Search by name and location', 'Look a business up by name and city.', 'Searches public map data (OpenStreetMap). Pick a result to fill in the business details.'),
  f('your business name', 'step1', 'find-business', 'Business name', 'The name shown on your video.'),
  f('https://yourbusiness.com', 'step1', 'find-business', 'Website', 'The business website we read for branding.', 'We read the public page for the logo, photos and details. Nothing is generated and nothing is charged.'),
  f('find business assets', 'step1', 'find-business', 'Find business assets', 'Read the website for logo, photos and links.', 'Collects the logo, photos, colours and social links from the public page so you can pick what to use.'),
  f('optimize discovered assets', 'step1', 'find-business', 'Optimize assets', 'Tidy the pictures we found.', 'Checks on your device for duplicates, blurry or small pictures, likely logos and products, and suggests brand colours. Nothing changes until you choose.'),
  f('use these brand colours', 'step1', 'find-business', 'Use brand colours', 'Apply the suggested palette.', 'Uses the colours found on the website for text and shapes in your video.'),

  // ── Step 2: Your video ─────────────────────────────────────────────────────
  f('ai demos', 'step2', 'your-video', 'AI Demos', 'Start from a ready-made demo video.', 'Browse the demo library and pick one to brand.'),
  f('motion studio', 'step2', 'your-video', 'Motion Studio', 'Start from a Motion Studio video.', 'Use a video you made in Motion Studio.'),
  f('upload', 'step2', 'your-video', 'Upload', 'Use your own video file.', 'Your video stays on your device until you save or share it.'),
  f('use this video', 'step2', 'your-video', 'Use this video', 'Brand this video.'),
  f('analyze video', 'step2', 'your-video', 'Check my video', 'Check scenes, sharpness, sound and pauses.', 'Samples frames and audio on your device and reports scene changes, sharpness, brightness, loudness, clipping and long pauses.'),
  f('fix audio', 'step2', 'your-video', 'Fix audio', 'Lower a clipping sound.', 'Only turns down audio that distorts. Nothing else changes.'),
  f('voice clarity', 'step2', 'your-video', 'Voice clarity', 'Make the voice cleaner.', 'Adds a low cut, presence and even levels to the voice track.'),
  f('track the subject', 'step2', 'your-video', 'Track the subject', 'Find the main person or object.', 'Uses a free on-device detector. It asks before downloading and shows how many frames the subject was found in.'),
  f('make the crop follow the subject', 'step2', 'your-video', 'Crop follows the subject', 'Keep the subject in a narrow crop.', 'Moves the crop of narrow video shapes so the subject stays in frame. Undo is available.'),
  f('keep overlays clear of the subject', 'step2', 'your-video', 'Keep overlays clear', 'Move text away from the subject.', 'Shifts overlays you have not placed by hand so they do not cover the subject.'),

  // ── Step 3 and 4: Personalize / layout / layers ────────────────────────────
  f('replace my layout (starts over)', 'step3', 'personalize', 'Replace my layout', 'Swap in this design from scratch.', 'Replaces the current layers with the design. Use Undo if you change your mind.'),
  f('add on top (keeps my layout and edits)', 'step3', 'personalize', 'Add on top', 'Add this design, keep your edits.', 'Adds the design as new layers above what you have.'),
  f('browse all designs', 'step3', 'personalize', 'Browse all designs', 'See the whole design library.', 'Every layout, animation and effect. Pick one to preview it on your video.'),
  f('save this look', 'step3', 'personalize', 'Save this look', 'Keep these colours and fonts for reuse.', 'Saves the current look in this browser so you can apply it to another video.'),
  f('snap to guides', 'step3', 'personalize', 'Snap to guides', 'Line layers up with the guides.', undefined, 'snap'),
  f('restore default layout', 'step3', 'personalize', 'Restore default layout', 'Go back to the automatic layout.', undefined, 'restoreLayout'),
  f('content', 'step3', 'personalize', 'Content tab', 'Edit what the layer says or shows.', undefined, 'inspectorTabs'),
  f('layout', 'step3', 'personalize', 'Layout tab', 'Move and resize the layer.', undefined, 'inspectorTabs'),
  f('timing', 'step3', 'personalize', 'Timing tab', 'Set when the layer appears and leaves.', undefined, 'inspectorTabs'),
  f('color and look', 'step3', 'personalize', 'Color and look', 'Colours, fonts and shadows.'),
  f('audio mix', 'step3', 'captions-audio', 'Audio mix', 'Set voice, music and original sound levels.', 'Balance the original sound, a voiceover and music, with mute and solo for each. Free, no credits.'),
  f('add a zone to keep clear', 'step3', 'personalize', 'Keep-clear zone', 'Mark an area overlays must avoid.', 'Draw a zone over a face or product. Overlays move out of it.'),
  f('quick tour', 'step3', 'overview', 'Quick tour', 'A short walkthrough of the editor.'),
  f('shortcuts', 'step3', 'overview', 'Shortcuts', 'Keyboard shortcuts for the editor.'),
  f('live: on', 'step3', 'personalize', 'Live preview', 'Edit on the live video or the still image.', undefined, 'liveToggle'),
  f('generate with ai', 'step3', 'personalize', 'Generate with AI', 'Create new imagery or footage with AI.', undefined, 'generateAi'),
  f('remove branding (ai)', 'step3', 'personalize', 'Remove branding (AI)', 'Erase an existing logo or watermark.', undefined, 'removeBranding'),

  // ── Captions, voiceover, translate ─────────────────────────────────────────
  f('open caption studio', 'step3', 'captions-audio', 'Open Caption Studio', 'Add captions on your device.', 'Free, no credits. Apply them with Use these captions in the video.'),
  f('speak this script', 'step3', 'captions-audio', 'Speak this script', 'Voice the script you wrote.', 'Opens Smart Speech with your text. A free local voice is tried first, and the result is added to the audio mix.'),
  f('translate captions to', 'step3', 'captions-audio', 'Translate captions', 'Translate captions keeping their timing.', 'Keeps the original too. Translate on this device is free.'),

  // ── Step 4: Preview, fix, approve ──────────────────────────────────────────
  f('play preview', 'step4', 'preview-approve', 'Play preview', 'Play the personalized video.'),
  f('replay preview', 'step4', 'preview-approve', 'Replay', 'Play it again from the start.'),
  f('unmute preview', 'step4', 'preview-approve', 'Unmute', 'Turn the preview sound on.'),
  f('seek preview', 'step4', 'preview-approve', 'Seek', 'Jump to a point in the video.'),
  f('preview position', 'step4', 'preview-approve', 'Position', 'Jump to a point in the video.'),
  f('fix', 'step4', 'preview-approve', 'Fix', 'Apply the fix for this issue.', 'One change, with Undo.'),
  f('fix all safe issues', 'step4', 'preview-approve', 'Fix all safe issues', 'Apply every low-risk fix at once.', 'Placement, readability, cropping, audio and assets. Fixes that were not checked say so. One Undo reverses them.'),
  f('review all', 'step4', 'preview-approve', 'Review all', 'Look at every suggested fix first.'),
  f('review', 'step4', 'preview-approve', 'Review', 'See what this fix would change.'),
  f('youtube / website', 'step4', 'preview-approve', 'YouTube / website safe zone', 'Show the area that stays visible on YouTube and web players.', 'Player controls cover the bottom edge while hovering, so keep text and logos inside the guide.'),
  f('share or copy link', 'step4', 'preview-approve', 'Share or copy link', 'Get a link to the approved video.'),
  f('approve this personalization', 'step4', 'preview-approve', 'Approve', 'Mark this version as approved.', 'Shows Approved once done. You can still go back and edit.'),
  f('back to personalization', 'step4', 'preview-approve', 'Back to personalization', 'Return to editing.'),
  f('switch to advanced view', 'step4', 'advanced', 'Advanced Editing', 'Open the full editor with every tab.', 'Your choices carry over, nothing is lost when you switch.'),
  f('template name', 'step3', 'personalize', 'Template name', 'Name for the saved template.'),
  f('switch before after', 'step4', 'preview-approve', 'Switch', 'Flip between the original and personalized video.', 'Compare shows them side by side.'),
  f('business introduction', 'step4', 'personalize', 'Business Introduction', 'Your logo and business name with an opening headline.'),
  f('product showcase', 'step4', 'personalize', 'Product Showcase', 'Product image with a title and promotional text.'),
  f('service promotion', 'step4', 'personalize', 'Service Promotion', 'Service image with a description and your branding.'),
  f('special offer', 'step4', 'personalize', 'Special Offer', 'Your promotional offer with an animated call to action.'),
  f('branded ending', 'step4', 'personalize', 'Branded Ending', 'Logo, contact details and a final call to action.'),
  f('send to social publishing', 'step4', 'preview-approve', 'Send to social publishing', 'Open the publisher with this video.', 'You choose the accounts and confirm before anything is posted.'),
  f('cancel', 'advanced', 'advanced', 'Cancel', 'Stop and keep things as they were.'),
  f('none: start straight on your video', 'step4', 'personalize', 'No opening scene', 'Start straight on your video.'),
  f('in advanced editing', 'step4', 'advanced', 'In Advanced Editing', 'Open the full editor for this.'),

  // ── Advanced Editing tabs ──────────────────────────────────────────────────
  f('client', 'advanced', 'advanced', 'Client', 'The business or person this is for.', 'Find a business and edit its profile: name, contact details, brand colours and offer.'),
  f('profile', 'advanced', 'advanced', 'Profile', 'Edit the saved business details.'),
  f('assets', 'advanced', 'advanced', 'Assets', 'Logos, photos and files for this client.', 'Pictures found on the website and files you add. Drop them onto the video.'),
  f('full body recast', 'advanced', 'advanced', 'Full Body Recast', 'Put a different person in the video.', 'Replaces the person in a video with someone from your photos. The credit notice is shown before it runs, and the original video stays selectable.'),
  f('overlays & create', 'advanced', 'advanced', 'Overlays & Create', 'Layers, prompt and the final render.', 'Build overlays, edit the prompt and create the personalized result.'),

  // ── Step 3 form (keys are the field labels / aria-labels) ──────────────────
  f('headline', 'step3', 'personalize', 'Headline', 'The main line shown on your video.', 'Leave it empty to use the business name.'),
  f('tagline', 'step3', 'personalize', 'Tagline', 'A short line about what makes you different.', 'Optional. Shown under the headline.'),
  f('offer', 'step3', 'personalize', 'Offer', 'A deal or promise to feature.', 'Optional. Leave it empty unless you have one.'),
  f('call to action', 'step3', 'personalize', 'Call to action', 'What viewers should do next.', 'For example Book a free quote. Suggestions built from your details appear under the box.'),
  f('phone', 'step3', 'personalize', 'Phone', 'Shown on the branded end card.'),
  f('primary brand color', 'step3', 'personalize', 'Primary colour', 'The main brand colour.'),
  f('accent brand color', 'step3', 'personalize', 'Accent colour', 'A second colour for highlights and buttons.'),
  f('text brand color', 'step3', 'personalize', 'Text colour', 'The colour used for text on the video.'),
  f('shade behind text', 'step3', 'personalize', 'Shade behind text', 'Darken the video behind text so it reads.'),
  f('suggest wording', 'step3', 'personalize', 'Suggest wording', 'Free wording ideas from your details.', 'Built on your device from what you already entered. They state facts you gave, nothing invented.'),
  f('generate free content', 'step3', 'captions-audio', 'Generate free content', 'Write a short video script, free.', 'Builds a script from your business details. Speak this script can then voice it.'),
  f('what to personalize', 'step3', 'personalize', 'What to personalize', 'Tick what should change for each viewer.', 'For example the name, voice or language. Spoken-personalization tools appear once a voice or language item is ticked.'),
  f('preview my video', 'step3', 'personalize', 'Preview my video', 'See the video with your details in it.', 'Goes to Step 4. Nothing is generated or charged.'),

  // ── Step 4 editor: video settings, scenes, timing ──────────────────────────
  f('video shape', 'step4', 'preview-approve', 'Video shape', 'Choose 16:9, 9:16, 1:1 or 4:5.', 'Match where it will be posted: wide for YouTube, tall for Reels, TikTok and Shorts.'),
  f('smoothness', 'step4', 'preview-approve', 'Smoothness', 'Frames per second: 24, 30 or 60.', 'Higher looks smoother and makes bigger files.'),
  f('length (seconds)', 'step4', 'preview-approve', 'Length', 'How long the personalized video runs.'),
  f('opening scene', 'step4', 'personalize', 'Opening scene', 'A scene that plays before your video.', 'Any design works here. Choose None to start straight on your video.'),
  f('closing scene', 'step4', 'personalize', 'Closing scene', 'A scene that plays after your video.', 'It replaces the branded end card. Any design works here.'),
  f('animation categories', 'step4', 'personalize', 'Animation categories', 'Filter the library by kind.', 'Headlines, charts, lower thirds, transitions and more. The number is how many there are.'),
  f('add animation', 'step4', 'personalize', 'Add animation', 'Place this animation over your video.', 'Overlay animations sit on top of your video. Change when they start in the list above.'),
  f('add as intro', 'step4', 'personalize', 'Add as intro', 'Play this full-frame animation first.'),
  f('add as outro', 'step4', 'personalize', 'Add as outro', 'Play this full-frame animation last.'),
  f('show more animations', 'step4', 'personalize', 'Show more', 'Load more animations.'),
  f('preview speed', 'step4', 'preview-approve', 'Preview speed', 'Play the preview slower or faster.', 'Only changes how you watch it, not the exported video.'),
  f('layer image', 'step4', 'personalize', 'Layer image', 'Pick which picture this layer shows.'),
  f('image shape', 'step4', 'personalize', 'Image shape', 'Crop the picture to a shape.'),
  f('border colour', 'step4', 'personalize', 'Border colour', 'Add a coloured border to the picture.'),
  f('border width', 'step4', 'personalize', 'Border width', 'How thick the border is.'),
  f('shadow', 'step4', 'personalize', 'Shadow', 'How strong the picture\u2019s shadow is.'),
  f('image shadow', 'step4', 'personalize', 'Image shadow', 'Add a soft shadow behind the picture.'),
  f('image fit', 'step4', 'personalize', 'Image fit', 'Fill the frame or show the whole picture.', 'Cover fills the frame and may crop. Contain shows the entire picture.'),
  f('image exit', 'step4', 'personalize', 'Image exit', 'How the picture leaves the screen.'),

  // ── Result view ────────────────────────────────────────────────────────────
  f('personalized prompt', 'result', 'email', 'Personalized prompt', 'The prompt with this client’s details filled in.'),
  f('original prompt', 'result', 'email', 'Original prompt', 'The prompt as it was before personalizing.'),
  f('email snippet', 'result', 'email', 'Email snippet', 'Paste-ready text and image for an email.', 'One merge-tag link works for Mailchimp, Klaviyo, HubSpot and others.'),
];
