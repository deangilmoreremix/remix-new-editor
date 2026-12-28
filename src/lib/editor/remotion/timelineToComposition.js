/**
 * Timeline → Remotion composition model.
 *
 * A pure function: turns the editor's state (tracks with clips positioned as
 * left/width percentages of state.timelineSeconds) into a plain, JSON-safe
 * model that TimelineComposition.jsx renders. The same model drives the
 * in-editor <Player> preview and the export runner (renderMediaOnWeb), so
 * what you see is what renders.
 *
 * Layers are listed in paint order (earlier tracks underneath, later tracks
 * on top; within a track, by start time). Interactive addons (Pause, Loop,
 * Skip, Lead Generator, CTA, List Builder) are live UI, not pixels: they are
 * left out of the rendered frames but stay in the editor.
 */
import { applyMultiCam, multiCamActive } from '../multiCam.js';
import { getAddon, addonOptions } from '../addons/registry.js';
// [hyperframes] HyperFrames/RemotionUI animation overlays (from the CineGen timeline) become the same layer the editor preview and MP4 export render
import { hyperframesOverlayLayer } from '../../../cinegen/lib/hyperframes/overlay';
import { resolveOverlayText, safeImageUrl, sanitizeWrapperStyles } from '../addons/overlayRender.js';
import { voiceSrcFor } from '../personalize/perContact.js';
import { personalizedImageLook } from '../../personalization/imageStyle.js';
import { clipSrcFor } from '../../personalization/aiContactClips.js';
import { buildLowerThirdLottie } from '../addons/lowerThirds.js';
import { missingRequired } from '../addons/requiredValues.js';
import { mapVideoTransition } from './transitionMap.js';
import { defaultCaptionStyle } from './captions.js';
import { buildCtaLottie } from '../addons/ctaLottie.js';
import { resolveStudioDesignOptions } from '../addons/studioDesignAddon.js';

function ctaOptions(clip, profile) {
  const style = clip.style || {};
  const buttonText = resolveOverlayText(clip.buttonText || 'Call Now', profile);
  const animation = clip.animation || 'none';
  return {
    buttonText,
    animation,
    fontFamily: clip.fontFamily || 'Montserrat',
    textColor: clip.textColor || '#ffffff',
    buttonColor: style.buttonColor || '#eb5054',
    iconColor: clip.iconColor || '',
    accentColor: clip.accentColor || '',
    posLeft: style.posLeft ?? 50,
    posTop: style.posTop ?? 50,
    posWidth: style.posWidth ?? 40,
    opacity: style.opacity ?? 100,
    blendMode: style.blendMode || 'normal',
    resolvedSrc: animation === 'custom' ? safeImageUrl(clip.lottieSrc) : null,
    lottie: animation !== 'custom' ? buildCtaLottie({ ...clip, animation, buttonText, buttonColor: style.buttonColor }) : null,
  };
}

export const QUALITY_PRESETS = {
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
  '4k': { width: 3840, height: 2160 },
};

const round = (n) => Math.round(n * 1000) / 1000;

function clipSeconds(clip, T, profile = null) {
  let r;
  if (typeof clip.left === 'number' && typeof clip.width === 'number') {
    const start = (clip.left / 100) * T;
    r = { start, end: start + (clip.width / 100) * T };
  } else r = { start: Number(clip.start) || 0, end: Number(clip.end) || 0 };
  // VO-09: a clip can carry each contact's own end (the name card and greeting cover last as long as THAT contact's greeting). Only ever shortens.
  const own = profile?.id != null && clip.endByContact ? Number(clip.endByContact[String(profile.id)]) : NaN;
  if (Number.isFinite(own) && own < r.end) r = { ...r, end: Math.max(r.start, own) };
  return r;
}

const isVideoTrack = (track) => (track.type || '').toLowerCase() === 'video';
const isAudioTrack = (track) => (track.type || '').toLowerCase() === 'audio';

/** Track audibility honouring mute/solo across tracks. */
function audibleTracks(tracks) {
  const anySolo = tracks.some((t) => t.solo);
  return new Set(tracks.filter((t) => !t.muted && (!anySolo || t.solo)).map((t) => t.id));
}

function overlayLayer(clip, opts, profile, base) {
  const o = { ...opts };
  // Personalization and media resolved up front so the composition (which
  // may run in a sandboxed iframe) needs no access to editor state.
  if (typeof o.text === 'string') o.text = resolveOverlayText(o.text, profile);
  if (typeof o.name === 'string' && clip.type === 'overlay-lower-third') o.name = resolveOverlayText(o.name, profile);
  if (typeof o.title === 'string') o.title = resolveOverlayText(o.title, profile);
  switch (clip.type) {
    case 'overlay-personalized-image': {
      const resolved = resolveOverlayText(o.src, profile);
      o.resolvedSrc = (!/\{\{/.test(resolved) && safeImageUrl(resolved)) || safeImageUrl(o.fallbackSrc) || null;
      // Per-contact crop focus and logo backing plate.
      Object.assign(o, personalizedImageLook(o, o.resolvedSrc, profile));
      break;
    }
    case 'overlay-image':
    case 'overlay-sticker':
    case 'overlay-transition':
      o.resolvedSrc = safeImageUrl(o.src);
      break;
    case 'overlay-studio-design':
      Object.assign(o, resolveStudioDesignOptions(o, profile));
      break;
    case 'overlay-background':
      o.resolvedStyles = sanitizeWrapperStyles(o.styles);
      break;
    case 'overlay-lower-third':
      o.lottie = buildLowerThirdLottie(o);
      break;
    default:
      break;
  }
  return { ...base, kind: 'overlay', type: clip.type, options: o };
}

/**
 * @param {object} state      editor state
 * @param {object} opts       { fps=30, quality='1080p', profile=null }
 */
/**
 * options.proxies: Map(src → low-res proxy URL) used by the editor preview
 * when proxy playback is on. Never pass it for export.
 */
/** [remix] output frame for a quality preset and aspect ratio ("16:9" default): the preset's short edge is kept, the long edge follows the ratio. */
export function frameForAspect(quality, aspect) {
  const base = QUALITY_PRESETS[quality] || QUALITY_PRESETS['1080p'];
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(String(aspect || '16:9'));
  const a = m ? Number(m[1]) / Number(m[2]) : 16 / 9;
  if (!(a > 0)) return base;
  const short = Math.min(base.width, base.height);
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  return a >= 1 ? { width: even(short * a), height: short } : { width: short, height: even(short / a) };
}

export function timelineToComposition(state, { fps = 30, quality = '1080p', aspect = '16:9', profile = null, proxies = null, size = null } = {}) {
  // [remix] REN-025: an exact custom frame (even sides, 16..7680) replaces the preset-and-ratio frame
  const custom = size && Number.isFinite(size.width) && Number.isFinite(size.height) && size.width >= 16 && size.height >= 16 && size.width <= 7680 && size.height <= 7680
    ? { width: Math.max(2, Math.round(size.width / 2) * 2), height: Math.max(2, Math.round(size.height / 2) * 2) } : null;
  const { width, height } = custom || frameForAspect(quality, aspect);
  const T = Number(state?.timelineSeconds) || 60;
  const tracks = Array.isArray(state?.tracks) ? state.tracks : [];
  const audible = audibleTracks(tracks);
  const toFrame = (sec) => Math.max(0, Math.round(sec * fps));

  const layers = [];
  const audio = [];
  const transitions = [];
  const skipped = [];
  const media = []; // base video/image clips, for transition pairing
  const camActive = multiCamActive(state?.multiCam, tracks);
  const secondCam = (track) => camActive && track.id === state.multiCam.secondTrackId;

  tracks.forEach((track, trackIndex) => {
    const items = (track.items || track.clips || [])
      .map((clip) => ({ clip, ...clipSeconds(clip, T, profile) }))
      .filter((c) => c.end > c.start)
      .sort((a, b) => a.start - b.start);

    items.forEach(({ clip, start, end }) => {
      const from = toFrame(start);
      const durationInFrames = Math.max(1, toFrame(end) - from);
      const base = {
        id: String(clip.id),
        trackIndex,
        trackId: track.id,
        from,
        durationInFrames,
        effects: Array.isArray(clip.effects) ? clip.effects : [],
        // [remix] OpenChatCut GL effects / LUT ({ id, overrides }[]), burned in by <OccClipFx>
        ...(Array.isArray(clip.occFx) && clip.occFx.length ? { occFx: clip.occFx } : {}),
        // VO-09: a picture that must be drawn above the Multi-Cam camera bubble (the greeting cutaway covers the presenter)
        ...(clip.aboveCamera ? { aboveCamera: true } : {}),
        ...(clip.blendMode && clip.blendMode !== 'normal' ? { clipBlend: clip.blendMode } : {}),
        ...(clip.zoom ? { clipZoom: clip.zoom } : {}),
        ...(clip.transform ? { clipTransform: clip.transform } : {}),
        ...(clip.anim ? { clipAnim: clip.anim } : {}), // [remix] Stage 2 keyframes + motion modifiers
        keyframes: clip.keyframes || null,
        // [remix] OpenChatCut clip fades (seconds)
        ...(clip.fadeIn > 0 ? { fadeIn: clip.fadeIn } : {}),
        ...(clip.fadeOut > 0 ? { fadeOut: clip.fadeOut } : {}),
      };
      // Published/shared playback: the animation must not be silently dropped.
      if (clip.type === 'hyperframes') {
        layers.push(hyperframesOverlayLayer({ ...clip, start, end }, fps));
        return;
      }
      const addon = getAddon(clip.type);

      // [remix] Fix E: a compound rendered as ONE group: its own look (fx, opacity, blend, transform, crop, fades, zoom, flip) applies to the offscreen
      // render of its children (collected below); it sits at its own track's z position
      if (clip.type === 'group') {
        layers.push({ ...base, kind: 'group', groupKey: String(clip.groupKey || clip.id), ...(clip.flipH || clip.flipV ? { flip: { h: !!clip.flipH, v: !!clip.flipV } } : {}), children: [] });
        return;
      }
      // CTA buttons are drawn in the video (animated or plain); clicking them
      // works in the interactive player only.
      if (clip.type === 'click-to-call') {
        layers.push({ ...base, kind: 'overlay', type: 'cta-button', options: ctaOptions(clip, profile) });
        return;
      }
      if (addon && addon.category !== 'overlay') {
        skipped.push({ id: base.id, type: clip.type, label: addon.label });
        return;
      }
      if (clip.type === 'overlay-video-transition') {
        const opts = addonOptions(clip);
        transitions.push({ id: base.id, from, durationInFrames, name: opts.transition, ...mapVideoTransition(opts.transition) });
        return;
      }
      if (addon) {
        if (missingRequired(clip, profile)) return; // VO-09: the clip needs a value this contact does not have (e.g. the name card)
        layers.push(overlayLayer(clip, addonOptions(clip), profile, base));
        return;
      }
      if (clip.type === 'remotion-code') {
        layers.push({ ...base, kind: 'code', code: String(clip.code || ''), props: clip.props || {}, title: clip.name || '' });
        return;
      }
      if (clip.type === 'caption-track' || clip.type === 'captions') {
        layers.push({ ...base, kind: 'captions', captions: Array.isArray(clip.captions) ? clip.captions : [], style: { ...defaultCaptionStyle(clip.captionStyle?.preset), ...(clip.captionStyle || {}) } });
        return;
      }

      // Personalized Smart Speech: the rendered contact's own voice line.
      // AI video clip per contact: the rendered contact's own version.
      const fullSrc = clip.tts?.variants ? voiceSrcFor(clip, profile)
        : clip.aiPerContact ? clipSrcFor(clip, profile)
          : clip.src ? String(clip.src) : '';
      const src = (clip.type === 'video' && proxies?.get?.(fullSrc)) || fullSrc;
      // Mirror (flip) — omitted when off so models stay unchanged.
      const flip = clip.flipH || clip.flipV ? { flip: { h: !!clip.flipH, v: !!clip.flipV } } : {};
      const volume = Math.max(0, Math.min(1, clip.volume ?? 1));
      const trimBefore = toFrame(Number(clip.trimIn ?? clip.sourceStart ?? 0));
      // Playback speed (0.1–8×); omitted at normal speed so models stay unchanged.
      const rate = Math.max(0.1, Math.min(8, Number(clip.playbackRate ?? clip.speed ?? 1) || 1));
      const speed = Math.abs(rate - 1) > 1e-3 ? { playbackRate: rate } : {};
      if ((clip.type === 'audio' || isAudioTrack(track)) && clip.type !== 'video') {
        if (src) audio.push({ ...base, kind: 'audio', src, trimBefore, ...speed, volume: audible.has(track.id) ? volume : 0 });
        return;
      }
      if (clip.type === 'video' && src) {
        const layer = { ...base, kind: 'video', src, trimBefore, ...speed, ...flip, fit: clip.transform?.fit || clip.fit || 'cover', volume: audible.has(track.id) ? volume : 0, ...(clip.compoundGroup ? { compoundGroup: String(clip.compoundGroup) } : {}) };
        layers.push(layer);
        if (isVideoTrack(track) && !secondCam(track)) media.push(layer);
        return;
      }
      if (clip.type === 'image' && src) {
        // A personalized image clip ({{websiteShotUrl}}, {{logoUrl}}, …): this contact's image, else
        // the clip's fallback (Video Outreach website backgrounds). Same rule as personalized overlays.
        const personal = /\{\{/.test(src);
        const resolved = personal ? safeImageUrl(resolveOverlayText(src, profile)) : src;
        const imageSrc = personal ? ((resolved && !/\{\{/.test(resolved) ? resolved : null) || safeImageUrl(clip.fallbackSrc)) : src;
        if (!imageSrc) return;
        const layer = { ...base, kind: 'image', src: imageSrc, ...flip, fit: clip.transform?.fit || clip.fit || 'cover', ...(clip.scroll ? { scroll: true, ...(clip.scrollBack ? { scrollBack: true } : {}) } : {}), ...(clip.cursor ? { cursor: true } : {}), ...(clip.compoundGroup ? { compoundGroup: String(clip.compoundGroup) } : {}) };
        layers.push(layer);
        if (isVideoTrack(track) && !secondCam(track)) media.push(layer);
        return;
      }
      if (clip.type === 'text' && (clip.heading || clip.body)) {
        layers.push({ ...base, kind: 'title', heading: resolveOverlayText(clip.heading || '', profile), body: resolveOverlayText(clip.body || '', profile) });
      }
      // Clips with no media yet (placeholders) render nothing — black.
    });
  });

  // Pair each video transition with the clips either side of its centre.
  media.sort((a, b) => a.from - b.from);
  transitions.forEach((tr) => {
    const mid = tr.from + tr.durationInFrames / 2;
    const out = [...media].reverse().find((m) => m.from < mid && m.from + m.durationInFrames <= mid + tr.durationInFrames);
    const into = media.find((m) => m !== out && m.from >= mid - tr.durationInFrames);
    tr.outgoingId = out?.id || null;
    tr.incomingId = into?.id || null;
  });

  // [remix] Fix E: the picture children of a group are drawn by the group (in layer order = z order), not as layers of their own
  const groupLayers = new Map(layers.filter((l) => l.kind === 'group').map((l) => [l.groupKey, l]));
  if (groupLayers.size) {
    for (const l of layers) if (l.compoundGroup && groupLayers.has(l.compoundGroup)) groupLayers.get(l.compoundGroup).children.push(l);
    for (const l of [...layers]) if (l.compoundGroup && groupLayers.has(l.compoundGroup)) layers.splice(layers.indexOf(l), 1);
  }

  const lastFrame = Math.max(
    toFrame(T),
    ...layers.map((l) => l.from + l.durationInFrames),
    ...audio.map((l) => l.from + l.durationInFrames),
  );

  return {
    version: 1,
    fps,
    width,
    height,
    durationInFrames: Math.max(1, lastFrame),
    durationInSeconds: round(Math.max(1, lastFrame) / fps),
    background: '#000000',
    layers: applyMultiCam(layers, tracks, state?.multiCam),
    audio,
    transitions,
    skipped,
    fonts: collectFonts(layers),
  };
}

/** Fonts AI animations may use (create_animation); loaded when the timeline has any. */
export const ANIMATION_FONTS = ['Inter', 'Montserrat', 'Poppins', 'Anton', 'Bebas Neue', 'Roboto', 'Lobster', 'Pacifico'];

/** Google font families the composition needs to load. */
export function collectFonts(layers) {
  const set = new Set();
  if (layers.some((l) => l.kind === 'code')) ANIMATION_FONTS.forEach((f) => set.add(f));
  layers.forEach((l) => {
    const f = l.options?.fontFamily || (l.kind === 'captions' ? l.style?.fontFamily : null);
    if (f) set.add(String(f));
  });
  return [...set];
}
