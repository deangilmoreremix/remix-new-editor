/**
 * Personalization type registry: the 13 categories of the expanded Personalization Modal and the features inside them.
 *
 * `status` is what the UI may CLAIM today:
 *   ready        implemented in this repo (existing feature, or built in this change and tested)
 *   experimental implemented but not validated; shown with a badge, off by default
 *   gated        existing premium path only; the free local path is not available
 *   planned      listed so the roadmap is visible; not selectable
 * `processing` says where it runs: local (in-browser, no inference fee), premium (existing cloud provider, existing credit/BYOK rules,
 * explicit user action required), or both (the user chooses; never an automatic fallback from local to premium).
 */
import { experimentalEngines, usableEngines, type CapabilityId } from './modelCapabilityRegistry'

export type CategoryId =
  | 'business' | 'prospect' | 'products' | 'marketing' | 'visual' | 'person' | 'scene'
  | 'voice' | 'lipsync' | 'language' | 'talking' | 'interactive' | 'batch'

export type FeatureStatus = 'ready' | 'experimental' | 'gated' | 'planned'
export type Processing = 'local' | 'premium' | 'both'

export interface PersonalizationFeature {
  id: string
  label: string
  tooltip: string
  processing: Processing
  status: FeatureStatus
  /** Browser/model capabilities needed to run the LOCAL path. */
  requires?: CapabilityId[]
  /** Where the existing implementation lives (never re-implemented). */
  existing?: string
}

export interface PersonalizationCategory {
  id: CategoryId
  label: string
  /** lucide-react icon name, resolved by the picker. */
  icon: string
  summary: string
  features: PersonalizationFeature[]
}

const f = (
  id: string, label: string, tooltip: string, processing: Processing, status: FeatureStatus,
  extra: Partial<Pick<PersonalizationFeature, 'requires' | 'existing'>> = {},
): PersonalizationFeature => ({ id, label, tooltip, processing, status, ...extra })

export const PERSONALIZATION_CATEGORIES: readonly PersonalizationCategory[] = [
  {
    id: 'business', label: 'Business & Branding', icon: 'Building2', summary: 'Name, logo, colours, fonts, contact details and watermark.',
    features: [
      f('business-name', 'Business name', 'Shown in text overlays, captions and spoken script from one shared value.', 'local', 'ready', { existing: 'guided/StepFindBusiness, tokenSchema businessName' }),
      f('business-logo', 'Logo overlay', 'Place the business logo from found or uploaded assets.', 'local', 'ready', { existing: 'guided/AssetUsagePanel' }),
      f('brand-colors', 'Brand colours', 'Apply the business colours to overlays and CTAs.', 'local', 'ready', { existing: 'brand/' }),
      f('brand-contact', 'Phone, address, website, tagline', 'Contact details as text overlays and CTA buttons.', 'local', 'ready', { existing: 'tokenSchema businessPhone/website' }),
      f('watermark', 'Watermark', 'Brand watermark over the video.', 'local', 'ready', { existing: 'preview/LookLayers' }),
    ],
  },
  {
    id: 'prospect', label: 'Prospect Information', icon: 'UserRound', summary: 'First/last name, title, industry, location, contact fields.',
    features: [
      f('prospect-fields', 'Prospect fields', 'First/last/full name, title, industry, city, state, country, email, phone.', 'local', 'ready', { existing: 'registry/variableRegistry' }),
      f('custom-fields', 'Custom variables', 'Create your own variable once and reuse it everywhere.', 'local', 'ready', { existing: 'registry/variableRegistry customVariableKey' }),
    ],
  },
  {
    id: 'products', label: 'Products & Services', icon: 'Package', summary: 'Images, names, descriptions, prices, offers.',
    features: [
      f('product-images', 'Product / service images', 'Use discovered or uploaded product and service images.', 'local', 'ready', { existing: 'DemoPersonalizeProvider.importDiscoveredAssets' }),
      f('product-cutout', 'Product cutout', 'Remove the background from a product photo in your browser.', 'local', 'ready', { requires: ['segmentation'], existing: 'backgroundRemoval/' }),
      f('product-enhance', 'Image enhancement / upscale', '2x sharper copy of an image, in your browser.', 'local', 'ready', { requires: ['upscale'], existing: 'localAI/engine.upscaleImage' }),
      f('price-offer', 'Prices, offers, discounts', 'Shared {{price}}, {{offer}}, {{discount}} variables.', 'local', 'ready', { existing: 'registry/variableRegistry' }),
    ],
  },
  {
    id: 'marketing', label: 'Marketing & Offers', icon: 'Megaphone', summary: 'Headlines, promotions, testimonials, CTAs.',
    features: [
      f('text-overlays', 'Headlines and text overlays', 'Personalized headline, subheadline and promotional text.', 'local', 'ready', { existing: 'cinegen overlay-text' }),
      f('cta', 'Calls to action', 'Personalized CTA text and graphic.', 'local', 'ready', { existing: 'tokenSchema callToAction/ctaImageUrl' }),
      f('intro-outro', 'Custom intro / conclusion', 'Per-prospect opening and closing text.', 'local', 'ready'),
    ],
  },
  {
    id: 'visual', label: 'Visual Personalization', icon: 'Image', summary: 'Backgrounds, cutouts, overlays, colour, layers.',
    features: [
      f('bg-removal', 'Background removal', 'Cut out a subject locally (BiRefNet / MediaPipe).', 'local', 'ready', { requires: ['segmentation'], existing: 'backgroundRemoval/, preview/cutout/' }),
      f('overlays', 'Image / video / logo overlays', 'Layered overlays with timing.', 'local', 'ready', { existing: 'cinegen overlays' }),
      f('look', 'Colour and look', 'Colour adjustments and filters.', 'local', 'ready', { existing: 'guided/LookPanel' }),
      f('image-editor', 'Crop, resize, mask', 'In-modal image editor.', 'local', 'ready', { existing: 'image-editor/' }),
      f('gen-image', 'AI image replacement', 'Generate or replace an image with an AI model.', 'premium', 'ready', { existing: 'generationRouter' }),
    ],
  },
  {
    id: 'person', label: 'Person & Recast', icon: 'ScanFace', summary: 'Face / full-person replacement. Likeness authorization required.',
    features: [
      f('recast', 'Full-body Recast', 'Replace the person in the video. Uses your MuAPI credit; needs likeness authorization.', 'premium', 'ready', { existing: 'advanced/FullBodyRecastPanel, recast/' }),
      f('face-replace', 'Face replacement', 'Replace the face. Premium provider; needs likeness authorization.', 'premium', 'ready', { existing: 'generationRouter face_only' }),
      f('person-cutout', 'Person isolation', 'Remove the background behind a person locally.', 'local', 'ready', { requires: ['segmentation'], existing: 'preview/cutout/' }),
    ],
  },
  {
    id: 'scene', label: 'Scene Personalization', icon: 'Clapperboard', summary: 'First/last frame, intro/outro, scene imagery and CTAs.',
    features: [
      f('first-last-frame', 'First / last frame', 'Personalized opening and closing frames.', 'both', 'ready', { existing: 'tokenSchema firstFrameUrl/lastFrameUrl' }),
      f('scene-assets', 'Scene-specific assets and CTAs', 'Assign assets and offers to individual scenes.', 'local', 'ready', { existing: 'guided/editor' }),
      f('scene-gen', 'Scene recreation / replacement', 'Needs a generative provider; cannot run locally.', 'premium', 'ready', { existing: 'generationRouter' }),
    ],
  },
  {
    id: 'voice', label: 'Voice Personalization', icon: 'Mic', summary: 'Spoken name, business, offer and CTA from the same variables.',
    features: [
      f('spoken-variables', 'Spoken variables', 'Speak {{first_name}}, {{business_name}}, offers and CTAs with a free local voice.', 'local', 'ready', { requires: ['tts'], existing: 'localAI/voice/LocalVoiceEngine' }),
      f('transcript-variables', 'Pick spoken words from the transcript', 'Select words in the transcript and turn them into variables. Experimental: word times are approximate, so check each cut by ear.', 'local', 'experimental', { requires: ['stt'], existing: 'guided/TranscriptVariableEditor' }),
      f('pronunciation', 'Pronunciation adjustment', 'Respell a name so it is spoken correctly ("Nguyen = win"). In the Local voice of Smart Speech.', 'local', 'ready', { requires: ['tts'], existing: 'Smart Speech Local voice, localAI/voice/pronunciation' }),
      f('audio-replace', 'Audio replacement', 'Replace a spoken segment of the video’s own audio with a free local voice. Experimental: you adjust and listen to each cut first.', 'local', 'experimental', { existing: 'localAI/audio/audioReplacement' }),
      f('premium-tts', 'Premium voices', 'Existing cloud voices (BYOK / credits).', 'premium', 'ready', { existing: 'cinegen smart-speech' }),
      f('voice-clone', 'Authorized voice cloning', 'No local cloning engine has passed validation yet.', 'local', 'planned', { requires: ['voice-cloning'] }),
    ],
  },
  {
    id: 'lipsync', label: 'Lip Sync Personalization', icon: 'AudioLines', summary: 'Existing premium lip sync; free local option disabled.',
    features: [
      f('lipsync-premium', 'Lip sync (premium)', 'Existing Lip Sync Studio provider. Uses credits; you choose it explicitly.', 'premium', 'gated', { existing: 'src/components/LipSyncStudio.js' }),
      f('lipsync-local', 'Free local lip sync', 'Disabled until a commercially licensed model passes validation.', 'local', 'planned', { requires: ['lip-sync-local', 'face-tracking'] }),
    ],
  },
  {
    id: 'language', label: 'Language & Dubbing', icon: 'Languages', summary: 'Transcription now; translation and dubbing after language validation.',
    features: [
      f('transcribe', 'Automatic transcription', 'Word-level transcript in your browser.', 'local', 'ready', { requires: ['stt'], existing: 'localAI/engine.transcribeVideo' }),
      f('translate', 'Local translation (text)', 'Translate overlay, caption and CTA text in your browser: English with Spanish, French and German. Names are protected and the result is editable.', 'local', 'ready', { requires: ['translation'], existing: 'localAI/translation/LocalTranslationEngine' }),
      f('dubbing', 'Multilingual dubbing (spoken)', 'Planned: the local voices are English only, so translated speech is not offered yet.', 'local', 'planned'),
    ],
  },
  {
    id: 'talking', label: 'Talking Photo & Spokesperson', icon: 'Smile', summary: 'Photo animation and avatars. Likeness and voice permission required.',
    features: [
      f('talking-photo', 'Talking photograph (practice preview)', 'Free practice preview in your browser: a simple 2D cartoon-style mouth moves with the speech. Good for trying scripts and timing; not realistic lip sync, not lip sync of an existing video, and not meant for sending to clients.', 'local', 'experimental', { requires: ['talking-photo'], existing: 'localAI/face/*' }),
      f('avatar', 'Prepared avatar spokesperson', 'Planned (3D avatar).', 'local', 'planned', { requires: ['avatar-3d'] }),
      f('avatar-premium', 'AI influencer / avatar (premium)', 'Existing AI Influencer Studio.', 'premium', 'ready', { existing: 'src/components/InfluencerStudio.js' }),
    ],
  },
  {
    id: 'interactive', label: 'Interactive Personalization', icon: 'MousePointerClick', summary: 'Buttons, forms, landing pages, tracking (existing).',
    features: [
      f('cta-buttons', 'Website, call, email and booking buttons', 'Personalized interactive buttons.', 'local', 'ready', { existing: 'lib/editor/addons (click-to-call, lead-form)' }),
      f('forms', 'Lead and list-builder forms', 'Forms inside the video.', 'local', 'ready', { existing: 'lib/editor/addons/leadClient' }),
      f('landing', 'Personalized landing pages and tracking', 'Publishing and analytics use existing hosted infrastructure (not free to operate).', 'local', 'ready', { existing: 'lib/landingPages, lib/editor/publish' }),
    ],
  },
  {
    id: 'batch', label: 'Batch Personalization', icon: 'Layers', summary: 'Many prospects at once.',
    features: [
      f('batch-links', 'Per-contact personalized links', 'Existing per-recipient links and outputs.', 'local', 'ready', { existing: 'lib/editor/personalize/perContact.js' }),
      f('batch-queue', 'Batch spoken lines (pause, resume, retry, recovery)', 'Speak a personalized line for every saved contact with the free local voice, one at a time. Duplicates are skipped; an interrupted batch can be resumed. Spoken audio only (WAV files); for one finished MP4 per recipient use “Batch personalized MP4 videos”.', 'local', 'ready', { requires: ['tts'], existing: 'localAI/batch/BatchPersonalizationQueue' }),
      f('batch-video-mp4', 'Batch personalized MP4 videos (one real video per recipient)', 'Load recipients from a CSV, saved clients, saved contacts or the business from step 2, map the columns, check what is missing, approve, and get one different MP4 per recipient: their own free local speech and their own text, rendered in your browser. Pause, resume, retry, download each MP4, a ZIP, and a recipient-to-video manifest. Finished videos stay after a reload.', 'local', 'ready', { requires: ['tts'], existing: 'localAI/batch/personalizedVideoBatch' }),
      f('batch-overlay-video', 'Batch branded videos (one per contact)', 'Render the video you approved once per saved contact or business, with their own name, phone, website, offer and call to action, one after another in your browser. Free: no AI, no credits. Progress, cancel, retry failed, file naming and downloads included.', 'local', 'ready', { existing: 'localAI/batch/overlayVideoBatch' }),
      f('batch-video', 'Batch talking-photo videos', 'One authorized photo, one personalized video per saved contact, rendered one after another in your browser. Practice previews: basic 2D mouth animation, recorded in real time, not meant for sending to clients.', 'local', 'experimental', { requires: ['talking-photo'], existing: 'localAI/batch/videoBatch' }),
    ],
  },
] as const

export const getCategory = (id: CategoryId) => PERSONALIZATION_CATEGORIES.find((c) => c.id === id)

export interface DeviceCaps {
  hasWasm: boolean
  hasWebGpu: boolean
  hasIndexedDb: boolean
}

export interface Availability {
  selectable: boolean
  reason?: string
}

const CAPABILITY_LABEL: Partial<Record<CapabilityId, string>> = {
  tts: 'a local speech model', stt: 'a local transcription model', translation: 'a validated translation model',
  'voice-cloning': 'a validated voice-cloning model', 'face-tracking': 'face tracking', 'lip-sync-local': 'a licensed local lip sync model',
  'talking-photo': 'a talking-photo model', 'avatar-3d': 'an avatar engine', segmentation: 'background removal', upscale: 'an upscaler',
}

/**
 * Can this feature be turned on here? Never claims more than the registries support:
 * `planned` is never selectable; a local-only feature needs WASM and every required capability must have a production engine;
 * capabilities whose engines are not in modelCapabilityRegistry as production (cloning, translation, lip sync...) are unavailable.
 */
export function featureAvailability(feature: PersonalizationFeature, device: DeviceCaps): Availability {
  if (feature.status === 'planned') return { selectable: false, reason: 'Not available yet.' }
  if (feature.status === 'gated' && feature.processing === 'local') return { selectable: false, reason: 'Disabled until a licensed model passes validation.' }
  if (feature.processing === 'premium' || feature.processing === 'both') return { selectable: true }
  // local only. Features that need no model (business name, overlays, variables...) work on any browser; only model-backed ones need WebAssembly.
  const needsModel = (feature.requires?.length ?? 0) > 0
  if (needsModel && !device.hasWasm) return { selectable: false, reason: 'This browser cannot run local AI (WebAssembly missing).' }
  for (const cap of feature.requires ?? []) {
    // capabilities already served by shipped, non-registry engines (segmentation / upscale are handled by existing workers)
    if (cap === 'segmentation' || cap === 'upscale') continue
    const engines = feature.status === 'experimental' ? experimentalEngines(cap) : usableEngines(cap)
    if (engines.length === 0) return { selectable: false, reason: `Needs ${CAPABILITY_LABEL[cap] ?? cap}, which is not available yet.` }
  }
  if (!device.hasIndexedDb && needsModel) return { selectable: false, reason: 'Storage is blocked, so models cannot be cached.' }
  return { selectable: true }
}

/** Features whose text matches a query (label, tooltip, category). Empty query = all. */
export function searchFeatures(query: string): Array<{ category: PersonalizationCategory; feature: PersonalizationFeature }> {
  const q = query.trim().toLowerCase()
  const out: Array<{ category: PersonalizationCategory; feature: PersonalizationFeature }> = []
  for (const category of PERSONALIZATION_CATEGORIES) {
    for (const feature of category.features) {
      if (!q || `${feature.label} ${feature.tooltip} ${category.label}`.toLowerCase().includes(q)) out.push({ category, feature })
    }
  }
  return out
}
