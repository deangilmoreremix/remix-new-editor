// The JVZoo funnel: one front end plus four upsells, each one a group of the app's side menu
// (NAV_GROUPS in lib/studioRoutes.js), so what a buyer is sold is what they see in the app.
// Price rises at every step. Prices and buy links are placeholders the owner sets (see docs/launch/jvzoo-funnel.md).

export const OFFERS = [
  {
    slug: 'create',
    step: 'Front end',
    name: 'SmartVideo Create',
    price: 47,
    menuGroups: ['Video', 'Editors'],
    buyKey: 'CREATE',
    headline: 'Make a video about any business in minutes. No AI needed.',
    sub: 'Paste a business website, pull in their logo, colors and photos, drop them into a template with lower thirds and captions, and export. It all runs in your browser.',
    free: 'The editor, templates, lower thirds, captions and recorder run in your browser and spend no AI credits.',
    bullets: [
      'Paste a business URL and get their brand: logo, colors, fonts and photos (free Find My Brand scan)',
      'Timeline Editor with keyframes, effects, color correction and transitions',
      'Hundreds of ready templates: title cards, infographics, quote cards, social shorts',
      'Lower thirds and overlays you can restyle in a click',
      'Caption Studio with 32 caption looks, transcribed in your browser',
      'Screen and webcam Recorder with chapters and end cards',
      'Optional AI video, cinema and animation tools when you want them (bring your own key)',
    ],
    tools: ['Video', 'Cinema', 'Templates', 'Cinema Templates', 'Storyboard', 'Animate', 'Effects', 'AI VFX', 'Video Tools', 'Timeline', 'Workbench'],
    next: 'image',
  },
  {
    slug: 'image',
    step: 'Upgrade 1',
    name: 'SmartVideo Image Studio',
    price: 67,
    menuGroups: ['Image'],
    buyKey: 'IMAGE',
    headline: 'Give every business video its own on-brand images.',
    sub: 'Product shots, brand graphics, edits and upscales that match the business you are making the video for.',
    free: 'Image tools run on your own AI key, so you control the spend.',
    bullets: [
      'Image generation across top models',
      'Edit studio for backgrounds, objects and touch-ups',
      'Upscale to print and 4K quality',
      'Product Shot studio for store-ready photos from one picture',
      'Brand studio that reads a website and builds a Brand DNA for every image',
    ],
    tools: ['Image', 'Edit', 'Upscale', 'Product Shot', 'Brand'],
    next: 'audio-avatars',
  },
  {
    slug: 'audio-avatars',
    step: 'Upgrade 2',
    name: 'SmartVideo Audio & Avatars',
    price: 97,
    menuGroups: ['Audio & Avatars'],
    buyKey: 'AUDIO',
    headline: 'Let the video talk to them by name.',
    sub: 'Voiceovers, music, avatars and lip sync, so each video can greet the prospect and speak for the business.',
    free: 'Runs on your own AI key. Skip it and use your own voice with the free recorder.',
    bullets: [
      'Voiceovers and music from a prompt',
      'Lip Sync that matches a voice to any face or avatar',
      'Avatars and consistent Characters for repeat videos',
      'AI Influencer and Zack D studios for presenter-style content',
      'Pairs with Video Outreach for a spoken greeting per prospect',
    ],
    tools: ['Audio', 'Lip Sync', 'Avatar', 'Character', 'AI Influencer', 'Zack D'],
    next: 'agents',
  },
  {
    slug: 'agents',
    step: 'Upgrade 3',
    name: 'SmartVideo AI Agents',
    price: 147,
    menuGroups: ['AI Agents'],
    buyKey: 'AGENTS',
    headline: 'Describe the video. An agent plans and builds it.',
    sub: 'Hand an agent a business website and a goal and it plans the scenes, then builds the film.',
    free: 'Runs on your own AI key.',
    bullets: [
      'Animation Agent: prompt to animated explainer',
      'Motion Director: plans a film from a prompt and the business website',
      'Director: script to scenes to finished film',
      'Edit any scene afterward in the Timeline Editor from Create',
    ],
    tools: ['Animation Agent', 'Motion Director', 'Director'],
    next: 'marketing',
  },
  {
    slug: 'marketing',
    step: 'Premium',
    name: 'SmartVideo Marketing & Outreach',
    price: 297,
    menuGroups: ['Marketing & Outreach'],
    buyKey: 'MARKETING',
    flagship: true,
    headline: 'Find the business. Make the video about them. Get the reply.',
    sub: 'Find local businesses, scrape each one’s brand and photos, record once, and send every prospect a video with their name and their own website in it.',
    free: 'The whole finding, scraping, recording, lower-third and tracking chain needs no AI spend. AI voice greetings are optional.',
    bullets: [
      'Lead Finder searches any niche and city, with a pipeline to track each prospect',
      'Brand Kit deep scan: fonts, colors, tone, offers, testimonials and photos from the business site',
      'Video Outreach: record once, personalize with {{firstname}} and {{company}} and each prospect’s website as the background',
      'Branded video landing page and booking button for every prospect',
      'See who played, who watched 75 percent and who clicked, then follow up',
      'Website builder for the prospect’s new site',
      'SmartWarmupAI cold-email workspace for sequences, inbox and warmup (early access: see the note below)',
    ],
    note: 'Sending is by your own email tool today: Video Outreach gives you links, a mail-merge CSV and thumbnails. SmartWarmupAI is in early access and opens fully when its sending backend goes live.',
    tools: ['Personalizer', 'Video Outreach', 'SmartWarmupAI', 'Website'],
    next: null,
  },
];

export const BUNDLE = {
  slug: 'bundle',
  name: 'SmartVideo Complete Bundle',
  price: 497,
  buyKey: 'BUNDLE',
  headline: 'Everything, from your first video to your first client.',
  sub: 'All five products, plus Smart Video Studio and the Academy, for less than buying each one.',
  includes: ['create', 'image', 'audio-avatars', 'agents', 'marketing'],
  bonuses: ['Viral and SmartVidDownloader utilities', 'Smart Video Studio', 'Academy: 15 tracks and 66 lessons'],
};

export const getOffer = (slug) => OFFERS.find((o) => o.slug === slug) || null;

export const offerTotal = () => OFFERS.reduce((sum, o) => sum + o.price, 0);

export const ALL_OFFER_SLUGS = [...OFFERS.map((o) => o.slug), BUNDLE.slug];
