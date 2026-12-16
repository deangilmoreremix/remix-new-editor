import { minimaxH3Demos, getCreateTarget } from './minimaxH3Demos.js';
import { minimaxH3Demos as beatapiMinimaxH3Demos, getCreateTarget as minimaxGetCreateTarget } from './beatapiMinimaxH3Demos.js';
import { seedance25Demos, getCreateTarget as seedanceGetCreateTarget } from './beatapiSeedance25Demos.js';
import { zeroLuDemos, getCreateTarget as zeroLuGetCreateTarget } from './zeroLuDemos.js';
import { ACADEMY_STUDIO_ADAPTERS } from './academyStudioAdapters.js';
import { getAssetById as getAcademyAssetById } from './academy/catalog.js';
import { youmindImagePrompts } from './youmindImagePrompts.js';
import { YOUMIND_STUDIO_ASSETS } from './youmindStudioAssets.js';

export const MAX_EXAMPLES_PER_STUDIO = 28;

function hasProperTitle(demo) {
  const title = (demo.title || '').trim();
  if (!title) return false;
  if (title.endsWith(' ')) return false;
  if (title.length > 80) return false;
  if (title.length < 15 && !/^(music video study|vlog study)$/i.test(title)) return false;
  if (/^(PROMPT|PART\s*\d+|SOURCE\s+AND\s+CONTINUATION|LISTEN\s+UP|STYLE\s+|REFERENCE\s+LAYER|CAMERA:|@Image\s*\d|PROSE|duration:|integrated_multimodal_description|create\s+a|animate\s+the\s+uploaded|setting:|use\s+@image|created\s+using|made\s+with\s+seedance|made\s+with\s+minimax|generated\s+with\s+minimax)/i.test(title)) return false;
  if (/^(created\s+with|made\s+with|generated\s+with)\s+/i.test(title)) return false;
  if (/^\*+/.test(title)) return false;
  if (/^(music video study|vlog study|continuous|original\s+scene|vertical\s+phone\s+video|premium\s+cinematic\s+live\s+action|ultra-realistic\s+documentary\s+realism|natural\s+handheld\s+smartphone\s+footage|expression,\s*motion,\s*light|shot\s+like\s+real\s+action-camera\s+footage|polished\s+colorful\s+chibi\s+anime|extremely\s+strong\s+black\s+silhouette|hyper-realistic$)/i.test(title)) return false;
  if (/^(exactly\s+\d+\s*(second|minute))/i.test(title)) return false;
  if (/^\d+\s*(second|minute)\s+photorealistic/i.test(title)) return false;
  if (/^(30-second\s+vertical\s+9:16|15\s+second\s+photorealistic\s+nightlife)/i.test(title)) return false;
  return true;
}

// Stricter than hasProperTitle: rejects tweet/prompt fragments that make poor
// card titles and give no clue what the clip shows.
const TITLE_MODEL_NAMES = /seedance|minimax|hailuo|kling|grok|runway|midjourney|higgsfield|gpt|flux|comfyui|krea|veo|sora/i;
const TITLE_JUNK = /[\][{}"“”@#]|https?:|[\u{1F300}-\u{1FAFF}❤‍]|\bcode\b|\d%|^\d+[\s-]*(second|minute|s\b)/iu;
const TITLE_BAD_START = /^(\d|use|made|created|reply|try|i |i'|we |is |zero|no |wow|exactly|duration|main subject|image|source|original|japanese anime style)/i;
export function isCleanTitle(title) {
  const t = String(title || '').trim();
  if (t.length < 15 || t.length > 80) return false;
  if (!/^[A-Z0-9]/.test(t)) return false;
  if (TITLE_JUNK.test(t) || TITLE_MODEL_NAMES.test(t) || TITLE_BAD_START.test(t)) return false;
  return true;
}

// What a video clip is, from its own category, tags and title. Checked in order.
const hasTag = (d, ...names) => (d.tags || []).some((t) => names.includes(String(t).toLowerCase()));
// Title only: `useCase` is a copy of the upstream bucket label on many clips.
const textOf = (d) => String(d.title || '').toLowerCase();
const KIND_RULES = [
  // Only clips where a person speaks to camera. The `vlog` and `dialogue` tags
  // also cover lifestyle POV and action clips, so they do not count here.
  ['talking-person', (d) => hasTag(d, 'ugc', 'spoken-voice-audio', 'testimonial') ||
    /testimonial|taste test|talking|presenter|spokesperson|interview|unboxing|lip-sync/.test(textOf(d))],
  ['music-video', (d) => hasTag(d, 'music-video') || /music video|\bmv\b|lyric/.test(textOf(d))],
  ['vfx', (d) => (d.category || '').toLowerCase() === 'vfx' || hasTag(d, 'vfx', 'visual-effects', 'motion-graphics', 'video-fx', 'loop')],
  // `Commercial`, `product-commercial` and `brand-film` are catch-all upstream
  // buckets (they hold trailers and mysteries too), so require the clip itself
  // to say it is a product ad.
  ['product-ad', (d) => hasTag(d, 'product') ||
    /product|commercial|perfume|skincare|serum|brand film|advert|\bad\b/.test(textOf(d))],
  ['animation', (d) => (d.category || '').toLowerCase() === 'animation' || hasTag(d, 'anime', 'animation', 'cartoon') || /anime|cartoon|pixar|chibi/.test(textOf(d))],
  ['action', (d) => (d.category || '').toLowerCase() === 'action' || hasTag(d, 'cinematic-action', 'gameplay') || /fight|combat/.test(textOf(d))],
  ['narrative', (d) => (d.category || '').toLowerCase() === 'cinema' || hasTag(d, 'cinematic-story', 'cinematic-travel', 'fantasy', 'horror', 'documentary', 'story')],
];

// Video studios a clip may appear in, by what it is. Studios that make
// images, audio or edits never receive video clips.
const KIND_STUDIOS = {
  'talking-person': ['avatar', 'video'],
  'music-video': ['video', 'cinema'],
  vfx: ['video'],
  'product-ad': ['commercial', 'video'],
  animation: ['video', 'cinema'],
  action: ['cinema', 'video'],
  narrative: ['cinema', 'video'],
};

export function studiosForVideo(demo) {
  const kind = (KIND_RULES.find(([, test]) => test(demo)) || [])[0];
  const studios = new Set(KIND_STUDIOS[kind] || ['video']);
  if (demo.workflow === 'i2v') studios.add('animate');
  return [...studios];
}

function createAssets(demo, source, getCreateTargetFn) {
  if (!hasProperTitle(demo) || !isCleanTitle(demo.title)) return [];
  const target = getCreateTargetFn(demo);
  return studiosForVideo(demo).map((studio) => ({
    id: `${source}:${demo.slug || demo.id}`,
    source,
    studio,
    title: demo.title,
    category: demo.category,
    thumbnail: demo.posterSrc,
    videoSrc: demo.videoSrc,
    tags: demo.tags || [],
    slug: demo.slug,
    routeParams: target?.params || {},
  }));
}

const VIDEO_EXT = /\.(mp4|webm|mov|m4v)(\?|#|$)/i;

export const MIN_EXAMPLES_PER_STUDIO = 20;

export function getMediaType(asset) {
  return asset.videoSrc && VIDEO_EXT.test(asset.videoSrc) ? 'video' : 'image';
}

const withMediaType = (asset) => (asset ? { ...asset, mediaType: getMediaType(asset) } : asset);

export const EXAMPLE_ASSETS = [
  ...YOUMIND_STUDIO_ASSETS.map(withMediaType),
  ...minimaxH3Demos
    .flatMap((demo) => createAssets(demo, 'minimax', getCreateTarget)),
  ...beatapiMinimaxH3Demos
    .flatMap((demo) => createAssets(demo, 'minimax', minimaxGetCreateTarget)),
  ...seedance25Demos
    .flatMap((demo) => createAssets(demo, 'seedance', seedanceGetCreateTarget)),
  ...zeroLuDemos
    .filter((d) => d.videoSrc)
    .flatMap((demo) => createAssets(demo, 'zerolu', zeroLuGetCreateTarget)),
  ...ACADEMY_STUDIO_ADAPTERS.map((adapter) => {
    const asset = getAcademyAssetById(adapter.id);
    if (!asset) return null;
    return {
      id: `academy:${asset.id}`,
      source: 'academy',
      studio: adapter.studio,
      title: asset.title,
      category: adapter.tags?.[0] || asset.category || '',
      thumbnail: asset.thumbnail || asset.src || '',
      videoSrc: asset.videoSrc || asset.src || '',
      tags: adapter.tags || asset.tags || [],
      stylePreset: adapter.stylePreset ?? null,
      prompt: adapter.prompt ?? null,
    };
  }).filter(Boolean),
  ...youmindImagePrompts.map((p) => {
    return {
      id: p.id,
      source: p.source || 'youmind',
      sourceAuthor: p.author || '',
      date: p.published || '',
      provider: 'youmind',
      studio: 'image',
      title: p.title,
      category: p.category,
      thumbnail: p.thumbnail,
      videoSrc: '',
      tags: p.tags,
      slug: p.id,
      routeParams: {},
      prompt: p.prompt,
    };
  }),
]
  .map((a) => (a.mediaType ? a : withMediaType(a)))
  // The same clip can come from two sources (e.g. minimax in both H3 files); keep the first.
  .filter((a, i, all) => all.findIndex((b) => b.id === a.id && b.studio === a.studio) === i);

// Keeps each studio's example gallery on-topic. Broad prompt sources tag many
// assets to a studio by loose keywords, which put infographics and YouTube
// thumbnails into Character / AI Influencer. A studio listed here only shows
// assets whose text matches what that studio actually makes.
const assetText = (a) => `${a.title || ''} ${a.category || ''} ${(a.tags || []).join(' ')}`.toLowerCase();
const OFF_TOPIC = /infographic|thumbnail|patent|map of|poster|game asset|comic|storyboard|ui\/ux|web \/ ui|app \/ web|logo/;
const STUDIO_RELEVANCE = {
  character: (a) => /character|portrait|avatar|anime|chibi|hero|warrior|princess|knight|samurai|figure|mascot|face|selfie|cosplay/.test(assetText(a)) && !OFF_TOPIC.test(assetText(a)),
  influencer: (a) => /influencer|fashion|beauty|lifestyle|model|selfie|portrait|ugc|vlog|outfit|makeup|skincare|profile|avatar|editorial|street style/.test(assetText(a)) && !OFF_TOPIC.test(assetText(a)),
  avatar: (a) => !OFF_TOPIC.test(assetText(a)),
  commercial: (a) => !OFF_TOPIC.test(assetText(a)),
};

// The studios that have an example gallery, and what each one generates.
// `types` is the media a demo must be to show there. `pool` additionally lets a
// studio draw matching items from the general image-prompt library.
// Every other studio (audio, lip sync, edit, upscale, ...) has no gallery.
export const STUDIO_SPECS = {
  image: { types: ['image'] },
  character: { types: ['image'], pool: STUDIO_RELEVANCE.character },
  influencer: { types: ['image'], pool: STUDIO_RELEVANCE.influencer },
  avatar: { types: ['image', 'video'], pool: (a) => /profile|avatar/i.test(a.category || '') },
  commercial: { types: ['image', 'video'], pool: (a) => /product marketing|e-commerce/i.test(a.category || '') },
  video: { types: ['video'] },
  cinema: { types: ['video'] },
  animate: { types: ['video'] },
};

// Alternate media types so a studio's first page shows both, not 28 of one.
function interleave(assets, types) {
  if (types.length < 2) return assets;
  const groups = types.map((t) => assets.filter((a) => a.mediaType === t));
  const out = [];
  for (let i = 0; groups.some((g) => i < g.length); i += 1) {
    groups.forEach((g) => { if (i < g.length) out.push(g[i]); });
  }
  return out;
}

export function getAssetsForStudio(studioId, { limit = MAX_EXAMPLES_PER_STUDIO } = {}) {
  const spec = STUDIO_SPECS[studioId];
  if (!spec) return [];
  const relevant = STUDIO_RELEVANCE[studioId];
  const seen = new Set();
  const seenTitles = new Set();
  const matches = EXAMPLE_ASSETS.filter((asset) => {
    if (!spec.types.includes(asset.mediaType)) return false;
    const own = asset.studio === studioId;
    const pooled = !own && asset.studio === 'image' && spec.pool && spec.pool(asset);
    if (!own && !pooled) return false;
    if (relevant && !relevant(asset)) return false;
    // The same clip is published by more than one source; show it once.
    const titleKey = `${asset.mediaType}|${String(asset.title || '').trim().toLowerCase()}`;
    if (seen.has(asset.id) || seenTitles.has(titleKey)) return false;
    seen.add(asset.id);
    seenTitles.add(titleKey);
    return true;
  }).map((asset) => (
    // Items borrowed from the image library are shown in this studio, so mark
    // them as its own: ExampleGallery filters by studio again, and
    // "Create This Style" should open the studio the card is in.
    asset.studio === studioId ? asset : { ...asset, studio: studioId, pooledFrom: asset.studio }
  ));
  return interleave(matches, spec.types).slice(0, limit);
}

export function getAssetById(id) {
  return EXAMPLE_ASSETS.find((asset) => asset.id === id);
}

export function getRelatedAssets(asset, limit = 8) {
  if (!asset) return [];
  const sameSource = EXAMPLE_ASSETS.filter((a) => a.id !== asset.id && a.source === asset.source);
  const sameCategory = EXAMPLE_ASSETS.filter((a) => a.id !== asset.id && a.category === asset.category && a.source !== asset.source);
  const merged = [...sameSource, ...sameCategory];
  const seen = new Set();
  return merged.filter((a) => {
    if (seen.has(a.id)) return false;
    seen.add(a.id);
    return true;
  }).slice(0, limit);
}

export function getAllExampleAssets() {
  return EXAMPLE_ASSETS;
}
