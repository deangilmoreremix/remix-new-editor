/**
 * The "video slot" fields every design with a video card offers in the page editor:
 *   slotImage  any https picture (a personalized image, a thumbnail, a graphic): shown as the video's picture,
 *              or on its own when the page has no video
 *   slotVideo  any https video you made (instead of the page's video)
 *   bakedPlay  the design's own picture already shows a play button (no second one is drawn over it)
 * Labels contain "picture" / "video you made" so withImagePickers() swaps in the library-aware fields.
 */
export const slotFields = () => ({
  slotImage: { type: 'text', label: 'Picture in the video slot (e.g. a personalized image; use {{custom3}} to show each contact\'s own picture)' },
  slotVideo: { type: 'text', label: 'Video in the video slot (a video you made)' },
  viewerType: { type: 'radio', label: 'Viewer shows', options: [{ label: 'Auto', value: 'auto' }, { label: 'Video', value: 'video' }, { label: 'Still only', value: 'still' }] },
  viewerCover: { type: 'text', label: 'Animated cover picture (a GIF from the thumbnail designer; moves until the video is played)' },
  viewerAlt: { type: 'text', label: 'Screen-reader description of the viewer (alt text)' },
  viewerAspect: { type: 'select', label: 'Viewer shape', options: [{ label: 'Design default', value: '' }, { label: 'Wide 16:9', value: '16 / 9' }, { label: 'Classic 4:3', value: '4 / 3' }, { label: 'Square 1:1', value: '1 / 1' }, { label: 'Tall 9:16', value: '9 / 16' }] },
  viewerControls: { type: 'radio', label: 'Video controls', options: [{ label: 'Show', value: 'yes' }, { label: 'Hide', value: 'no' }] },
  viewerAutoplay: { type: 'radio', label: 'Start playing by itself (muted, live page only)', options: [{ label: 'No', value: 'no' }, { label: 'Yes', value: 'yes' }] },
  viewerLoop: { type: 'radio', label: 'Play again when it ends', options: [{ label: 'No', value: 'no' }, { label: 'Yes', value: 'yes' }] },
  viewerCaption: { type: 'text', label: 'Caption under the viewer' },
  viewerStart: { type: 'number', label: 'Start the video at (seconds)', min: 0 },
  viewerEnd: { type: 'number', label: 'Stop the video at (seconds, leave 0 to play to the end)', min: 0 },
  viewerPosterAt: { type: 'number', label: 'Show the frame at (seconds) as the picture, when no picture is set', min: 0 },
  viewerSubtitles: { type: 'text', label: 'Subtitles file (.vtt link; your own uploads work best)' },
  viewerOverlay: { type: 'text', label: 'Text on the video (e.g. Hi {{firstname|there}}, this is for you)' },
  viewerCtaAt: { type: 'number', label: 'Show a button at (seconds, 0 = off; always shown here in the editor)', min: 0 },
  viewerCtaLabel: { type: 'text', label: 'Button text on the video' },
  viewerCtaUrl: { type: 'text', label: 'Button link on the video (web link, mailto: or #lead)' },
  viewerExtras: { type: 'radio', label: 'Speed menu and Picture-in-Picture button under the video', options: [{ label: 'No', value: 'no' }, { label: 'Yes', value: 'yes' }] },
  viewerQualities: { type: 'textarea', label: 'Other versions of the video for a Quality menu (one per line: 720p | https://link-to-the-video-file; the page\'s own video is always the first choice)' },
  bakedPlay: { type: 'radio', label: "The design's picture already shows a play button", options: [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }] },
});

export const SLOT_DEFAULTS = { slotImage: '', slotVideo: '', bakedPlay: 'no', viewerType: 'auto', viewerCover: '', viewerAlt: '', viewerAspect: '', viewerControls: 'yes', viewerAutoplay: 'no', viewerLoop: 'no', viewerCaption: '', viewerStart: 0, viewerEnd: 0, viewerPosterAt: 0, viewerSubtitles: '', viewerExtras: 'no', viewerQualities: '', viewerOverlay: '', viewerCtaAt: 0, viewerCtaLabel: '', viewerCtaUrl: '' };
