import { STUDIO_APPS_DATA } from './academy/studioRefs.generated.js';

const PRODUCT_SHOT = { app_id: 'product-shot-studio', app_name: 'Product Shot Studio', pageId: 'commercial' };
const PHOTO_STUDIO = { app_id: 'photo-studio', app_name: 'Photo Studio', pageId: 'photo-studio' };
const LEAD_FINDER = { app_id: 'lead-finder', app_name: 'Lead Finder', pageId: 'leadfinder' };
const FIND_MY_BRAND = { app_id: 'find-my-brand', app_name: 'Find My Brand', pageId: 'find-my-brand' };
const PERSONALIZER = { app_id: 'personalizer', app_name: 'Personalizer', pageId: 'personalizer' };
const CHANGE_DRESS = { app_id: 'edit-change-dress', app_name: 'Edit Studio (Change Dress)', pageId: 'edit', params: { tool: 'change-dress' } };

const APPS_DATA = {
  // Tracks 17-23: one entry per studio lesson, opens the real studio (generated).
  ...STUDIO_APPS_DATA,
  '01-ai-video-ads-ugc': {
    'how-ugc-works': { status: 'existing', repo_link: 'https://github.com/Anil-matcha/awesome-generative-ai-apps/tree/main/video_generation/Open-AI-UGC' },
    'character-consistency': { status: 'needed', repo_link: null },
    'building-an-ad-batch': { status: 'needed', repo_link: null },
    'case-study-teardown': { status: 'needed', repo_link: null },
  },
  '02-ai-filmmaking': {
    '02-ai-filmmaking::01-screenplay-and-story': { status: 'needed', repo_link: null },
    '02-ai-filmmaking::02-storyboarding-and-shots': { status: 'needed', repo_link: null },
    '02-ai-filmmaking::03-camera-movement': { status: 'needed', repo_link: null },
    '02-ai-filmmaking::04-assembling-short-film': { status: 'existing', repo_link: 'https://github.com/Anil-matcha/awesome-generative-ai-apps/tree/main/video_generation/Open-AI-Micro-Drama-Generator' },
    '02-ai-filmmaking::05-selling-short-films': { status: 'needed', repo_link: null },
  },
  '03-faceless-ai-channels': {
    '03-faceless-ai-channels::01-niche-and-script': { status: 'needed', repo_link: null },
    '03-faceless-ai-channels::02-narration-and-pacing': { status: 'existing', repo_link: 'https://github.com/Anil-matcha/awesome-generative-ai-apps/tree/main/video_generation/AI-Youtube-Shorts-Generator' },
    '03-faceless-ai-channels::03-rpm-and-earnings': { status: 'needed', repo_link: null },
    '03-faceless-ai-channels::04-scaling-channels': { status: 'existing', repo_link: 'https://github.com/Anil-matcha/awesome-generative-ai-apps/tree/main/video_generation/ai-clipping-generator' },
    '03-faceless-ai-channels::05-monetization-ladder': { status: 'needed', repo_link: null },
  },
  '04-ai-content-factories': {
    '04-ai-content-factories::01-production-pipeline': { status: 'existing', repo_link: 'https://github.com/Anil-matcha/awesome-generative-ai-apps/tree/main/video_generation/AI-Youtube-Shorts-Generator' },
    '04-ai-content-factories::02-tiktok-reels-factory': { status: 'needed', repo_link: null },
    '04-ai-content-factories::03-youtube-shorts-factory': { status: 'existing', repo_link: 'https://github.com/Anil-matcha/awesome-generative-ai-apps/tree/main/video_generation/AI-Youtube-Shorts-Generator' },
    '04-ai-content-factories::04-thumbnail-design': { status: 'needed', repo_link: null },
    '04-ai-content-factories::05-batching-and-scheduling': { status: 'existing', repo_link: 'https://github.com/Anil-matcha/awesome-generative-ai-apps/tree/main/video_generation/ai-clipping-generator' },
    '04-ai-content-factories::06-selling-content-services': { status: 'needed', repo_link: null },
  },
  '05-ai-avatars-and-influencers': {
    '05-ai-avatars-and-influencers::01-consistent-character': { status: 'existing', repo_link: 'https://github.com/Anil-matcha/awesome-generative-ai-apps/tree/main/portrait_avatar/ai-character-studio' },
    '05-ai-avatars-and-influencers::02-character-content-pipeline': { status: 'needed', repo_link: null },
    '05-ai-avatars-and-influencers::03-voice-cloning-dialogue': { status: 'needed', repo_link: null },
    '05-ai-avatars-and-influencers::04-monetization-tiers': { status: 'needed', repo_link: null },
    '05-ai-avatars-and-influencers::05-agency-economics': { status: 'needed', repo_link: null },
  },
  '06-ai-audio-and-music': {
    '06-ai-audio-and-music::01-voice-cloning-tts': { status: 'needed', repo_link: null },
    '06-ai-audio-and-music::02-dubbing-translation': { status: 'needed', repo_link: null },
    '06-ai-audio-and-music::03-podcast-production': { status: 'needed', repo_link: null },
    '06-ai-audio-and-music::04-music-sfx-generation': { status: 'needed', repo_link: null },
    '06-ai-audio-and-music::05-singing-vocal-synthesis': { status: 'needed', repo_link: null },
  },
  // Tracks 07-08 open a real studio from the lesson. `pageId` is a router page id and
  // `params` become the URL query (Edit Studio reads ?tool=<slug>). Do not point these at
  // the 'studios/*' stub pages: they are "coming soon" placeholders with no router entry.
  '07-ai-product-photography': {
    track_id: '07-ai-product-photography',
    track_name: 'AI Product Photography & E-commerce',
    app_mapping: {
      '07-ai-product-photography::01-product-photography': PRODUCT_SHOT,
      '07-ai-product-photography::02-conversion-case-studies': PRODUCT_SHOT,
      '07-ai-product-photography::03-productized-service': PRODUCT_SHOT,
      '07-ai-product-photography::04-batch-workflows': PHOTO_STUDIO,
    },
  },
  '08-ai-fashion-and-virtual-tryon': {
    track_id: '08-ai-fashion-and-virtual-tryon',
    track_name: 'AI Fashion & Virtual Try-On',
    app_mapping: {
      '08-ai-fashion-and-virtual-tryon::01-garment-tryon': CHANGE_DRESS,
      '08-ai-fashion-and-virtual-tryon::02-studio-lookbooks': CHANGE_DRESS,
      '08-ai-fashion-and-virtual-tryon::03-sizing-layout-consistency': CHANGE_DRESS,
      '08-ai-fashion-and-virtual-tryon::04-conversion-cases': CHANGE_DRESS,
    },
  },
  // Studio Tours (hand-written track, src/data/academy/studioTours.js): each lesson opens the studio it explains.
  '16-studio-tours': {
    track_id: '16-studio-tours',
    track_name: 'Personalization Studios',
    app_mapping: {
      '16-studio-tours::01-find-your-business': LEAD_FINDER,
      '16-studio-tours::02-review-what-was-found': FIND_MY_BRAND,
      '16-studio-tours::03-choose-a-video-and-personalize': PERSONALIZER,
      '16-studio-tours::04-preview-edit-and-format': PERSONALIZER,
      '16-studio-tours::05-approve-and-render': PERSONALIZER,
    },
  },
};

export function getAppsForTrack(trackSlug) {
  return APPS_DATA[trackSlug] || null;
}

export function getAppForLesson(trackSlug, lessonId) {
  const apps = APPS_DATA[trackSlug];
  if (!apps) return null;

  // Old format (tracks 01-06): lessonId is a direct key
  if (apps[lessonId]) {
    return { format: 'repo', ...apps[lessonId] };
  }

  // New format (tracks 07-08): lessonId is in app_mapping
  if (apps.app_mapping && apps.app_mapping[lessonId]) {
    const mapping = apps.app_mapping[lessonId];
    return { format: 'studio', ...mapping };
  }

  return null;
}

export function getTrackAppName(trackSlug) {
  const apps = APPS_DATA[trackSlug];
  if (!apps) return null;
  if (apps.track_name) return apps.track_name;
  // For old format, derive from lessons
  const existing = Object.entries(apps).find(([_, info]) => info.status === 'existing' && info.repo_link);
  if (existing) return 'Generated App';
  return null;
}
