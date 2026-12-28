// The apps shown on the landing page, built from the side menu (NAV_GROUPS) so the grid, the scrolling
// strip, the Six Engines chips and every "N apps" claim stay in step with the product.
// Names and links come from the public studio guides (src/data/studioGuideIndex.json).
import { NAV_GROUPS } from '../../lib/studioRoutes.js';
import GUIDE_INDEX from '../../data/studioGuideIndex.json';
import { guideSlugFor } from './guideLinks.js';

// Marketing copy kept from the original grid. Studios not listed here use their guide's short description.
const BLURBS = {
  "image": "Generate high-quality AI images for ads, thumbnails, product visuals, social media, websites, and client campaigns.",
  "video": "Create text-to-video, image-to-video, video-to-video, and cinematic motion content for social, ads, and branded campaigns.",
  "cinema": "Direct AI-generated scenes using cinematic camera language, lenses, moods, lighting, motion, shot types, and visual styles.",
  "character": "Create consistent AI characters, branded personas, story characters, spokespersons, creators, and campaign personalities.",
  "ai-vfx": "Generate advanced AI visual effects such as explosions, lightning, fire, energy effects, disintegration, destruction, and cinematic transformations.",
  "influencer": "Create AI influencer visuals, social content concepts, creator-style campaigns, fashion shots, lifestyle scenes, and branded posts.",
  "storyboard": "Plan campaigns, commercials, short films, social videos, and client projects using AI-assisted scene and shot planning.",
  "effects": "Apply creative effects, transformations, motion styles, cinematic treatments, and stylized visual looks.",
  "edit": "Edit, revise, enhance, repurpose, and improve visual assets so users can move from raw AI output to polished delivery.",
  "upscale": "Improve image and video quality with AI upscaling for sharper, cleaner, more professional-looking assets.",
  "audio": "Generate, enhance, transform, or prepare audio assets for videos, voiceovers, ads, explainers, and AI content.",
  "avatar": "Create AI avatar-based content, virtual presenters, branded spokespersons, personality-driven videos, and talking visuals.",
  "videotools": "Access utility tools for enhancing, converting, modifying, preparing, and improving video assets.",
  "director": "Turn prompts, concepts, scripts, and creative ideas into directed cinematic scenes and structured video plans.",
  "timeline": "Arrange scenes, assets, clips, shots, captions, audio, and creative elements inside a structured video timeline.",
  "commercial": "Create product commercials, brand ads, local business promos, ecommerce videos, launch videos, and agency-ready ad concepts.",
  "templates": "Start faster with prebuilt creative templates for ads, thumbnails, products, social posts, cinematic shots, VFX, and more.",
  "library": "Store, organize, reuse, and manage generated assets, projects, videos, images, templates, and campaign materials.",
  "lipsync": "Generate accurate lip sync for any video, character, or avatar in any language for natural-looking dubbed content.",
  "video-agent": "Automate video creation with AI agents that handle editing, effects, voiceovers, and publishing from a single prompt.",
  "smartreports": "Audit any local business website, scan a market for competitors and gaps, and hand clients a report as Word, PowerPoint, Excel or a short video."
};

const ICONS = {
  'smart-video-studio': '🧩', academy: '🎓', image: '🖼️', edit: '✂️', upscale: '🔍', commercial: '💼', brand: '🏷️',
  video: '🎬', cinema: '🎥', templates: '📁', 'cinema-template': '🎞️', storyboard: '📋', animate: '🌀', effects: '🎭',
  'ai-vfx': '✨', videotools: '🔧', audio: '🎵', lipsync: '👄', avatar: '👤', character: '🧑', influencer: '🌟',
  zackd: '🧊', microdrama: '🎭', 'video-agent': '🤖', 'motion-director': '🎯', director: '🎬', timeline: '⏱️', workbench: '🧪',
  personalizer: '💌', outreach: '📨', smartwarmupai: '🔥', smartreports: '📊', agentsdr: '🎯', 'website-builder': '🌐', viral: '📈', 'media-hub': '⬇️',
  library: '📚', 'content-library': '🗂️',
};

// Studios whose public guide sits under a different route than the menu id.
const GUIDE_ROUTE = { 'smart-video-studio': 'muapi-studio' };

// Menu entries that are navigation, not apps.
const NAV_ONLY = new Set(['explore', 'apps']);

const GUIDES = new Map(GUIDE_INDEX.flatMap((c) => c.guides ?? []).map((g) => [g.slug, g]));

export const ALL_APPS = NAV_GROUPS.flatMap((group) => group.items
  .filter((item) => !NAV_ONLY.has(item.id))
  .map((item) => {
    const guide = GUIDES.get(guideSlugFor(GUIDE_ROUTE[item.id] || item.id));
    return {
      id: item.id,
      title: guide?.name || item.label,
      description: BLURBS[item.id] || guide?.shortDescription || '',
      // The public guide (with its tour), when there is one; otherwise the studio itself.
      href: guide ? `/studios/${guide.slug}/` : `/${item.id}?public=1`,
      icon: ICONS[item.id] || '🔧',
      // The guide's overview screenshot (a studio thumbnail when the guide has none).
      thumbnail: guide?.thumbnail || '',
      // The guide slug; the same key the Studio Demos hover clips are stored under.
      slug: guide?.slug || '',
      group: group.title || 'Start here',
    };
  }));

export const APP_COUNT = ALL_APPS.length;

/** Group names in menu order, for the grid's filter tabs. */
export const APP_GROUPS = [...new Set(ALL_APPS.map((a) => a.group))];
