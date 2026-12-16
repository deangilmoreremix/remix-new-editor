// src/data/personalizationTour.js
//
// The personalization walkthrough videos: one 4:30 tour of the whole Personalization modal, from a real business
// website to a finished personalized video, and 13 short clips that each cover one part of it.
//
// Hand-written (the files are made by scripts/personalization-tour/build-web-assets.mjs from the tour recording in
// tests/e2e/personalization-tour/). Every page that shows these videos imports this one file: the landing page
// section, the /studios/<slug> guide pages and the Academy "Studio Tours" track. The chapter text is written from
// the feature pages (askKb: personalizer, leadfinder, find-my-brand, outreach).
//
// The full tour is narrated (ElevenLabs voiceover, voice Hani Pro (eleven_v4), one line per chapter plus a closing line for the
// render: scripts/personalization-tour/narration.json). Its captions (tour.vtt) are the spoken text. The 13 clips are
// silent with no captions of their own, so each chapter's `summary` is the explanation shown beside it.

export const PERSONALIZATION_TOUR_BASE = '/personalization-tour';

/** Seconds per file, as measured by the build script (it prints them). A test keeps this in step with the files. */
const SECONDS = {
  full: 356,
  'entry': 7,
  'find-by-location': 15,
  'scrape-website': 11,
  'review-assets': 36,
  'advanced': 27,
  'choose-video': 22,
  'personalize': 38,
  'preview-edit': 36,
  'editor': 41,
  'format': 9,
  'approve-render': 85,
  'paid-options': 9,
  'result': 25,
};

const CHAPTERS = [
  {
    key: 'entry',
    title: 'Open the personalization modal',
    summary: "Start from Lead Finder's Find businesses button, or from the Personalize button in any studio. The same modal opens everywhere, so what you learn here works across the app.",
    guideSlugs: ['lead-finder', 'personalizer'],
  },
  {
    key: 'find-by-location',
    title: 'Search by name and location',
    summary: 'Pick a business type and a location, choose how far to look, and search. Results come back with each business, and one click on Use this business sets who the video is for.',
    guideSlugs: ['lead-finder'],
  },
  {
    key: 'scrape-website',
    title: 'Find assets from a real website',
    summary: 'Paste a business website and click Find business assets. SmartVideo reads the public page for its logo, photos and contact details. It is free, and nothing is generated or charged.',
    guideSlugs: ['find-my-brand'],
  },
  {
    key: 'review-assets',
    title: 'Review what was found',
    summary: 'See the business name, phone and logo, then choose which images to bring in. You can also turn on automatic background removal and save the business to come back to it.',
    guideSlugs: ['find-my-brand', 'lead-finder'],
  },
  {
    key: 'advanced',
    title: 'Advanced Editing',
    summary: 'Switch to Advanced Editing for full control. It has four parts: Client, Assets, Full Body Recast and Overlays & Create. Saved clients, the six asset slots and the engine options all live here. Simple Mode is one click away.',
    guideSlugs: ['personalizer', 'brand-dna-editor'],
  },
  {
    key: 'choose-video',
    title: 'Choose a video',
    summary: 'Pick the video to personalize from your own, hundreds of AI demos, Motion Studio templates, or an upload. The clip you choose carries through the rest of the steps.',
    guideSlugs: ['personalizer', 'photo-studio'],
  },
  {
    key: 'personalize',
    title: 'Personalize the details',
    summary: 'Your real logo and photos are placed for you. Edit the headline, tagline, offer, call to action and phone, tap a suggested call to action, and shade the video behind your text.',
    guideSlugs: ['personalizer', 'video-outreach'],
  },
  {
    key: 'preview-edit',
    title: 'Preview and refine',
    summary: 'Compare before and after, try other layouts, and add animated designs or an opening and closing scene. Previews are free, so you can try as many looks as you like.',
    guideSlugs: ['personalizer'],
  },
  {
    key: 'editor',
    title: 'The layer editor',
    summary: 'Select a layer and drag it to reorder, with undo, redo and snapping, and preview at any speed. The editor also has your brand kit, saved looks, color, audio and Caption Studio.',
    guideSlugs: ['personalizer', 'brand-dna-editor'],
  },
  {
    key: 'format',
    title: 'Video format',
    summary: 'Choose the shape (vertical, square or wide), the frame rate and the length before you render.',
    guideSlugs: ['personalizer', 'smart-video-viral'],
  },
  {
    key: 'approve-render',
    title: 'Approve and render',
    summary: 'Approve the layout, confirm you have the rights to the clip, and render. The branded render runs in your browser, uses no credits, and downloads automatically when it finishes.',
    guideSlugs: ['personalizer', 'video-outreach'],
  },
  {
    key: 'paid-options',
    title: 'Optional AI upgrades',
    summary: 'Generate with AI and Remove branding with AI use credits, so they are optional and show their cost before anything runs. The branded render is free.',
    guideSlugs: ['personalizer'],
  },
  {
    key: 'result',
    title: 'The finished video',
    summary: "This is your personalized video. It shows the business's own logo, name and offer over the video you chose, and it is ready to download and share.",
    guideSlugs: ['personalizer', 'video-outreach'],
  },
];

const base = PERSONALIZATION_TOUR_BASE;

export const PERSONALIZATION_TOUR = {
  base,
  full: {
    id: 'full-tour',
    title: 'The full walkthrough',
    summary: 'This goes from a website address to a finished personalized video. Find the business, pull its real logo and photos, personalize the details, preview, approve and render. Recorded on the real app.',
    guideSlugs: ['personalizer', 'lead-finder', 'find-my-brand', 'video-outreach'],
    seconds: SECONDS.full,
    mp4: `${base}/tour.mp4`,
    poster: `${base}/tour.poster.webp`,
    captions: `${base}/tour.vtt`,
  },
  chapters: CHAPTERS.map((c, i) => {
    const file = `${String(i + 1).padStart(2, '0')}-${c.key}.mp4`;
    const stem = file.replace(/\.mp4$/, '');
    return {
      id: `tour-${c.key}`,
      key: c.key,
      order: i + 1,
      file,
      title: c.title,
      summary: c.summary,
      guideSlugs: c.guideSlugs,
      seconds: SECONDS[c.key],
      mp4: `${base}/clips/${stem}.mp4`,
      poster: `${base}/clips/${stem}.webp`,
    };
  }),
};

/** The guides that show the whole walkthrough: the features that open the Personalization modal. */
export const PERSONALIZATION_GUIDE_SLUGS = [
  'personalizer',
  'lead-finder',
  'find-my-brand',
  'video-outreach',
  'photo-studio',
  'brand-dna-editor',
  'smart-video-viral',
];

/** The full tour followed by every chapter, in the order a viewer should watch them. */
export function personalizationVideos() {
  const { full, chapters } = PERSONALIZATION_TOUR;
  return [{ ...full, order: 0, key: 'full-tour' }, ...chapters];
}

export function formatTourDuration(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
