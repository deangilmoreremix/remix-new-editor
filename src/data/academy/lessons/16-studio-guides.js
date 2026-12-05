// Typed lesson data for the Studio Guides track (track 16): short lessons on the features of the app itself,
// each with screen recordings of the real thing. Ids, order, titles, summaries, times and related ids mirror the
// entries in src/data/academy/catalog.js so AcademyPage can match the rich view. The videos are listed in
// src/data/featureVideos.json (shared with the landing section and the studio guides).

const VIDEO_ASSET_IDS = [
  'studio-guides::retarget-journey',
  'studio-guides::before-editor-scenes',
  'studio-guides::before-library-retarget',
  'studio-guides::before-video-page',
  'studio-guides::retarget-full',
  'studio-guides::retarget-attach',
  'studio-guides::retarget-alert-level',
  'studio-guides::retarget-viewer',
  'studio-guides::retarget-stats',
  'studio-guides::retarget-alert-audience',
];

export const LESSONS_16 = [
  {
    id: 'studio-guides::01-video-analytics-and-retarget',
    slug: 'studio-guides::01-video-analytics-and-retarget',
    order: 1,
    title: 'Video Analytics & Retarget: See Who Watched and What to Follow Up On',
    summary: 'Publish a video, map its sections to interests, and let real viewing tell you what to make next.',
    time: '~30 minutes',
    prerequisites: ['Assembling a Short Film'],
    problem:
      'You publish a video, send the link and wait. You do not know whether anyone watched, how far they got or which part they cared about, so the follow-up is a guess. Plain view counts do not help much either: ten plays could be ten people who stopped after five seconds.',
    concept: [
      'Publishing gives the video a public link that records plays, watch time, completion and clicks. Anyone can watch without an account.',
      'Viewers are anonymous sessions. No IP addresses are stored, and a browser that sends Do Not Track or Global Privacy Control is not recorded.',
      'Mapping sections to interests (product, service, offer, topic, pricing or cta) gives each part of the video a meaning.',
      'A section watched almost to its end scores 20 by default. Rewatching, returning, clicking and asking about pricing add to the score.',
      'When a session reaches your High-interest threshold (60 by default) you get an alert. The Audience tab groups sessions into segments.',
      'Retarget turns what was watched into Recommended follow-ups, with the evidence beside each one. Nothing is sent to anyone automatically.',
    ],
    doIt: [
      'Before you start: get a video to publish. In Timeline Editor press New Project, add a video in the Edit tab, drag it onto the video track and press B (Blade) to cut it into at least two scenes. Or press Retarget on a finished video in your Library or a studio and type its sections by time. Or upload a video to a Video Page and press Turn on Retarget.',
      'Open Timeline Editor, go to Published & analytics, press Add a video from elsewhere, add a title, a file or link and its sections, then press Publish with Retarget.',
      'Open the video, go to the Retarget tab, choose a type and name for each section and press Save mapping. Map the price section as pricing.',
      'Open Notifications, set the High-interest threshold and press Save preferences.',
      'Share the link, and watch it yourself in a private window to see the What this page records note.',
      'Read Analytics, Retarget, Notifications and Audience once the first viewers have been through.',
    ],
    launchIt: [
      'Share the link with the people you want to reach, then check Analytics after the first few viewers before changing the mapping.',
      'Read the Observed line on a recommendation before you act on it, and press Create follow-up only when you want to make that video.',
      'Individual viewing sessions are kept for 90 days, so note the numbers you need to keep.',
    ],
    exercises: [
      'Easy: Publish a short video with three sections and map each one to an interest type.',
      'Medium: Set the High-interest threshold to a number you choose, watch your own link to the end, and explain why an alert did or did not appear.',
      'Hard: After several viewers, write a one-paragraph brief for the follow-up video, quoting the Observed line you based it on.',
    ],
    relatedTemplateIds: [],
    relatedAssetIds: VIDEO_ASSET_IDS,
  },
];
