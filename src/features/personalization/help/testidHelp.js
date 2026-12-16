// Hover help for personalization-modal controls whose visible label changes, repeats or carries data ("Hide 3 duplicates", "Cut 2 time in
// seconds"). The hover layer looks a control up here by its data-testid, inside the modal only (see resolveHelpByTestId in
// lib/help/personalizationHelp.js). Each value is [name, one-line summary (about 90 characters at most), longer text shown after a pause].
//
// The words describe what a control does, not what it will find. Cost is stated where there is one: everything in Smart Tools runs on
// this device and is free unless the text says a one-time download is needed.

export const TESTID_HELP = {
  // ── Smart Tools: Optimize assets ───────────────────────────────────────────────────────────────────────
  'optimize-assets': ['Optimize assets', 'Check your pictures for duplicates, blur and likely logos.', 'Runs on this device and is free. Nothing is uploaded or changed until you choose an action below.'],
  'detect-product': ['Detect product', 'Find the product in this picture.', 'A free on-device model looks for the product box so you can crop to it. It may ask before a one-time download.'],
  'crop-product': ['Crop to product', 'Add a cropped copy of this picture to your products.', 'The original is unchanged. Uses the crop box found or set for this picture.'],
  'reset-product-crop': ['Reset crop', 'Discard the crop box for this picture.', 'No copy is added. Detect product or Crop by hand starts a new one.'],
  'crop-manual': ['Crop by hand', 'Choose the crop box yourself.', 'Opens Left, Top, Width and Height sliders for this picture.'],
  'read-text': ['Read text', 'Read the words in this picture.', 'Uses a free on-device reader. The first use asks before it downloads about 15 MB.'],
  'ocr-go': ['Download and read', 'Download the reader once, then read this picture.', 'About 15 MB, kept by your browser afterwards. The picture itself never leaves this device.'],
  'ocr-confirm': ['Accurate', 'Tick once you have checked this reading.', 'Prices and offers need your confirmation before you can copy them.'],
  'ocr-copy': ['Copy', 'Copy this line of text.', 'Machine reading can contain mistakes, so check it first. Lines with prices or offers stay off until you tick the box.'],
  'assign-best': ['Assign best pictures to the video', 'Put the best logo and product picture in the empty slots.', 'Only fills empty slots. A picture you already chose, or a locked layer, is left alone.'],
  'hide-duplicates': ['Hide duplicates', 'Hide the near-duplicate pictures.', 'Nothing is deleted. "Restore all" brings them back.'],
  'use-palette': ['Use these brand colours', 'Use the colours found in the pictures.', 'Asks before it replaces the colours already on the overlay.'],
  'palette-confirm-yes': ['Replace', 'Replace the overlay colours with the found ones.', 'You can change the colours again in the editor.'],

  // ── Smart Tools: Check my video ────────────────────────────────────────────────────────────────────────
  'analyze-video': ['Analyze video', 'Check scenes, sharpness, brightness and sound.', 'Looks at sampled frames and the audio on this device. Free; the video never leaves your browser.'],
  'fix-audio': ['Fix audio', 'Lower the video sound if it distorts.', 'Only lowers the volume to avoid clipping. It cannot make a quiet clip louder.'],
  'improve-video': ['Improve video', 'Apply a gentle automatic look.', 'Adjusts brightness and a little contrast and colour. Skipped if you already set a look. Undo restores it.'],
  'undo-improve': ['Undo', 'Put the look back as it was.', 'Restores the look you had before Improve video.'],
  'follow-subject': ['Smart crop: follow subject', 'Keep the subject in frame for narrow shapes.', 'Needs a subject marked first. Works for 9:16, 1:1 and 4:5, and is the same in the preview and the export.'],
  'reset-crop': ['Reset crop', 'Centre the crop again.', 'Removes the follow-the-subject crop position.'],
  'crop-x': ['Crop horizontal position', 'Slide the crop left or right.', 'Changes where narrower shapes cut the picture.'],
  'crop-w': ['Crop width', 'How wide the crop box is, as a share of the picture.', 'Drag to make the product crop wider or narrower.'],
  'crop-h': ['Crop height', 'How tall the crop box is, as a share of the picture.', 'Drag to make the product crop taller or shorter.'],
  'crop-y': ['Crop vertical position', 'Slide the crop up or down.', 'Changes where narrower shapes cut the picture.'],

  // ── Smart Tools: free content ──────────────────────────────────────────────────────────────────────────
  'free-content-toggle': ['Generate free content', 'Show or hide headline, script and translation helpers.', 'Built from your own details with templates, on this device, at no cost. No paid service is called.'],
  'fc-headline': ['Use this headline', 'Put this headline on the video.', 'Replaces the headline text. You can edit it afterwards.'],
  'fc-cta': ['Use this call to action', 'Put this call to action on the video.', 'Replaces the call-to-action text. You can edit it afterwards.'],
  'fc-claim-yes': ['It is accurate, use it', 'Confirm the price or promotion is true.', 'Only use an offer that is accurate and still valid.'],
  'fc-script': ['Video script', 'A short script from your details.', 'Edit freely. The word count shows roughly how long it takes to say.'],
  'fc-description': ['Video description', 'A description for posts and your landing page.', 'Written from your details. Edit it before you use it.'],
  'fc-translate': ['Translate on this device', 'Translate the description into the language chosen.', 'Free and private. The first use may ask before a one-time download. Check the result before using it.'],
  'fc-share': ['Share or copy', 'Share the text or copy it.', 'Uses your device share sheet where there is one, otherwise copies to the clipboard.'],
  'fc-translated': ['Translation', 'The translated text. Review it first.', 'Machine translation can be wrong. Edit it before use.'],
  'idea-layout': ['Try this layout', 'Switch to a design that suits your words.', 'The reason is shown on the button. Nothing is generated; it only changes the layout.'],
  'fit-text': ['Fit text to its box and time', 'Resize or retime text that is too long or too fast.', 'Changes text size and how long it stays on screen. Your words are not changed.'],
  'reading-speed': ['Reading speed', 'How fast viewers are expected to read.', 'Relaxed, Comfortable or Quick words per second. Used to decide how long text needs to stay on screen.'],
  'ai-headline': ['Write headlines', 'Ask your browser\'s built-in AI for headlines.', 'Runs on this device. It may ask before a large one-time model download. Nothing is applied until you click a line.'],
  'ai-tagline': ['Write taglines', 'Ask your browser\'s built-in AI for taglines.', 'Runs on this device. Nothing is applied until you click a line.'],
  'ai-cta': ['Write calls to action', 'Ask your browser\'s built-in AI for calls to action.', 'Runs on this device. Nothing is applied until you click a line.'],
  'ai-consent-yes': ['Continue', 'Allow the one-time model download.', 'Your browser downloads and stores its own language model. Nothing leaves this device.'],
  'ai-line': ['Use this line', 'Put this suggestion on the video.', 'Review it first: it was written by the browser\'s AI.'],

  // ── Smart Tools: thumbnails and transcript ─────────────────────────────────────────────────────────────
  'suggest-thumbnails': ['Suggest thumbnails', 'Pick sharp, well-lit frames from the video.', 'Free and made on this device. It does not detect faces.'],
  'thumb-pick': ['Choose this frame', 'Use this frame for the thumbnail.', 'You can add a title before making it.'],
  'thumb-title': ['Thumbnail title', 'The words shown on the thumbnail.', 'Defaults to the business name.'],
  'make-thumbnail': ['Make thumbnail', 'Build the thumbnail image.', 'Adds your title, logo and colours. A Download PNG button appears when it is ready.'],
  'transcript-hit': ['Jump to this moment', 'Move the preview to where this was said.', 'Seeks the preview to that point in the video.'],
  'highlight': ['Jump to this moment', 'A moment that may be worth a look.', 'A guess from speech and scene changes, not a prediction of what performs well.'],
  'copy-chapters': ['Copy chapters', 'Copy the suggested chapter list.', 'Asks you to confirm because the titles are automatic.'],
  'copy-chapters-yes': ['Yes, copy', 'Copy the chapters to the clipboard.', 'Paste them into your video description and check the titles.'],
  'copy-cuts': ['Copy cut list', 'Copy the suggested cuts as text.', 'Nothing is cut here. Use the list in your editor.'],

  // ── Smart Tools: faces, lines, subject tracking ────────────────────────────────────────────────────────
  'find-faces': ['Keep faces clear', 'Find faces and keep text and logos off them.', 'Needs a browser with a built-in face detector. Runs on this device.'],
  'clear-faces': ['Clear faces', 'Stop keeping the found faces clear.', 'Removes the face zones this tool added.'],
  'track-subject': ['Track the subject', 'Follow the main person or object through the video.', 'Runs on this device, boxes only, nobody is identified. Free; the video never leaves your browser.'],
  'track-scrub': ['Check a moment', 'Slide to check where the subject was found.', 'Green is found, amber is filled in between two finds.'],
  'track-priority': ['Which subject to follow', 'Choose what counts as the subject.', 'Choose which kind of subject the tracker should favour. You can check the result by scrubbing the timeline.'],
  'track-approve': ['Include this overlay', 'Allow this layer to be moved.', 'This layer is locked, placed by hand, or already has keyframes. Tick to include it anyway.'],
  'track-undo': ['Undo', 'Put the layers and crop back.', 'Restores what they were before tracking.'],

  // ── Smart Tools: scenes, background, pauses ────────────────────────────────────────────────────────────
  'apply-scene-timing': ['Time overlays to scenes', 'Line logo and call to action up with scene changes.', 'Layers you timed by hand or locked are left alone. Undo restores the old timing.'],
  'undo-scene-timing': ['Undo', 'Restore the previous overlay timing.', 'Puts the start and end times back as they were.'],
  'scene-boundary-time': ['Cut time in seconds', 'Move where this scene change is.', 'Adjust a cut the check got wrong.'],
  'scene-boundary-delete': ['Remove cut', 'Delete this scene change.', 'Use it when a cut was found by mistake.'],
  'bg-blur': ['Blur', 'Blur the presenter\'s background.', 'Applies a blurred background to the presenter. Turn off or Undo puts it back.'],
  'bg-brand': ['Brand colour', 'Replace the background with your brand colour.', 'Uses the primary brand colour behind the presenter. Turn off or Undo puts it back.'],
  'bg-gradient': ['Brand gradient', 'Replace the background with a brand gradient.', 'Blends your two brand colours behind the presenter. Turn off or Undo puts it back.'],
  'bg-undo': ['Undo', 'Remove the background change.', 'Goes back to what you had before.'],
  'silence-start': ['Pause start (seconds)', 'When this pause begins.', 'Edit it if the check marked the wrong spot.'],
  'silence-end': ['Pause end (seconds)', 'When this pause ends.', 'Edit it if the check marked the wrong spot.'],
  'silence-show': ['Show', 'Move the preview to this pause.', 'Seeks the preview to the start of it.'],
  'silence-remove': ['Not a pause', 'Take this out of the list.', 'Use it when someone is speaking here.'],
  'silence-copy': ['Copy list', 'Copy the pauses as text.', 'Nothing is cut. Use the list in your editor.'],
  'silence-download': ['Download .csv', 'Save the pauses as a spreadsheet file.', 'A CSV you can open in any spreadsheet app.'],
  'silence-add': ['Add a pause', 'Add a pause the check missed.', 'Starts a one-second pause you can adjust.'],
  'silence-vad': ['Check pauses for speech', 'Remove pauses that have speech in them.', 'Runs a small speech-detection model on this device. It may ask before a one-time download of about 2 MB.'],
  'silence-consent-yes': ['Check pauses', 'Run the speech check.', 'Downloads the small model if it is not already in the app.'],

  // ── Smart Tools: placeholders and safe zones ───────────────────────────────────────────────────────────
  'token-input': ['Text to show instead', 'Type the words that should replace this placeholder.', 'The placeholder is still unfilled in the video.'],
  'token-apply': ['Use', 'Replace the placeholder with what you typed.', 'Applied wherever the placeholder appears.'],
  'zone-chip': ['Show guides for this platform', 'Show its caption and button areas.', 'These are estimates: platforms do not publish exact sizes and change their layout.'],
  'zone-reset': ['Back to the estimate', 'Undo your margin changes.', 'Returns the guides to the platform estimate.'],
  'zone-remove': ['Remove zone', 'Delete this protected zone.', 'Logos and text no longer keep clear of it.'],
  'zone-add': ['Add a zone to keep clear', 'Mark an area that logos and text avoid.', 'Moving a zone re-runs the layout check. Hand-placed or locked layers stay put.'],

  // ── Overlay editor ─────────────────────────────────────────────────────────────────────────────────────
  'editor-add-design': ['Add a design', 'Open the list of designs you can add.', 'Each design adds its own text and picture layers to the video.'],
  'design-restore-defaults': ['Restore design defaults', 'Clear your changes to this design.', 'Puts back its original text, colour, font and picture.'],
  'design-remove': ['Remove design', 'Take this design off the video.', 'Asks you to confirm first.'],
  'design-remove-confirm': ['Yes, remove', 'Remove this design from the video.', 'Its layers go away.'],
  'overlay-lock-position': ['Lock position', 'Stop automatic layout from moving this layer.', 'Locked layers stay where you put them when the layout check runs.'],

  // ── Email merge-tag links ──────────────────────────────────────────────────────────────────────────────
  'pz-email-base': ['Video link', 'The web address of your published personalized video.', 'It must start with https:// and point to a page that reads token values from the link.'],
  'pz-email-provider': ['Email provider', 'Choose the tool you send email with.', 'Sets how merge tags are written. Providers under "not checked" use a shared list: send yourself a test.'],
  'pz-email-preload': ['Preload video', 'Let the page start loading the video early.', 'Off adds preload=none to the link, so the video waits until someone presses play.'],
  'pz-email-custom-open': ['Starts with', 'The characters that open a merge tag.', 'For example << for <<FirstName>>.'],
  'pz-email-custom-close': ['Ends with', 'The characters that close a merge tag.', 'For example >> for <<FirstName>>.'],
  'pz-email-custom-fields': ['Field names', 'Match your tokens to your provider\'s field names.', 'One per line, like firstName=FirstName. Leave empty to use the token names as they are.'],
  'pz-email-copy-link': ['Copy link', 'Copy the personalized link.', 'Paste it into the button or link in your campaign.'],
  'pz-email-recipient': ['Recipient id tag', 'Lets you see views per recipient.', 'Use your provider\'s unique id tag, so each view can be matched to a person.'],
  'pz-email-utm': ['Campaign name (UTM)', 'A name for your analytics.', 'Optional. Added to the link so your analytics show which campaign it came from.'],
  'pz-email-private': ['Put email and phone in the link', 'Include contact details in the web address.', 'They will be visible in the URL, so leave it off unless you need them.'],
  'pz-email-poster': ['Poster image URL', 'A picture to show in the email.', 'Optional. Must start with https://. Without one, the snippet uses a button.'],
  'pz-email-copy-snippet': ['Copy snippet', 'Copy the email snippet.', 'Email cannot play video, so this shows a picture or button that opens the personalized video.'],
  'pz-email-load-leads': ['Load saved leads', 'Make one link for each saved lead.', 'Reads your saved leads from the lead finder.'],
  'pz-email-download-csv': ['Download CSV', 'Save every lead\'s link as a spreadsheet file.', 'One row per lead, ready to import into your email tool.'],

  // ── Full Body Recast ─────────────────────────────────────────────────────────────────────────────────────
  'pz-recast-view-larger': ['View larger', 'Open the example result bigger.', 'Shows the example in a larger window.'],
  'pz-recast-person': ['Choose this person', 'Use this photo as the new person.', 'The clip is recast with the person in the chosen photo.'],
  'pz-recast-add-photo': ['Add photo', 'Add a photo of the person.', 'Greyed out when the photo limit is reached: remove one in Assets first.'],
  'pz-recast-run': ['Recast full body', 'Replace the person in the clip with the person in the photo.', 'The clip\'s movement, camera and location are kept. The result is silent. Needs the likeness permission box ticked.'],

  // ── Transcript variables (voice for names) ───────────────────────────────────────────────────────────────
  'transcript-model': ['Transcription model', 'Choose between fast and more accurate timing.', 'Fast is 40 MB, Accurate timing 80 MB and Best timing 250 MB. The model downloads once and runs in your browser.'],
  'transcript-start': ['Transcribe this video', 'Turn the speech into text, in your browser.', 'Free. The first use may download a model.'],
  'transcript-variable': ['Turn back into words', 'Click to turn this variable back into the original words.', 'The words are left as they were spoken.'],
  'transcript-word': ['Select word', 'Click a word to select it.', 'Shift-click another word to select a phrase.'],
  'transcript-variable-pick': ['Variable', 'What this selection will be replaced with.', 'For example the business name or a contact name.'],
  'transcript-make': ['Make variable', 'Mark the selected words as a variable.', 'Each contact then hears their own value in that spot.'],
  'transcript-play': ['Play original part', 'Hear the part that will be replaced.', 'Use the nudge buttons until it covers exactly that word.'],
  'transcript-start-minus': ['Start earlier', 'Move the start 0.05 seconds earlier.', 'Word times are approximate, so nudge until it covers exactly the word.'],
  'transcript-start-plus': ['Start later', 'Move the start 0.05 seconds later.', 'Word times are approximate, so nudge until it covers exactly the word.'],
  'transcript-end-minus': ['End earlier', 'Move the end 0.05 seconds earlier.', 'Word times are approximate, so nudge until it covers exactly the word.'],
  'transcript-end-plus': ['End later', 'Move the end 0.05 seconds later.', 'Word times are approximate, so nudge until it covers exactly the word.'],
  'transcript-voice': ['Voice', 'The voice that speaks the new words.', 'Used to say each variable value.'],
  'transcript-download': ['Download the voice model', 'Download the voice once, about 93 MB.', 'Kept on your device afterwards. The voice then runs in your browser, free.'],
  'transcript-build': ['Preview personalized audio', 'Build the audio with the new words in it.', 'Lets you listen before it is added to the video.'],
  'transcript-add': ['Use this audio in the video', 'Add the personalized audio to the video.', 'Saves a copy of the audio to this project\'s storage, and asks first. It replaces any earlier version.'],
  'transcript-cancel': ['Cancel', 'Stop what is running.', 'Nothing is added.'],

  // ── Batch spoken lines ───────────────────────────────────────────────────────────────────────────────────
  'batch-toggle': ['Batch spoken lines', 'Make a spoken line for each saved contact.', 'Runs in your browser: no credits, nothing uploaded.'],
  'batch-resume-previous': ['Resume it', 'Carry on with the unfinished batch.', 'Continues where it stopped.'],
  'batch-discard': ['Discard', 'Throw the unfinished batch away.', 'Nothing is saved.'],
  'batch-script': ['Line for each contact', 'The sentence spoken for every contact.', 'Use your variables, like the name, so each recording is different.'],
  'batch-voice': ['Voice', 'The voice that speaks each line.', 'The same voice is used for every contact.'],
  'batch-download': ['Download the voice model', 'Download the voice once, about 93 MB.', 'Kept on your device afterwards. Runs in your browser, free.'],
  'batch-start': ['Speak for contacts', 'Make one recording per saved contact.', 'Contacts missing a value the line uses will fail.'],
  'batch-pause': ['Pause', 'Pause the batch.', 'Carry on later with Resume.'],
  'batch-resume': ['Resume', 'Carry on with the batch.', 'Starts again where it paused.'],
  'batch-cancel': ['Cancel', 'Stop the batch.', 'Finished recordings are kept.'],
  'batch-retry': ['Retry failed', 'Try the failed contacts again.', 'Only the ones that failed or were cancelled.'],
  'batch-clear': ['Clear batch', 'Empty the batch.', 'Removes the recordings from this list.'],
  'batch-save': ['Save audio', 'Save this contact\'s recording.', 'Downloads the audio file.'],

  // ── Captions panel ───────────────────────────────────────────────────────────────────────────────────────
  'caption-translate-lang': ['Translate captions to', 'The language to translate into.', 'The translated captions are kept as another version.'],
  'caption-translate-go': ['Translate', 'Translate the captions.', 'May ask before a one-time download. Check the result before using it.'],
  'caption-version': ['Caption language', 'Show the captions in this language.', 'Switches between the original and any translations.'],
  'captions-open-studio': ['Open Caption Studio', 'Transcribe, edit, restyle and recolour captions.', 'Free, on this device, in one window.'],
  'captions-enabled': ['Show captions', 'Turn the captions on or off.', 'Off hides them from the video without deleting them.'],
  'captions-clear-now': ['Move them clear', 'Move the captions out of the way of other layers.', 'Fixes an overlap flagged above.'],
  'captions-srt': ['Download .srt', 'Save the captions as an SRT file.', 'The most widely accepted caption file.'],
  'captions-vtt': ['Download .vtt', 'Save the captions as a WebVTT file.', 'The format for web video players.'],
  'captions-txt': ['Download .txt', 'Save the words as plain text.', 'No timing, just the transcript.'],
  'captions-ass': ['Download .ass', 'Save the captions with their styling.', 'For editors that read Advanced SubStation files.'],
  'captions-copy': ['Copy text', 'Copy the caption words.', 'No timing, just the words.'],
  'captions-remove': ['Remove captions', 'Delete the captions from this project.', 'You can transcribe again from Caption Studio.'],

  // ── Step 2 / Step 3 small controls ───────────────────────────────────────────────────────────────────────
  'pz-business-rating-chip': ['Use their rating', 'Use this rating line as your tagline.', 'Taken from the business profile. Check it is current before you use it.'],
  'pz-rating-chip': ['Use the rating from their website', 'Use this rating line as your tagline.', 'Found on the business\'s own site. Check it is current before you use it.'],
  'demo-clear-filters': ['Clear filters', 'Show every demo video again.', 'Removes the category and search filters.'],
  'demo-empty-clear-filters': ['Clear filters', 'Show every demo video again.', 'Nothing matched, so remove the filters.'],
  'demo-show-more': ['Show more', 'Show more demo videos.', 'Adds the next batch to the list.'],

  // ── Audio mix ────────────────────────────────────────────────────────────────────────────────────────────
  'audio-video-volume': ['Video sound volume', 'How loud the video\'s own sound is.', 'Your original video\'s sound is never changed; this sets how it is mixed.'],
  'audio-video-mute': ['Mute video sound', 'Silence the video\'s own sound.', 'Music and voiceover tracks keep playing.'],
  'audio-video-solo': ['Solo video sound', 'Hear only the video\'s own sound.', 'Other tracks are muted while this is on.'],
  'audio-track-mute': ['Mute this track', 'Silence this track.', 'Click again to bring it back.'],
  'audio-track-solo': ['Solo this track', 'Hear only this track.', 'Other tracks are muted while this is on.'],
  'audio-track-volume': ['Track volume', 'How loud this track is.', 'Slide between silent and full volume.'],
  'audio-track-kind': ['Track type', 'Say whether this is music or a voiceover.', 'Music or Voiceover.'],
  'audio-file': ['Add audio file', 'Upload music or a voiceover.', 'Free, no credits. MP3, M4A, WAV, OGG or AAC, up to 25 MB each.'],

  // ── Talking photo (practice preview) ─────────────────────────────────────────────────────────────────────
  'talking-toggle': ['Talking photo (practice preview)', 'Make a photo appear to speak.', 'Free, in your browser. It is a practice preview with simple cartoon-style mouth movement, labelled AI-generated.'],
  'talking-consent': ['Permission', 'Confirm you may use the photo and the voice.', 'You need permission from the person in the photo, and from the speaker for their voice or audio.'],
  'talking-photo-file': ['Photo', 'Choose the photo to animate.', 'Switched on after you tick the permission box.'],
  'talking-face': ['Face to animate', 'Choose which face to animate.', 'The largest face is the default.'],
  'talking-script': ['What it says', 'The words the photo will speak.', 'Spoken by the free local voice. The voice model downloads once, about 93 MB.'],
  'talking-audio-file': ['Audio file', 'Use your own audio instead of typed words.', 'You need permission from the speaker.'],
  'talking-run': ['Make the talking photo', 'Create the practice video.', 'Runs in your browser. Models download once after you agree.'],
  'batchvideo-toggle': ['Batch talking-photo videos', 'Make one talking-photo video per saved contact.', 'Free, in your browser, one at a time. Keep the tab visible while it renders.'],
  'batchvideo-consent': ['Permission', 'Confirm you may animate this person.', 'You need permission from the person in the photo to animate their likeness in every video.'],
  'batchvideo-photo': ['Spokesperson photo', 'The photo used for every contact.', 'Switched on after you tick the permission box.'],
  'batchvideo-script': ['Line for each contact', 'The sentence spoken in every video.', 'Use your variables, like the name, so each video is different.'],
  'batchvideo-start': ['Make the videos', 'Create one video per saved contact.', 'Contacts missing a value the line uses will fail. A reload keeps finished videos but does not resume an unfinished batch.'],
  'batchvideo-pause': ['Pause', 'Pause the batch.', 'Carry on later with Resume.'],
  'batchvideo-resume': ['Resume', 'Carry on with the batch.', 'Starts again where it paused.'],
  'batchvideo-retry': ['Retry failed', 'Try the failed contacts again.', 'Only the ones that failed.'],
  'batchvideo-save': ['Save video', 'Save this contact\'s video.', 'Downloads the finished video.'],

  // ── Translate text ───────────────────────────────────────────────────────────────────────────────────────
  'translate-toggle': ['Translate text', 'Translate your text on this device.', 'Free: no credits, nothing uploaded. Variables like names are kept.'],
  'translate-src': ['Text to translate', 'The words to translate.', 'Variables are allowed and stay as they are.'],
  'translate-from': ['From', 'The language you wrote in.', 'Choose the language of the text.'],
  'translate-to': ['To', 'The language to translate into.', 'Choose the language you want.'],
  'translate-run': ['Translate', 'Translate the text.', 'Runs in your browser. May ask before a one-time download.'],
  'translate-out': ['Translation', 'The translated text. Edit it if needed.', 'Machine translation can miss domain words, so read it before you use it.'],
  'translate-copy': ['Copy', 'Copy the translation.', 'Copies it to the clipboard.'],

  // ── Saved searches, flags, filters ───────────────────────────────────────────────────────────────────────
  'save-search-open': ['Save this search', 'Keep this search to run again later.', 'Saves the business type, place and radius under a name.'],
  'save-search-name': ['Search name', 'What to call this saved search.', 'Up to 80 characters.'],
  'save-search-confirm': ['Save', 'Save the search under this name.', 'It then appears in your saved list.'],
  'saved-search-run': ['Run saved search', 'Search again with these settings.', 'Fills in the business type, place and radius, then searches.'],
  'saved-search-delete': ['Delete saved search', 'Remove this saved search.', 'Businesses you already found are not affected.'],
  'looks-wrong-open': ['Looks wrong', 'Flag this business as a bad match.', 'Pick a reason. It is hidden from your results, and you can undo it.'],
  'hidden-toggle': ['Show or hide flagged', 'See the businesses you flagged.', 'Click again to hide them.'],
  'hidden-undo': ['Undo flags', 'Bring every flagged business back.', 'Clears all your Looks wrong flags for this list.'],
  'pz-csv-import': ['Import CSV', 'Add businesses from a CSV file.', 'Uses a scraper export. Up to 5 MB. Rows it cannot read are skipped.'],
  'pz-csv-import-input': ['CSV file', 'Choose the CSV file to import.', 'Up to 5 MB.'],

  // ── Compare original and personalized speech ─────────────────────────────────────────────────────────────
  'compare-play': ['Play or pause', 'Play both versions in step.', 'Switch between them while it plays to hear the difference.'],
  'compare-a': ['Original', 'Listen to the original voice.', 'Stays at the same spot when you switch.'],
  'compare-b': ['Personalized', 'Listen to the personalized voice.', 'Stays at the same spot when you switch.'],
  'compare-scrub': ['Position', 'Jump to any spot in the audio.', 'Drag to move through the clip.'],
  'compare-segment': ['Hear a replaced part', 'Play one replaced part, before then after.', 'Plays the original, then the personalized version of that part.'],
  'compare-stop': ['Stop', 'Stop the comparison.', 'Ends the current before/after playback.'],

  // ── Colour picker ────────────────────────────────────────────────────────────────────────────────────────
  'color-field-trigger': ['Colour', 'Open the colour picker.', 'Pick a colour from the area, type a hex code, or choose a swatch.'],
  'color-field-area': ['Saturation and brightness', 'Drag to choose how vivid and bright.', 'Left is washed out, right is vivid; top is bright, bottom is dark.'],
  'color-field-hue': ['Hue', 'Slide to choose the base colour.', 'Red, yellow, green, blue and back to red.'],
  'color-field-hex': ['Hex colour', 'Type an exact colour code.', 'For example #FFFFFF for white.'],
  'color-field-auto': ['Auto', 'Pick white or dark text automatically.', 'Chooses whichever reads best on your video.'],

  // ── Keyframes ────────────────────────────────────────────────────────────────────────────────────────────
  'keyframe-add': ['Add keyframe', 'Save this layer\'s current look at the playhead.', 'Add a second one later and change a value: the layer glides between them.'],
  'keyframe-preset': ['Start from a motion', 'Begin with a ready-made motion.', 'Replaces the layer\'s keyframes with the preset. You can tweak them after.'],
  'keyframe-clear': ['Clear all', 'Remove every keyframe on this layer.', 'The layer stops moving between keyframes.'],
  'keyframe-seek': ['Go to keyframe', 'Move the playhead to this keyframe.', 'Lets you see or edit it.'],
  'keyframe-easing': ['Easing', 'How the motion eases after this keyframe.', 'Controls the speed curve to the next keyframe.'],
  'keyframe-delete': ['Delete keyframe', 'Remove this keyframe.', 'The layer then glides between the keyframes that remain.'],

  // ── Lead insights, outreach, recovery ────────────────────────────────────────────────────────────────────
  'outreach-toggle': ['Outreach draft', 'Show or hide a draft message to this business.', 'Built from what was found about them. You can edit it before copying.'],
  'outreach-text': ['Outreach message', 'Edit the draft before you copy it.', 'Nothing is sent from here.'],
  'outreach-copy': ['Copy subject + message', 'Copy the subject and message.', 'Paste it into your own email.'],
  'pz-error-retry': ['Try again', 'Run the step that failed again.', 'Use this if the problem was temporary.'],
  'pz-error-return': ['Return to editing', 'Go back to where you were.', 'Your work is kept.'],
  'pz-readiness-more': ['More suggestions', 'Show the rest of the checklist.', 'Extra things worth fixing before you approve.'],

  // ── Pictures, layout, subject ────────────────────────────────────────────────────────────────────────────
  'caption-drag-handle': ['Move captions', 'Drag to move the captions up or down.', 'Release where you want them.'],
  'layout-quality-apply': ['Apply recommended placement', 'Move layers to the suggested spots.', 'Never moves a layer you placed by hand or locked.'],
  'layout-quality-restore': ['Restore recommended placement', 'Put layers back to the suggested spots.', 'Replaces hand placement. Locked layers stay.'],
  'subject-find': ['Find the subject for me', 'Look for the main subject in the footage.', 'Free, on this device. May ask to download a small model once.'],
  'subject-find-clear': ['Clear found subject', 'Forget the subject it found.', 'Layout goes back to the default.'],
  'local-ai-confirm': ['Download and continue', 'Download the free on-device model once.', 'It runs on this device, costs nothing, and stays in this browser.'],
  'local-ai-decline': ['Not now', 'Skip the download.', 'Nothing is downloaded or changed.'],
  'local-ai-cancel': ['Cancel', 'Stop the on-device job.', 'You can run it again later.'],
  'look-reset': ['Reset look', 'Undo the colour look.', 'Puts the colour adjustments back to normal.'],
  'fx-reset': ['Reset effects', 'Undo this layer\'s effects.', 'Puts its effects back to normal.'],
  'options-edit': ['Change these options', 'Go back to step 3 to change them.', 'Your choices are kept.'],

  // ── Presenter background ─────────────────────────────────────────────────────────────────────────────────
  'cutout-toggle-panel': ['Presenter background', 'Cut out the person and change what is behind them.', 'Done in your browser, no credits used.'],
  'cutout-bg-file': ['Background file', 'Choose a picture or video for the background.', 'It is placed behind the cut-out person.'],
  'cutout-bg-business': ['Use a business picture', 'Put this picture behind the person.', 'One of the pictures already found for the business.'],

  // ── Remove branding (uses credits) ───────────────────────────────────────────────────────────────────────
  'remove-branding-rights': ['I have the right', 'Confirm you may edit this video.', 'Required before the button turns on.'],
  'remove-branding-confirm-button': ['Remove branding', 'Erase logos, watermarks and captions with AI.', 'Uses your account credits. Your original is kept.'],
  'remove-branding-stop': ['Stop waiting', 'Stop waiting for the result.', 'Cannot recall the job; it may still use credits.'],

  // ── Spoken line, copy ideas, brand kit, tour ─────────────────────────────────────────────────────────────
  'spoken-toggle': ['Spoken personalization', 'Say a personalised line in the video.', 'Open to write or generate the line.'],
  'spoken-open': ['Write a spoken line', 'Write what the video says out loud.', 'You can include variables such as the name.'],
  'copy-suggest-toggle': ['Wording ideas', 'Show or hide suggested wording.', 'Pick one to use it.'],
  'brand-kit-apply': ['Apply brand kit', 'Use your brand colours and logo here.', 'Changes the look of the layers in this video.'],
  'design-browse-all': ['Browse the full library', 'Show or hide every design.', 'Instead of just the recommended ones.'],
  'review-all': ['Review all', 'Show every final check.', 'Click again to hide the full list.'],
  'extra-formats-run': ['Download shapes', 'Render the shapes you ticked and download them.', 'Each shape is rendered from the approved video. You can cancel while it runs.'],
  'pz-export-all-shapes': ['Export every shape', 'Render the approved video in every shape.', 'Includes 16:9, 9:16 and 1:1.'],
  'editor-tour-next': ['Next', 'Go to the next tip.', 'The tour is only about the layer editor.'],
  'editor-tour-done': ['Done', 'Finish the tour.', 'You can reopen it later.'],
  'editor-tour-skip': ['Skip tour', 'Close the tour.', 'It will not interrupt again.'],

  // ── Timeline, library, templates ─────────────────────────────────────────────────────────────────────────
  'timeline-start': ['Start time', 'When this layer appears.', 'Drag or use arrow keys to change it.'],
  'timeline-end': ['End time', 'When this layer disappears.', 'Drag or use arrow keys to change it.'],
  'timeline-audio-move': ['Move audio on the timeline', 'Slide this audio earlier or later.', 'Changes when it starts.'],
  'timeline-audio-end': ['Audio plays until', 'Drag to change when this audio stops.', 'Arrow keys work too.'],
  'library-group': ['Animation category', 'Show only this kind of animation.', 'All shows everything. Pick a category to narrow the list.'],
  'personalization-template-show-more': ['Show more', 'Show more templates.', 'Loads the next set.'],
  'personalization-template-use': ['Use this template', 'Start from this template.', 'You can edit every layer afterwards.'],
  'personalization-template-card': ['Template', 'Select this template.', 'Preview before you use it.'],
  'motion-template-use': ['Use this motion', 'Apply this motion template.', 'You can change it afterwards.'],

  // ── Preview and approve: video size and extra files ──────────────────────────────────
  'modal-export-resolution': ['Video size', 'Choose 720p, 1080p or 4K for the finished video.', 'A size is greyed out when this browser\'s video encoder cannot make it. If H.264 is missing, a WebM file is written instead.'],
  'modal-export-wav': ['Narration (.wav)', 'Save only the spoken narration as a WAV file.', 'Places each voiceover exactly where the preview plays it, with its level and fades. Music and the video\'s own sound are left out.'],
  'modal-export-srt': ['Captions (.srt)', 'Save the captions as an SRT file.', 'The same lines and times the video shows, from the spoken words.'],
  'modal-export-vtt': ['Captions (.vtt)', 'Save the captions as a WebVTT file.', 'The same lines and times as the video, for web players.'],
  'modal-export-captions-json': ['Captions (.json)', 'Save the captions with the time of each word.', 'Word times are included where the voice was timed word by word.'],
  'modal-export-timing': ['Timing (.json)', 'Save where each voiceover, music track and layer is placed.', 'The plan the preview plays and the render follows, including whether the speech timing was verified.'],
  'modal-render-retry': ['Try again', 'Render the video again with the same settings.', 'Starts a new render after one failed or was stopped.'],
};

export function testIdHelpKeys() {
  return Object.keys(TESTID_HELP);
}
