import { getStudioLabel } from './studioRoutes.js';
// Module-level set of already-assigned thumbnail image paths.
// getTemplateThumbnailCandidates drains this across successive template renders
// so that sequential cards in a browse session don't repeat a thumbnail until
// every candidate chain (own niche → cross-niche → category → placeholder)
// has been exhausted. Call resetThumbnailAssignments() on route leave to start
// a fresh session.
let _thumbnailAssignments = new Set();

export function resetThumbnailAssignments() {
  _thumbnailAssignments = new Set();
}

// Per-template custom thumbnail overrides chosen by the user in TemplateStudio.
// Keyed by template id → image URL, persisted to localStorage so the override
// survives reloads.
const CUSTOM_THUMB_KEY = 'template-custom-thumbnails';
const _customThumbnailCache = (() => {
  try {
    const raw = localStorage.getItem(CUSTOM_THUMB_KEY);
    return raw ? new Map(Object.entries(JSON.parse(raw))) : new Map();
  } catch {
    return new Map();
  }
})();

function _persistCustomThumbnails() {
  try {
    localStorage.setItem(CUSTOM_THUMB_KEY, JSON.stringify(Object.fromEntries(_customThumbnailCache)));
  } catch { /* storage unavailable — keep in-memory only */ }
}

export function saveCustomThumbnailToCache(templateId, imageUrl) {
  if (!templateId) return;
  _customThumbnailCache.set(String(templateId), imageUrl);
  _persistCustomThumbnails();
}

export function clearCustomThumbnailCache(templateId) {
  if (!templateId) return;
  _customThumbnailCache.delete(String(templateId));
  _persistCustomThumbnails();
}

export function getCustomThumbnailFromCache(templateId) {
  if (!templateId) return null;
  return _customThumbnailCache.get(String(templateId)) || null;
}

// Every per-template thumbnail file discovered on disk for each niche, keyed
// by stable template-id equals file-name. These serve two roles:
//  1. Direct candidate for templates whose id matches (step 1 of candidate list).
//  2. Fallback/rotation pool for other templates in the same niche.
const NICHE_THUMBNAILS = {
  // Restaurant & Cafe (7 files on disk)
  'Restaurant & Cafe': '/thumbnails/templates/restaurant_cafe_cinematic.webp.png',
  'Restaurant & Cafe Alt': '/thumbnails/templates/patio_dining_showcase.webp.png',
  'Restaurant & Cafe Alt 2': '/thumbnails/templates/at_your_table_video.webp.png',
  'Restaurant & Cafe Alt 3': '/thumbnails/templates/midnight_table_film.webp.png',
  'Restaurant & Cafe Alt 4': '/thumbnails/templates/after_the_pour_documentary.webp.png',
  'Restaurant & Cafe Alt 5': '/thumbnails/templates/last_call_promo.webp.png',
  'Restaurant & Cafe Alt 6': '/thumbnails/templates/flame_and_craft_story.webp.png',
  'Restaurant & Cafe Alt 7': '/thumbnails/templates/opening_night_trailer.webp.png',
  'Restaurant & Cafe Alt 8': '/thumbnails/templates/signature_plate_showcase.webp.png',
  // Med Spa & Beauty (3 files on disk)
  'Med Spa & Beauty': '/thumbnails/templates/med_spa_explainer.webp.png',
  'Med Spa & Beauty Alt': '/thumbnails/templates/med_spa_treatment_reel.webp.png',
  'Med Spa & Beauty Alt 2': '/thumbnails/templates/becoming_radiant_story.webp.png',
  'Med Spa & Beauty Alt 3': '/thumbnails/templates/treatment_room_video.webp.png',
  'Med Spa & Beauty Alt 4': '/thumbnails/templates/velvet_glow_film.webp.png',
  'Med Spa & Beauty Alt 5': '/thumbnails/templates/botox_filler_trailer.webp.png',
  'Med Spa & Beauty Alt 6': '/thumbnails/templates/glow_explainer.webp.png',
  'Med Spa & Beauty Alt 7': '/thumbnails/templates/silk_touch_promo.webp.png',
  'Med Spa & Beauty Alt 8': '/thumbnails/templates/medspa-transformation-story.webp.png',
  // Salon & Barbershop (9 files on disk)
  'Salon & Barbershop': '/thumbnails/templates/salon_story_film.webp.png',
  'Salon & Barbershop Alt': '/thumbnails/templates/salon_transformation_story.webp.png',
  'Salon & Barbershop Alt 2': '/thumbnails/templates/final_cut_film.webp.png',
  'Salon & Barbershop Alt 3': '/thumbnails/templates/mirror_change_reveal.webp.png',
  'Salon & Barbershop Alt 4': '/thumbnails/templates/color_hair_story.webp.png',
  'Salon & Barbershop Alt 5': '/thumbnails/templates/colorist_cut_trailer.webp.png',
  'Salon & Barbershop Alt 6': '/thumbnails/templates/hair_extensions_trailer.webp.png',
  'Salon & Barbershop Alt 7': '/thumbnails/templates/street_style_story.webp.png',
  'Salon & Barbershop Alt 8': '/thumbnails/templates/blowout_bar_promo.webp.png',
  'Salon & Barbershop Alt 9': '/thumbnails/templates/stylist_portrait_reel.webp.png',
  // Gym & Fitness (3 files on disk)
  'Gym & Fitness': '/thumbnails/templates/fitness_transformation.webp.png',
  'Gym & Fitness Alt': '/thumbnails/templates/home_gym_showcase.webp.png',
  'Gym & Fitness Alt 2': '/thumbnails/templates/outdoor_bootcamp_promo.webp.png',
  'Gym & Fitness Alt 3': '/thumbnails/templates/iron_frame_film.webp.png',
  'Gym & Fitness Alt 4': '/thumbnails/templates/built_in_motion_promo.webp.png',
  'Gym & Fitness Alt 5': '/thumbnails/templates/coach_cut_portrait.webp.png',
  // Real Estate (2 files on disk)
  'Real Estate': '/thumbnails/templates/real_estate_cinematic.webp.png',
  'Real Estate Alt': '/thumbnails/templates/curb_appeal_showcase.webp.png',
  'Real Estate Alt 2': '/thumbnails/templates/open_house_trailer.webp.png',
  'Real Estate Alt 3': '/thumbnails/templates/luxury_address_showcase.webp.png',
  'Real Estate Alt 4': '/thumbnails/templates/open_door_film.webp.png',
  // Dental Office (4 files on disk)
  'Dental Office': '/thumbnails/templates/dental_chair_showcase.webp.png',
  'Dental Office Alt': '/thumbnails/templates/dental_patient_story.webp.png',
  'Dental Office Alt 2': '/thumbnails/templates/smile_frame_film.webp.png',
  'Dental Office Alt 3': '/thumbnails/templates/better_smile_story.webp.png',
  'Dental Office Alt 4': '/thumbnails/templates/white_light_promo.webp.png',
  'Dental Office Alt 5': '/thumbnails/templates/family_visit_explainer.webp.png',
  // Chiropractic & Wellness (3 files on disk)
  'Chiropractic & Wellness': '/thumbnails/templates/wellness_chiropractic_trailer.webp.png',
  'Chiropractic & Wellness Alt': '/thumbnails/templates/chiropractic_clinic_film.webp.png',
  'Chiropractic & Wellness Alt 2': '/thumbnails/templates/return_to_balance_film.webp.png',
  'Chiropractic & Wellness Alt 3': '/thumbnails/templates/alignment_explainer.webp.png',
  'Chiropractic & Wellness Alt 4': '/thumbnails/templates/relief_story_documentary.webp.png',
  'Chiropractic & Wellness Alt 5': '/thumbnails/templates/back_pain_relief_film.webp.png',
  'Chiropractic & Wellness Alt 6': '/thumbnails/templates/spine_explainer_showcase.webp.png',
  'Chiropractic & Wellness Alt 7': '/thumbnails/templates/yoga_studio_reel.webp.png',
  // Legal & Attorney (3 files on disk)
  'Luxury & Premium': '/thumbnails/templates/luxury_brand.webp.png',
  'Luxury & Premium Alt': '/thumbnails/templates/luxury_brand_style.webp.png',
  'Luxury & Premium Alt 2': '/thumbnails/templates/house_of_light_film.webp.png',
  'Luxury & Premium Alt 3': '/thumbnails/templates/product_story_showcase.webp.png',
  'Luxury & Premium Alt 4': '/thumbnails/templates/luxury_hotel_showcase.webp.png',
  'Luxury & Premium Alt 5': '/thumbnails/templates/luxury_listing_trailer.webp.png',
  'Luxury & Premium Alt 6': '/thumbnails/templates/luxury_model_trailer.webp.png',
  'Luxury & Premium Alt 7': '/thumbnails/templates/yacht_lifestyle_trailer.webp.png',
  'Luxury & Premium Alt 8': '/thumbnails/templates/luxury_watch_reel.webp.png',
  'Luxury & Premium Alt 9': '/thumbnails/templates/timeless_luxury_reel.webp.png',
  'Legal & Attorney': '/thumbnails/templates/authority_case_film.webp.png',
  'Legal & Attorney Alt': '/thumbnails/templates/corporate_event_film.webp.png',
  'Legal & Attorney Alt 2': '/thumbnails/templates/settlement_promo.webp.png',
  'Legal & Attorney Alt 3': '/thumbnails/templates/counsel_on_camera_portrait.webp.png',
  'Legal & Attorney Alt 4': '/thumbnails/templates/practice_area_explainer.webp.png',
  'Legal & Attorney Alt 5': '/thumbnails/templates/settlement_story.webp.png',
  // Automotive & Car
  'Automotive & Car': '/thumbnails/templates/automotive_cinematic.webp.png',
  'Automotive & Car Alt': '/thumbnails/templates/new_car_reveal_trailer.webp.png',
  'Automotive & Car Alt 2': '/thumbnails/templates/dealership_showcase_film.webp.png',
  'Automotive & Car Alt 3': '/thumbnails/templates/car_interior_showcase.webp.png',
  'Automotive & Car Alt 4': '/thumbnails/templates/drive_sequence_showcase.webp.png',
  'Automotive & Car Alt 5': '/thumbnails/templates/sunset_drive_trailer.webp.png',
  // Fashion & Style
  'Fashion & Style': '/thumbnails/templates/fashion_lifestyle.webp.png',
  'Fashion & Style Alt': '/thumbnails/templates/editorial_fashion_film.webp.png',
  'Fashion & Style Alt 2': '/thumbnails/templates/fashion_brand_commercial.webp.png',
  'Fashion & Style Alt 3': '/thumbnails/templates/fashion_jewelry_trailer.webp.png',
  'Fashion & Style Alt 4': '/thumbnails/templates/street_style_story.webp.png',
  'Fashion & Style Alt 5': '/thumbnails/templates/fashion-stride.webp',
  // Events & Celebrations
  'Events & Celebrations': '/thumbnails/templates/event_recap_film.webp.png',
  'Events & Celebrations Alt': '/thumbnails/templates/wedding_celebration_reel.webp.png',
  'Events & Celebrations Alt 2': '/thumbnails/templates/gala_night_trailer.webp.png',
  'Events & Celebrations Alt 3': '/thumbnails/templates/vip_event_trailer.webp.png',
  'Events & Celebrations Alt 4': '/thumbnails/templates/music_festival_story.webp.png',
  'Events & Celebrations Alt 5': '/thumbnails/templates/live_concert_trailer.webp.png',
  'Events & Celebrations Alt 6': '/thumbnails/templates/charity_gala_trailer.webp.png',
  'Events & Celebrations Alt 7': '/thumbnails/templates/corporate_event_film.webp.png',
};

// Some template sources use lowercase/hyphenated niche keys (e.g. templateMatrix.js).
// Normalize them to the display names above so fallback lookups work.
const NICHE_ALIASES = {
  restaurant: 'Restaurant & Cafe',
  'med-spa': 'Med Spa & Beauty',
  salon: 'Salon & Barbershop',
  fitness: 'Gym & Fitness',
  'real-estate': 'Real Estate',
  dental: 'Dental Office',
  chiropractic: 'Chiropractic & Wellness',
  legal: 'Legal & Attorney',
  automotive: 'Automotive & Car',
  fashion: 'Fashion & Style',
  events: 'Events & Celebrations',
  luxury: 'Luxury & Premium',
  'general-business': null,
};

function normalizeNiche(niche) {
  if (!niche) return null;
  if (NICHE_THUMBNAILS[niche]) return niche;
  if (NICHE_ALIASES[niche] !== undefined) return NICHE_ALIASES[niche];
  return null;
}

// Cycle through these for each template so cards in the same niche look visually distinct.
// The cross-session dedup in getTemplateThumbnailCandidates ensures successive
// templates don't repeat a thumbnail until this full list is exhausted for the
// niche; only then does the resolver fall back to a cross-niche pool.
const NICHE_ROTATION = {
  'Restaurant & Cafe': [
    'Restaurant & Cafe',
    'Restaurant & Cafe Alt',
    'Restaurant & Cafe Alt 2',
    'Restaurant & Cafe Alt 3',
    'Restaurant & Cafe Alt 4',
    'Restaurant & Cafe Alt 5',
    'Restaurant & Cafe Alt 6',
    'Restaurant & Cafe Alt 7',
    'Restaurant & Cafe Alt 8',
  ],
  'Med Spa & Beauty': [
    'Med Spa & Beauty',
    'Med Spa & Beauty Alt',
    'Med Spa & Beauty Alt 2',
    'Med Spa & Beauty Alt 3',
    'Med Spa & Beauty Alt 4',
    'Med Spa & Beauty Alt 5',
    'Med Spa & Beauty Alt 6',
    'Med Spa & Beauty Alt 7',
    'Med Spa & Beauty Alt 8',
  ],
  'Salon & Barbershop': [
    'Salon & Barbershop',
    'Salon & Barbershop Alt',
    'Salon & Barbershop Alt 2',
    'Salon & Barbershop Alt 3',
    'Salon & Barbershop Alt 4',
    'Salon & Barbershop Alt 5',
    'Salon & Barbershop Alt 6',
    'Salon & Barbershop Alt 7',
    'Salon & Barbershop Alt 8',
    'Salon & Barbershop Alt 9',
  ],
  'Gym & Fitness': [
    'Gym & Fitness',
    'Gym & Fitness Alt',
    'Gym & Fitness Alt 2',
    'Gym & Fitness Alt 3',
    'Gym & Fitness Alt 4',
    'Gym & Fitness Alt 5',
  ],
  'Real Estate': [
    'Real Estate',
    'Real Estate Alt',
    'Real Estate Alt 2',
    'Real Estate Alt 3',
    'Real Estate Alt 4',
  ],
  'Dental Office': [
    'Dental Office',
    'Dental Office Alt',
    'Dental Office Alt 2',
    'Dental Office Alt 3',
    'Dental Office Alt 4',
    'Dental Office Alt 5',
  ],
  'Chiropractic & Wellness': [
    'Chiropractic & Wellness',
    'Chiropractic & Wellness Alt',
    'Chiropractic & Wellness Alt 2',
    'Chiropractic & Wellness Alt 3',
    'Chiropractic & Wellness Alt 4',
    'Chiropractic & Wellness Alt 5',
    'Chiropractic & Wellness Alt 6',
    'Chiropractic & Wellness Alt 7',
  ],
  'Legal & Attorney': [
    'Legal & Attorney',
    'Legal & Attorney Alt',
    'Legal & Attorney Alt 2',
    'Legal & Attorney Alt 3',
    'Legal & Attorney Alt 4',
    'Legal & Attorney Alt 5',
  ],
  'Automotive & Car': [
    'Automotive & Car',
    'Automotive & Car Alt',
    'Automotive & Car Alt 2',
    'Automotive & Car Alt 3',
    'Automotive & Car Alt 4',
    'Automotive & Car Alt 5',
  ],
  'Fashion & Style': [
    'Fashion & Style',
    'Fashion & Style Alt',
    'Fashion & Style Alt 2',
    'Fashion & Style Alt 3',
    'Fashion & Style Alt 4',
    'Fashion & Style Alt 5',
  ],
  'Events & Celebrations': [
    'Events & Celebrations',
    'Events & Celebrations Alt',
    'Events & Celebrations Alt 2',
    'Events & Celebrations Alt 3',
    'Events & Celebrations Alt 4',
    'Events & Celebrations Alt 5',
    'Events & Celebrations Alt 6',
    'Events & Celebrations Alt 7',
    'Events & Celebrations Alt 8',
    'Events & Celebrations Alt 9',
    'Events & Celebrations Alt 10',
    'Events & Celebrations Alt 11',
    'Events & Celebrations Alt 12',
    'Events & Celebrations Alt 13',
  ],
  'Luxury & Premium': [
    'Luxury & Premium',
    'Luxury & Premium Alt',
    'Luxury & Premium Alt 2',
    'Luxury & Premium Alt 3',
    'Luxury & Premium Alt 4',
    'Luxury & Premium Alt 5',
    'Luxury & Premium Alt 6',
    'Luxury & Premium Alt 7',
    'Luxury & Premium Alt 8',
    'Luxury & Premium Alt 9',
  ],
};

const STUDIO_THUMBNAILS = {
  image: '/thumbnails/studios/image.webp',
  video: '/thumbnails/studios/video.webp',
  cinema: '/thumbnails/studios/cinema.webp',
  storyboard: '/thumbnails/studios/storyboard.webp',
  effects: '/thumbnails/studios/effects.webp',
  edit: '/thumbnails/studios/edit.webp',
  'muapi-studio': '/thumbnails/studios/smartvid-studio.webp',
  'smart-video-studio': '/thumbnails/studios/smart-video-studio.webp',
  upscale:'/thumbnails/studios/upscale.webp',
  character: '/thumbnails/studios/character.webp',
  audio: '/thumbnails/studios/audio.webp',
  avatar: '/thumbnails/studios/avatar.webp',
  training: '/thumbnails/studios/training.webp',
  videotools: '/thumbnails/studios/videotools.webp',
  lipsync: '/thumbnails/studios/lipsync.webp',
  render: '/thumbnails/studios/render.webp',
  chat: '/thumbnails/studios/chat.webp',
  // AI-generated (muapi flux-schnell) via scripts/generate-missing-studio-thumbnails.mjs
  commercial: '/thumbnails/studios/commercial.webp',
  'ai-vfx': '/thumbnails/studios/ai-vfx.webp',
  animate: '/thumbnails/studios/animate.webp',
  brand: '/thumbnails/studios/brand.webp',
  viral: '/thumbnails/studios/viral.webp',
  influencer: '/thumbnails/studios/influencer.webp',
  personalizer: '/thumbnails/studios/personalizer.webp',
  'video-agent': '/thumbnails/studios/video-agent.webp',
  library: '/thumbnails/studios/library.webp',
  'content-library': '/thumbnails/studios/content-library.webp',
  templates: '/thumbnails/studios/templates.webp',
  academy: '/thumbnails/studios/academy.webp',
  'cinema-template': '/thumbnails/studios/cinema-template.webp',
  zackd: '/thumbnails/studios/zackd.webp',
  microdrama: '/thumbnails/studios/storyboard.webp',
  'media-hub': '/thumbnails/studios/smartviddownloader.webp',
  smartwarmupai: '/thumbnails/studios/smartwarmupai.webp',
  agentsdr: '/thumbnails/studios/agentsdr.webp',
  smartsales: '/thumbnails/studios/smartsales.webp',
  smartreports: '/thumbnails/studios/smartreports.svg',
  social: '/thumbnails/studios/social.webp',
  director: '/thumbnails/studios/director.webp',
  timeline: '/thumbnails/studios/timeline.webp',
  smartchat: '/thumbnails/studios/smartchat.webp',
  workbench: '/thumbnails/studios/workbench.webp',
  'website-builder': '/thumbnails/studios/website-builder.webp',
  'video-pages': '/thumbnails/studios/video-pages.webp',
  'motion-director': '/thumbnails/studios/motion-director.webp',
  leadfinder: '/thumbnails/studios/leadfinder.webp',
  outreach: '/thumbnails/studios/outreach.webp',
  recorder: '/thumbnails/studios/recorder.webp',
  'find-my-brand': '/thumbnails/studios/find-my-brand.webp',
};

const HERO_THUMBNAILS = {
  zackd: '/thumbnails/heroes/zackd.webp',
  smartsales: '/thumbnails/heroes/smartsales.webp',
  image: '/thumbnails/heroes/image.webp',
  video: '/thumbnails/heroes/video.webp',
  videoagent: '/thumbnails/heroes/videoagent.webp.png',
  cinema: '/thumbnails/heroes/cinema.webp',
  storyboard: '/thumbnails/heroes/storyboard.webp',
  effects: '/thumbnails/heroes/effects.webp',
  edit: '/thumbnails/heroes/edit.webp',
  upscale: '/thumbnails/heroes/upscale.webp',
  character: '/thumbnails/heroes/character.webp',
  commercial: '/thumbnails/templates/product-hero.webp',
  influencer: '/thumbnails/heroes/influencer.webp',
  audio: '/thumbnails/heroes/audio.webp.png',
  avatar: '/thumbnails/heroes/avatar.webp.png',
  training: '/thumbnails/heroes/training.webp.png',
  videotools: '/thumbnails/heroes/videotools.webp.png',
  lipsync: '/thumbnails/heroes/lipsync.webp.png',
  render: '/thumbnails/heroes/render.webp.png',
  chat: '/thumbnails/heroes/chat.webp.png',
  templates: '/thumbnails/pages/templates.webp.png',
  viral: '/thumbnails/heroes/viral.webp',
  'cinema-template': '/thumbnails/heroes/cinema.webp',
  'ai-vfx': '/thumbnails/categories/vfx.webp',
  animate: '/thumbnails/pages/assist.webp',
  brand: '/thumbnails/templates/luxury_brand.webp.png',
  library: '/thumbnails/pages/library.webp',
  'content-library': '/thumbnails/categories/entertainment.webp',
  explore: '/thumbnails/pages/explore.webp.png',
  personalizer: '/thumbnails/heroes/personalizer.webp',
  'video-agent': '/thumbnails/heroes/videoagent.webp.png',
  director: '/thumbnails/heroes/director.webp',
  timeline: '/thumbnails/heroes/timeline.webp.png',
  workbench: '/thumbnails/heroes/workbench.webp',
  'website-builder': '/thumbnails/heroes/website-builder.webp',
};

// Where to aim the banner crop (CSS object-position) per page. The default is the
// centre; pages whose picture has its subject elsewhere are listed here.
export const STUDIO_BANNER_HEIGHT = 'h-32 md:h-[clamp(176px,14vw,264px)]';

// Studios whose banner picture is a finished composition: skip the left-edge fade in createStudioHeader.
const NO_EDGE_FADE = new Set(['zackd']);

const BANNER_FOCUS = {
  zackd: '50% 19%', // portrait 9:16 keyframe in a wide banner: frame the head and the title card, not the torso
  // Apps-page (studios/) pictures are ~1.8:1 and the banner box ~2.4:1, so only a
  // little is cropped; aim at the subject.
  character: '50% 25%', // faces are in the upper half
  audio: '50% 40%',
  avatar: '50% 40%',
  edit: '50% 40%',
  lipsync: '50% 40%',
  smartchat: '50% 35%', // the artwork fills the picture top to bottom: keep the 9:16 preview frame and the timeline both in view
};

const TOOL_THUMBNAILS = {
  'ai-object-eraser': '/thumbnails/tools/remove-object.webp',
  'ai-background-remover': '/thumbnails/tools/remove-bg.webp',
  'ai-image-extension': '/thumbnails/tools/extend.webp',
  'seedream-5.0-edit': '/thumbnails/tools/ai-edit.webp',
  'ideogram-v3-reframe': '/thumbnails/tools/reframe.webp',
  'ai-dress-change': '/thumbnails/tools/dress-change.webp',
  'ai-skin-enhancer': '/thumbnails/tools/skin-enhance.webp',
  'ai-color-photo': '/thumbnails/tools/colorize.webp',
  'add-image-watermark': '/thumbnails/tools/watermark.webp',
  'ai-image-upscaler': '/thumbnails/tools/upscale.webp',
  'ai-image-face-swap': '/thumbnails/tools/face-swap.webp',
  'ai-product-shot': '/thumbnails/tools/product-shot.webp',
  'ai-ghibli-style': '/thumbnails/tools/ghibli-style.webp',
  // New Edit Studio cards. Reuse existing artwork until dedicated images exist.
  'image-effects': '/thumbnails/tools/ghibli-style.webp',
  'qwen-image-edit-plus-lora': '/thumbnails/tools/reframe.webp',
  'ideogram-character': '/thumbnails/tools/face-swap.webp',
};

const CATEGORY_THUMBNAILS = {
  'Social Media': '/thumbnails/categories/social.webp',
  'Style Transfer': '/thumbnails/categories/style.webp',
  'Entertainment': '/thumbnails/categories/entertainment.webp',
  'Commercial': '/thumbnails/categories/commercial.webp',
  'VFX & Action': '/thumbnails/categories/vfx.webp',
  'Portrait & Creator': '/thumbnails/categories/portrait.webp',
  'Decade & Era': '/thumbnails/categories/decade.webp',
  'Camera & Cinematic': '/thumbnails/categories/camera.webp',
};

const PAGE_THUMBNAILS = {
  community: '/thumbnails/pages/community.webp',
  library: '/thumbnails/pages/library.webp',
  assist: '/thumbnails/pages/assist.webp',
  placeholder: '/thumbnails/pages/placeholder.webp',
};

// Every studio banner shows the same picture as its Apps-page card (studios/*): clean
// photo-style art with no baked-in captions. Hero pictures (heroes/*) are only a fallback
// for pages that have no studio art.
export function getBannerThumbnail(studioId) {
  // Zack D keeps its own landscape banner picture (the studio card art is a portrait keyframe).
  if (studioId === 'zackd') return getHeroThumbnail('zackd');
  return getStudioThumbnail(studioId) || getHeroThumbnail(studioId) || null;
}

export function getStudioThumbnail(studioId) {
  return STUDIO_THUMBNAILS[studioId] || null;
}

export function getHeroThumbnail(studioId) {
  return HERO_THUMBNAILS[studioId] || null;
}

export function getToolThumbnail(toolId) {
  return TOOL_THUMBNAILS[toolId] || null;
}

export function getCategoryThumbnail(categoryName) {
  return CATEGORY_THUMBNAILS[categoryName] || null;
}

export function getPageThumbnail(pageId) {
  return PAGE_THUMBNAILS[pageId] || null;
}

// Canonical landing-page / app-card thumbnail mapping. Every one of the 33
// creative apps (src/components/landing/LandingPage.jsx ALL_APPS) resolves to the
// SAME image the application's own UI/UX uses, so the marketing cards stay in
// sync with the product. Where the app had no dedicated asset for a feature
// (ai-vfx, vfx, director, motion, tiktok, dubbing, workflows, agents, mcp-cli,
// timeline), the closest existing product thumbnail is reused rather than
// inventing a divergent asset.
const APP_THUMBNAILS = {
  // 16 core studios — match the in-product studio/feature PAGE hero that the
  // app renders via createHeroSection(id) -> getHeroThumbnail(id)
  // (src/components/*Studio.js). This is the actual image users see when they
  // open the feature, not the separate AppsHub grid (which uses /studios/*).
  image: '/thumbnails/heroes/image.webp',
  video: '/thumbnails/heroes/video.webp',
  cinema: '/thumbnails/heroes/cinema.webp',
  character: '/thumbnails/heroes/character.webp',
  storyboard: '/thumbnails/heroes/storyboard.webp',
  effects: '/thumbnails/heroes/effects.webp',
  edit: '/thumbnails/heroes/edit.webp',
  upscale: '/thumbnails/heroes/upscale.webp',
  commercial: '/thumbnails/heroes/commercial.webp',
  influencer: '/thumbnails/heroes/influencer.webp',
  audio: '/thumbnails/heroes/audio.webp.png',
  avatar: '/thumbnails/heroes/avatar.webp.png',
  training: '/thumbnails/heroes/training.webp.png',
  videotools: '/thumbnails/heroes/videotools.webp.png',
  chat: '/thumbnails/heroes/chat.webp.png',
  lipsync: '/thumbnails/heroes/lipsync.webp.png',
  render: '/thumbnails/heroes/render.webp.png',
  'lip-sync': '/thumbnails/heroes/lipsync.webp.png',
  // Features without a dedicated studio-page hero in the product — reuse the
  // closest real product asset that the app actually ships.
  'ai-vfx': '/thumbnails/categories/vfx.webp',
  vfx: '/thumbnails/categories/vfx.webp',
  director: '/thumbnails/heroes/cinema.webp',
  timeline: '/thumbnails/heroes/timeline.webp.png',
  motion: '/thumbnails/videoagent/effects-motion.webp.png',
  'runway-motion': '/thumbnails/videoagent/effects-motion.webp.png',
  tiktok: '/thumbnails/templates/tiktok-video.webp',
  'tiktok-carousel': '/thumbnails/templates/tiktok-video.webp',
  dubbing: '/thumbnails/videoagent/dubbing.webp',
  'advanced-dubbing': '/thumbnails/videoagent/dubbing.webp',
  templates: '/thumbnails/pages/templates.webp.png',
  explore: '/thumbnails/pages/explore.webp.png',
  library: '/thumbnails/pages/library.webp',
  community: '/thumbnails/pages/community.webp',
  assist: '/thumbnails/pages/assist.webp',
  agents: '/thumbnails/heroes/videoagent.webp.png',
  'video-agent': '/thumbnails/heroes/videoagent.webp.png',
  workflows: '/thumbnails/videoagent/commentary.png',
  'mcp-cli': '/thumbnails/videoagent/tab-edit.png',
};

export function getAppThumbnail(appId) {
  return APP_THUMBNAILS[appId] || null;
}

export function getTemplateThumbnail(templateId) {
  // First try .webp, then fall back to .webp.png (some generated images are PNG format)
  return `/thumbnails/templates/${templateId}.webp`;
}

// Get a list of all candidate paths to try for a template, in priority order.
// Used by createThumbnailImg so niche templates can fall back to industry
// thumbnails when their individual file is missing.
const TEMPLATE_ID_TO_THUMBNAIL = {
  'fashion_lifestyle_film': 'fashion_lifestyle',
  'high_end_ugc_cinematic': 'high_end_ugc',
  'visual_pitch_film': 'visual_pitch',
  'case_study_film': 'case_study',
};

// Some template ids differ from their thumbnail file stem (suffix drops or slug differs).
// Normalize template id → file stem so candidate generation hits real files on disk.
function thumbnailStemForId(id) {
  if (!id) return id;
  return TEMPLATE_ID_TO_THUMBNAIL[id] || id;
}

export function getTemplateThumbnailCandidates(template) {
  const candidates = [];
  const id = typeof template === 'string' ? template : template?.id;
  const niche = typeof template === 'object' ? template?.niche : null;
  const category = typeof template === 'object' ? template?.category : null;
  const stem = thumbnailStemForId(id);

  // 0) User-selected custom thumbnail (highest priority) — set via TemplateStudio
  const customThumb = getCustomThumbnailFromCache(id);
  if (customThumb) candidates.push(customThumb);

  // 1) Per-template .webp — unique to this template, never deduped
  if (stem) candidates.push(`/thumbnails/templates/${stem}.webp`);

  // 2) Per-template .webp.png
  if (stem) candidates.push(`/thumbnails/templates/${stem}.webp.png`);

  // 3) Niche/industry thumbnail rotation — find the FIRST unused rotation entry
  // for this niche and claim only that one; the rest of the niche's own pool
  // becomes the fallback chain for future dedup misses.
  const normalizedNiche = normalizeNiche(niche);
  let claimedNichePath = null;

  if (normalizedNiche && NICHE_ROTATION[normalizedNiche]) {
    const rotation = NICHE_ROTATION[normalizedNiche];
    let offset = 0;
    if (id) {
      let hash = 0;
      for (let i = 0; i < id.length; i++) { hash = ((hash << 5) - hash) + id.charCodeAt(i); hash |= 0; }
      offset = Math.abs(hash) % rotation.length;
    }

    // Walk the rotation in hash-priority order, grab the first entry that:
    //   a) hasn't been engaged in this session, OR
    //   b) is the first entry in sequence (gives each template a "primary" image even
    //      if its rotation slot coincides with another template — preserves visual variety
    //      because the effective per-template offset is based on its own id hash).
    const rawRotationKeys = [];
    for (let i = 0; i < rotation.length; i++) rawRotationKeys.push(rotation[(offset + i) % rotation.length]);

    let bestUnused = null;
    for (const key of rawRotationKeys) {
      const p = NICHE_THUMBNAILS[key];
      if (!p || !_thumbnailAssignments.has(p)) { bestUnused = p; break; }
    }
    // Greedy-fill: if every own-niche path is already used, rewind to the primary
    // rotation key as the "least recently assigned" for this template
    if (!bestUnused) {
      bestUnused = NICHE_THUMBNAILS[rawRotationKeys[0]];
    }
    claimedNichePath = bestUnused;
    candidates.push(bestUnused);
    _thumbnailAssignments.add(bestUnused);
  } else if (normalizedNiche && NICHE_THUMBNAILS[normalizedNiche]) {
    const path = NICHE_THUMBNAILS[normalizedNiche];
    candidates.push(path);
    _thumbnailAssignments.add(path);
    claimedNichePath = path;
  }

  // 3b) Cross-niche fallback — every other niche image NOT yet assigned in this
  // session, sorted deterministically for stable ordering. Kicks in only after the
  // niche's own pool is exhausted (or for niche-less templates).
  const allNichePaths = Object.values(NICHE_THUMBNAILS);
  const crossUnused = allNichePaths
    .filter(p => p !== claimedNichePath && !_thumbnailAssignments.has(p))
    .sort(); // deterministic cross-niche order
  for (const path of crossUnused) {
    if (candidates.length < 9 && !candidates.includes(path)) {
      candidates.push(path);
      _thumbnailAssignments.add(path);
    }
  }

  // 4) Category thumbnail
  if (category) {
    const catPath = CATEGORY_THUMBNAILS[category];
    if (catPath && !candidates.includes(catPath)) candidates.push(catPath);
    if (catPath) _thumbnailAssignments.add(catPath);
  }

  // 5) Generic placeholder
  const placeholder = PAGE_THUMBNAILS.placeholder || '/thumbnails/pages/placeholder.webp';
  if (!candidates.includes(placeholder)) candidates.push(placeholder);

  return candidates;
}

export function getTemplateThumbnailWithFallback(templateId) {
  // For cinematic templates that may have .webp.png extension
  const webpPath = `/thumbnails/templates/${templateId}.webp`;
  const pngPath = `/thumbnails/templates/${templateId}.webp.png`;
  return { webpPath, pngPath };
}

export function createThumbnailImg(src, alt, className = '', fallbackTemplate = null) {
  const img = document.createElement('img');
  img.alt = alt;
  img.loading = 'lazy';
  img.className = className;

  // If a template was provided, use the full candidate chain so missing
  // per-template thumbnails can fall back to industry/category files.
  let candidates;
  if (fallbackTemplate) {
    candidates = getTemplateThumbnailCandidates(fallbackTemplate);
  } else {
    candidates = [src];
    // Preserve the legacy .webp -> .webp.png fallback for static paths
    if (src && src.endsWith('.webp')) candidates.push(src + '.png');
  }

  let index = 0;
  img.src = candidates[0];

  img.onerror = () => {
    index++;
    if (index < candidates.length) {
      img.src = candidates[index];
      return;
    }
    // All candidates failed — hide the image and mark the parent
    img.style.display = 'none';
    const parent = img.parentElement;
    if (parent) parent.classList.add('thumb-fallback');
  };
  img.onload = () => {
    const skeleton = img.parentElement?.querySelector('.thumb-skeleton');
    if (skeleton) skeleton.remove();
  };
  return img;
}

export function createHeroSection(studioId, className = '') {
  if (!getBannerThumbnail(studioId)) return null;
  // Alias pages (text-to-image, upscale-page, ...) lay their own title, text and button over the
  // banner, so this one carries only the picture. It is the same component, size and crop as
  // every studio banner; the callers' height classes are ignored.
  const extra = String(className).split(/\s+/).filter((c) => c && !/^(\w+:)*h-/.test(c)).join(' ');
  const banner = createStudioHeader(studioId, '', '', extra);
  banner.querySelector('h1')?.parentElement?.remove();
  const overlay = document.createElement('div');
  overlay.className = 'absolute inset-0 pointer-events-none bg-gradient-to-t from-black/70 via-black/15 to-transparent';
  banner.appendChild(overlay);
  return banner;
}

/**
 * Every studio banner is exactly as wide as the app's content area minus a fixed gutter, whatever
 * max-width / padding / centring wrapper its page puts it in. Each page wraps the banner in its own
 * container, which used to make banners anywhere from 864px to 1828px wide at the same screen size.
 * The banner is measured from #content-area (not from its parent) and shifted into place, and it
 * follows the content area when the window or sidebar resizes.
 */
const BANNER_GUTTER = { wide: 24, narrow: 12 };
function alignBannerToContentArea(el) {
  if (typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
  let observer = null;
  const sync = () => {
    if (!el.isConnected) { if (observer) { observer.disconnect(); observer = null; } return; }
    const area = document.getElementById('content-area');
    if (!area || !area.contains(el)) return;
    const gutter = window.innerWidth >= 768 ? BANNER_GUTTER.wide : BANNER_GUTTER.narrow;
    el.style.maxWidth = 'none';
    el.style.width = `${Math.max(0, area.clientWidth - 2 * gutter)}px`;
    el.style.left = '0px';
    const wantLeft = area.getBoundingClientRect().left + area.clientLeft + gutter;
    el.style.left = `${Math.round(wantLeft - el.getBoundingClientRect().left)}px`;
  };
  let tries = 0;
  const start = () => {
    if (el.isConnected) {
      sync();
      const area = document.getElementById('content-area');
      if (area && typeof window.ResizeObserver !== 'undefined') { observer = new window.ResizeObserver(sync); observer.observe(area); }
      return;
    }
    if (tries++ < 180) requestAnimationFrame(start);
  };
  requestAnimationFrame(start);
}

/**
 * Compact AI-image header shown at the top of every studio: the studio's AI
 * artwork as a banner with the title and one line of description. It is
 * 128px tall on phones and 176px on desktop: tall enough that the picture is
 * recognisable (a 112px box showed only a ~20% strip of the landscape art and
 * ~9% of the square art), short enough that the tool stays above the fold.
 * It carries the page's h1. Returns a `.hero-banner` so shared layouts can
 * shrink it further once results exist.
 */
export function createStudioHeader(studioId, title, subtitle = '', className = '') {
  const src = getBannerThumbnail(studioId);
  const wrapper = document.createElement('div');
  // One size for every studio, editors included.
  const height = STUDIO_BANNER_HEIGHT;
  wrapper.className = `hero-banner studio-header relative w-full ${height} overflow-hidden rounded-2xl border border-white/10 bg-[#0d0d10] shrink-0 ${className}`;
  wrapper.dataset.studioHeader = studioId;
  // A studio without its own artwork yet still gets the same-size banner: a quiet gradient with the title.
  if (!src) wrapper.classList.add('bg-gradient-to-br', 'from-[#171b24]', 'to-[#0d0d10]');
  if (src) {
    wrapper.innerHTML = '<div class="thumb-skeleton absolute inset-0"></div>';
    // Ambient backdrop: the same picture, blurred and dimmed, fills the width so the
    // banner never shows a hard edge or a dark void next to the sharp picture.
    const ambient = createThumbnailImg(src, '', 'absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-40');
    ambient.setAttribute('aria-hidden', 'true');
    wrapper.appendChild(ambient);
    // The sharp picture sits on the right at its own shape, so all of it is visible
    // (a full-width 176px strip showed only ~25% of a 2.4:1 picture). Below md it
    // goes full-bleed behind the title instead.
    const pic = document.createElement('div');
    pic.className = 'absolute inset-0 md:inset-y-0 md:left-auto md:right-0 md:w-auto md:aspect-[2.36/1] md:max-w-[68%]';
    const img = createThumbnailImg(src, '', 'absolute inset-0 w-full h-full object-cover');
    img.style.objectPosition = BANNER_FOCUS[studioId] || '50% 50%';
    pic.appendChild(img);
    // Fade the picture's left edge to transparent so it dissolves into the blurred backdrop
    // (a solid dark overlay showed as a hard edge against the lighter backdrop). md+ only.
    // Banners that ship as a finished composition (a strip of frames) keep their own edge, so no fade.
    if (!NO_EDGE_FADE.has(studioId) && typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 768px)').matches) {
      const fade = 'linear-gradient(to right, transparent 0, #000 140px)';
      pic.style.webkitMaskImage = fade;
      pic.style.maskImage = fade;
    }
    wrapper.appendChild(pic);
  }
  // Mobile: lift the title off the picture. Desktop: the picture's left edge is masked to
  // transparent (above), nothing over the picture itself.
  const shade = document.createElement('div');
  shade.className = 'absolute inset-0 pointer-events-none bg-gradient-to-t from-black/80 via-black/30 to-transparent md:hidden';
  wrapper.appendChild(shade);
  const text = document.createElement('div');
  text.className = `absolute z-10 flex flex-col justify-end md:justify-center inset-x-0 bottom-0 md:inset-y-0 md:right-auto px-5 md:px-7 pb-3 md:pb-0 text-left ${src ? 'md:max-w-[34%]' : 'md:max-w-[70%]'}`;
  const h1 = document.createElement('h1');
  h1.className = 'text-xl md:text-2xl font-black text-white tracking-tight leading-tight';
  h1.textContent = title;
  text.appendChild(h1);
  if (subtitle) {
    const p = document.createElement('p');
    p.className = 'text-white/65 text-xs md:text-sm mt-1 line-clamp-2 md:line-clamp-3';
    p.textContent = subtitle;
    text.appendChild(p);
  }
  wrapper.appendChild(text);
  alignBannerToContentArea(wrapper);
  return wrapper;
}

/**
 * For pages that already have their own <h1>: turns the banner's title into a plain
 * element so the page keeps a single heading. Returns the same element.
 */
export function demoteBannerHeading(el) {
  const h = el.querySelector('h1');
  if (h) {
    const d = document.createElement('div');
    d.className = h.className;
    d.textContent = h.textContent;
    h.replaceWith(d);
  }
  return el;
}

/**
 * The banner for a full-screen editor: the standard studio banner inside a padded,
 * non-shrinking row so it sits above the editor without squeezing it sideways.
 */
export function createEditorBanner(studioId, title, subtitle = '') {
  const row = document.createElement('div');
  row.className = 'px-6 pt-6 shrink-0';
  row.appendChild(createStudioHeader(studioId, title, subtitle));
  return row;
}
