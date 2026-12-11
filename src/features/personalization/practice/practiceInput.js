// practiceInput.js
//
// Turns the sidebar's state (what the visitor typed, the brand it found) plus a demo clip into the
// `PreviewInputProps` the personalization modal's own preview engine draws. Pure: no DOM, no React,
// so the same real composition that the modal and the free export use also powers the practice view.

import { buildPreviewInput } from '../shared/personalization/guided/buildPreviewInput';
import { applyLayoutPreset, createDefaultPreviewSettings } from '../shared/personalization/preview/presets';
import { applyLookPreset } from '../shared/personalization/preview/effects';
import { settingsForAspect } from '../shared/personalization/preview/exportFormats';
import { closestAspectRatio } from '../shared/personalization/preview/fitSettingsToClip';
import { DEFAULT_PREVIEW_BRAND_COLORS } from '../shared/personalization/preview/types';
import { maxOutputSeconds } from '../shared/personalization/preview/videoTiming';
import { applyReelStyle } from './reelStyle.js';
import { newAudioTrack } from '../shared/personalization/preview/audioMix';
import { DEFAULT_CAPTION_STYLE } from '../shared/personalization/preview/captions';
import { cuesFromWords } from './soundExtras.js';

/** Longest practice video: keeps the in-browser render quick. */
export const MAX_PRACTICE_SECONDS = 30;

const HEX = /^#[0-9a-f]{6}$/i;

function logoAsset(url) {
  if (!url) return null;
  return { id: 'practice-logo', role: 'logo', name: 'Logo', url, isPrimary: true, createdAt: '' };
}

export function emptyAssets(logoUrl) {
  const primaryLogo = logoAsset(logoUrl);
  return {
    identities: [], primaryIdentity: null, logos: primaryLogo ? [primaryLogo] : [], primaryLogo,
    products: [], brandReferences: [], firstFrame: null, lastFrame: null, ctaGraphic: null,
    audio: [], savedReferences: [],
  };
}

/** Sidebar details -> the modal's client profile (all fields the composition reads). */
export function clientProfileFrom({ inputs = {}, website = '' } = {}) {
  const t = (v) => (typeof v === 'string' ? v.trim() : '');
  return {
    name: t(inputs.firstName),
    businessName: t(inputs.company),
    // The sidebar saves Role as `title` and the offer or message as `painPoint`.
    productService: t(inputs.title),
    offer: t(inputs.painPoint),
    callToAction: t(inputs.painPoint),
    website: t(website),
  };
}

/**
 * @param {{videoUrl:string, poster?:string, title?:string, width?:number, height?:number}} clip
 * @param {{inputs?:object, brand?:object, website?:string}} state
 * @param {{layout?:string, look?:string, aspect?:string, shade?:number, animation?:string, headline?:string,
 *          showEndCard?:boolean, style?:object, photoUrl?:string, music?:{url:string,name?:string,volume?:number}, videoMuted?:boolean, voice?:{url:string}, captionWords?:object[], trimStart?:number, length?:number, rate?:number}} [options]  the visitor's practice choices
 */
export function buildPracticeInput(clip, state, options = {}) {
  const brand = state.brand || {};
  let settings = createDefaultPreviewSettings({
    brandColors: {
      ...DEFAULT_PREVIEW_BRAND_COLORS,
      ...(HEX.test(brand.accent || '') ? { primary: brand.accent } : {}),
      ...(Number.isFinite(options.shade) ? { backgroundDim: Math.min(0.8, Math.max(0, options.shade)) } : {}),
    },
  });
  if (options.layout) settings = applyLayoutPreset(settings, options.layout);
  // Keep the clip's own shape (a vertical demo is not cropped to 16:9) unless the visitor picked a shape.
  const clipAspect = clip.width > 0 && clip.height > 0 ? closestAspectRatio(clip.width, clip.height) : null;
  const aspect = options.aspect || clipAspect;
  if (aspect) settings = settingsForAspect(settings, aspect);
  // No shape picked: the frame takes the clip's exact size (a 4:3 clip stays 4:3), the nearest preset only names it,
  // so nothing is cropped. Same sizing as fitSettingsToClip: the shorter side is 1080.
  if (!options.aspect && clip.width > 0 && clip.height > 0) {
    const scale = 1080 / Math.min(clip.width, clip.height);
    const even = (value) => Math.max(2, Math.round(value / 2) * 2);
    settings = { ...settings, width: even(clip.width * scale), height: even(clip.height * scale) };
  }
  if (options.look && options.look !== 'none') {
    const look = applyLookPreset(options.look);
    if (look) settings = { ...settings, look };
  }
  // Edit: where playback starts, how long the video runs, and its speed. Needs the clip's real length.
  if (clip.duration > 0) {
    const rate = Math.min(4, Math.max(0.25, options.rate || 1));
    const start = Math.min(Math.max(0, options.trimStart || 0), Math.max(0, clip.duration - 0.5));
    const cap = Math.min(MAX_PRACTICE_SECONDS, maxOutputSeconds(clip.duration, start, rate));
    const length = Math.min(cap, Math.max(0.5, options.length ?? cap));
    settings = {
      ...settings,
      durationInFrames: Math.max(1, Math.round(length * settings.fps)),
      ...(start > 0 ? { videoTrimStart: start } : {}),
      ...(rate !== 1 ? { videoRate: rate } : {}),
    };
  }
  if (typeof options.showEndCard === 'boolean') settings = { ...settings, showEndCard: options.showEndCard };
  if (options.animation || options.headline) {
    settings = {
      ...settings,
      layers: settings.layers.map((layer) => {
        const textual = ['headline', 'tagline', 'offer', 'cta', 'businessName'].includes(layer.kind);
        if (!textual) return layer;
        return {
          ...layer,
          ...(options.animation ? { animation: options.animation } : {}),
          ...(layer.kind === 'headline' && options.headline ? { text: options.headline.slice(0, 80) } : {}),
        };
      }),
    };
  }
  // Sound: the visitor's own music file (blob URL, never uploaded) and whether the demo's own sound plays.
  if (options.music?.url) {
    const vol = Math.min(1, Math.max(0, Number.isFinite(options.music.volume) ? options.music.volume : 0.5));
    settings = { ...settings, audioTracks: [newAudioTrack({ url: options.music.url, name: options.music.name || 'Music', kind: 'music', volume: vol, fadeIn: 1, fadeOut: 1.5 })] };
  }
  if (options.voice?.url) {
    const track = newAudioTrack({ url: options.voice.url, name: 'Voice-over', kind: 'voiceover', volume: 1, fadeOut: 0.3 });
    settings = { ...settings, audioTracks: [...(settings.audioTracks || []), track] };
  }
  if (options.videoMuted) settings = { ...settings, videoMuted: true };
  const profile = clientProfileFrom(state);
  settings = applyReelStyle(settings, options.style, {
    businessName: profile.businessName, headline: options.headline || profile.productService || profile.offer,
    offer: profile.offer, cta: profile.callToAction, tagline: profile.productService, phone: '', website: profile.website,
    logoUrl: brand.logo || '', photoUrl: options.photoUrl || '',
  });
  // Captions made from the demo's own speech (opt-in model download). They replace the sample caption line.
  // Choosing "None" in Captions switches them off, even after speech captions were made.
  if (Array.isArray(options.captionWords) && options.captionWords.length && !options.captionsOff) {
    const cues = cuesFromWords(options.captionWords, { trimStart: options.trimStart || 0, rate: options.rate || 1, maxDuration: settings.durationInFrames / settings.fps });
    // Assigned even when trimming left no speech, so the sample caption line does not come back.
    settings = { ...settings, captions: { enabled: cues.length > 0, cues, style: settings.captions?.style || DEFAULT_CAPTION_STYLE } };
  }
  return buildPreviewInput({
    source: null,
    previewSettings: settings,
    previewVideo: { url: clip.videoUrl, poster: clip.poster || null, title: clip.title || 'Demo', kind: 'demo' },
    clientForm: profile,
    assets: emptyAssets(brand.logo),
  });
}
