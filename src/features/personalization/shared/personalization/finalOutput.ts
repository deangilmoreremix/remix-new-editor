/**
 * Final output decision logic + browser (web-renderer) export contract for the
 * SmartVideo GO personalization flow.
 *
 * The personalization modal offers two fundamentally different ways to finish
 * a personalization, and they must never be conflated:
 *
 *   1. `branded-render` — the customer approved overlays (logo, text, CTA,
 *      images, end card) on the EXISTING selected video. Nothing about the
 *      underlying footage changes, so the export is a LOCAL, in-browser
 *      Remotion render of the same `PersonalizationComposition` the free
 *      preview uses (see `./webExport.ts`). No paid generation request is ever
 *      created for this.
 *   2. `ai-generation` — the personalization genuinely needs AI-generated
 *      imagery/video (an AI mode such as face_only / full_body / recreate /
 *      complete, or any regenerated asset). This continues through the
 *      EXISTING generate() flow untouched.
 *
 * This module is pure (no React, no network, no DOM) so both the client
 * provider and the browser export engine share the exact same decision and
 * codec-selection logic, and so it can be unit-tested in jsdom.
 */

/** The two — and only two — ways a final video can be produced. */
export type FinalOutputPath = 'branded-render' | 'ai-generation'

/**
 * Personalization modes that require AI-generated imagery/video. These always
 * go through the existing generation pipeline; an overlay render cannot produce
 * them.
 */
const AI_GENERATION_MODES: ReadonlySet<string> = new Set([
  'face_only',
  'full_body',
  'recreate',
  'complete',
])

/**
 * Choose how the final video must be produced.
 *
 * An AI mode (or an explicitly regenerated asset) can only be satisfied by
 * the existing generation pipeline. Everything else — branding overlays on the
 * existing selected video, including a null mode such as the guided flow uses —
 * is a local, in-browser render.
 */
export function chooseFinalOutputPath(input: {
  personalizationMode: string | null
  requiresRegeneration?: boolean
}): FinalOutputPath {
  if (input.requiresRegeneration === true) return 'ai-generation'
  const mode = input.personalizationMode
  if (typeof mode === 'string' && AI_GENERATION_MODES.has(mode)) {
    return 'ai-generation'
  }
  return 'branded-render'
}

/** The composition id the browser export renders. */
export const PERSONALIZATION_COMPOSITION_ID = 'PersonalizationComposition'

/** Video codecs the browser export engine can ask the renderer for. */
export type WebRenderVideoCodec = 'h264' | 'h265' | 'vp9' | 'vp8' | 'av1'

/** Container the chosen codec is written into. */
export type WebRenderContainer = 'mp4' | 'webm' | 'mkv' | 'mov'

/** What the browser reported it can encode. */
export interface WebRenderCodecSupport {
  h264?: boolean
  h265?: boolean
  vp9?: boolean
  vp8?: boolean
  av1?: boolean
}

/** The concrete render profile the export engine will use. */
export interface WebRenderProfile {
  container: WebRenderContainer
  videoCodec: WebRenderVideoCodec
  /** Human-readable name of the output, e.g. 'MP4 (H.264)'. */
  label: string
}

export const WEB_RENDER_VIDEO_CODECS: readonly WebRenderVideoCodec[] = ['h264', 'h265', 'vp9', 'vp8', 'av1']
export const WEB_RENDER_CONTAINERS: readonly WebRenderContainer[] = ['mp4', 'webm', 'mkv', 'mov']

/**
 * Which codecs each container can hold (the installed @remotion/web-renderer's `getSupportedVideoCodecsForContainer`; a unit test keeps
 * this table equal to it). This is a file-format rule, independent of the browser.
 */
export const CONTAINER_VIDEO_CODECS: Record<WebRenderContainer, readonly WebRenderVideoCodec[]> = {
  mp4: ['h264', 'h265', 'vp8', 'vp9', 'av1'],
  webm: ['vp8', 'vp9', 'av1'],
  mkv: ['h264', 'h265', 'vp8', 'vp9', 'av1'],
  mov: ['h264', 'h265', 'vp8', 'vp9', 'av1'],
}

export function containerHoldsCodec(container: WebRenderContainer, codec: WebRenderVideoCodec): boolean {
  return CONTAINER_VIDEO_CODECS[container].includes(codec)
}

/** Preference order when nothing is requested: best compatibility first (H.264 plays everywhere), then VP9, VP8, AV1, HEVC. */
const CODEC_PREFERENCE: WebRenderVideoCodec[] = ['h264', 'vp9', 'vp8', 'av1', 'h265']

/** File extension for each container. */
export const WEB_RENDER_EXTENSION: Record<WebRenderContainer, string> = {
  mp4: 'mp4',
  webm: 'webm',
  mkv: 'mkv',
  mov: 'mov',
}

/** MIME type for each container. */
export const WEB_RENDER_MIME_TYPE: Record<WebRenderContainer, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
}

/** Codec name as people know it. */
export const WEB_RENDER_CODEC_NAME: Record<WebRenderVideoCodec, string> = {
  h264: 'H.264',
  h265: 'HEVC (H.265)',
  vp9: 'VP9',
  vp8: 'VP8',
  av1: 'AV1',
}
const CONTAINER_NAME: Record<WebRenderContainer, string> = { mp4: 'MP4', webm: 'WebM', mkv: 'MKV', mov: 'MOV' }

/** e.g. 'MP4 (H.264)', 'WebM (AV1)'. */
export function webRenderProfileLabel(container: WebRenderContainer, codec: WebRenderVideoCodec): string {
  return `${CONTAINER_NAME[container]} (${WEB_RENDER_CODEC_NAME[codec]})`
}

/** The container a codec goes into when the person did not pick one (what Remotion itself defaults to). */
export function defaultContainerForCodec(codec: WebRenderVideoCodec): WebRenderContainer {
  return codec === 'vp9' || codec === 'vp8' ? 'webm' : 'mp4'
}

/** Label used in "cannot encode ..." messages: H.264 and VP9/VP8 keep their usual format name, HEVC and AV1 are named by codec (they fit several containers). */
const codecLabelFor = (codec: WebRenderVideoCodec): string => (codec === 'h265' || codec === 'av1' ? WEB_RENDER_CODEC_NAME[codec] : webRenderProfileLabel(defaultContainerForCodec(codec), codec))

/**
 * Pick the render profile this browser can actually encode.
 *
 * MP4/H.264 is preferred because it is the universally playable format; VP9 and
 * then VP8 (both WebM) are the fallbacks for browsers that cannot encode H.264
 * (notably Firefox without the proprietary codec). A codec the browser has not
 * reported as supported is never chosen.
 */
export function preferredWebRenderProfile(
  supported: WebRenderCodecSupport,
): WebRenderProfile {
  for (const codec of CODEC_PREFERENCE) {
    if (supported[codec] === true) {
      const container = defaultContainerForCodec(codec)
      return { container, videoCodec: codec, label: webRenderProfileLabel(container, codec) }
    }
  }
  // Nothing is supported: report the preferred profile anyway. The caller is
  // expected to check `canRenderMediaOnWeb()` first and surface
  // `webRenderUnsupportedMessage()` instead of rendering.
  return { container: 'mp4', videoCodec: 'h264', label: webRenderProfileLabel('mp4', 'h264') }
}

/**
 * Actionable copy for a browser that cannot encode any video codec at all.
 * Always offers the concrete alternatives that exist elsewhere, so the user can
 * still get a finished video.
 */
export function webRenderUnsupportedMessage(profile?: WebRenderProfile): string {
  const attempted = profile ? ` (${profile.label})` : ''
  return [
    `This browser cannot encode video${attempted} right now.`,
    'Browsers without WebCodecs video encoding — or with H.264 encoding disabled — cannot produce the file in-page.',
    'The in-page export was verified in current Chrome and Firefox (MP4/H.264 in both): open this project in one of those, or in Edge.',
  ].join(' ')
}

/** Filename for a branded export, e.g. `personalized-abc123.mp4`. */
export function webRenderOutputName(extension: string = WEB_RENDER_EXTENSION.mp4): string {
  const safeExtension = extension.replace(/[^a-z0-9]/gi, '').slice(0, 8) || WEB_RENDER_EXTENSION.mp4
  return `personalized-${Date.now().toString(36)}.${safeExtension}`
}

/** Container a video codec must be written into. */
export function containerForVideoCodec(codec: WebRenderVideoCodec): WebRenderContainer {
  return defaultContainerForCodec(codec)
}

/** Preference order for the export: universally playable first. */
const VIDEO_CANDIDATES: WebRenderVideoCodec[] = CODEC_PREFERENCE

/** Preference order for the audio track inside a container. */
const AUDIO_CANDIDATES: WebExportAudioCodec[] = ['aac', 'opus', 'vorbis']

/** Audio codecs the export engine asks the renderer for. */
export type WebExportAudioCodec = 'aac' | 'opus' | 'vorbis'

/** What the browser reported it can encode, per container. */
export interface WebExportAudioSupport {
  mp4: string[]
  webm: string[]
  mkv?: string[]
  mov?: string[]
}

/** The fully resolved export plan: everything `renderMediaOnWeb()` needs. */
export interface WebExportPlan {
  profile: WebRenderProfile
  audioCodec: WebExportAudioCodec | null
  muted: boolean
  /** Non-fatal note (audio codec substituted, or audio dropped). */
  warning: string | null
  /** Set when the plan cannot be executed at all. */
  error: string | null
  errorReason: 'unsupported-browser' | 'unsupported-codec'
}

/**
 * Resolve the export plan from what the browser actually reported it can
 * encode. Pure so it is unit-testable without WebCodecs.
 *
 * Rules:
 * - a codec the browser did NOT report as supported is never selected;
 * - MP4/H.264 wins whenever it can be encoded (universally playable);
 * - a container that can also carry the audio track is preferred over one that
 *   cannot, so the source video's soundtrack survives the export;
 * - an explicitly requested codec is honoured when it is supported, otherwise
 *   the caller gets an explicit `unsupported-codec` error naming the supported
 *   alternative instead of a silent downgrade.
 */
export function chooseWebExportProfile(input: {
  video: WebRenderCodecSupport
  audio: WebExportAudioSupport
  requestedVideoCodec?: WebRenderVideoCodec | null
  /** The file container the person picked (MP4, WebM, MKV, MOV). Absent: the one the codec normally goes into. */
  requestedContainer?: WebRenderContainer | null
  requestedAudioCodec?: string | null
}): WebExportPlan {
  const requestedCodec = input.requestedVideoCodec ?? null
  const requestedContainer = input.requestedContainer ?? null
  const requestedAudioInput = input.requestedAudioCodec ?? null
  const requestedAudio: WebExportAudioCodec | null =
    requestedAudioInput && AUDIO_CANDIDATES.includes(requestedAudioInput as WebExportAudioCodec)
      ? (requestedAudioInput as WebExportAudioCodec)
      : null

  const videoSupported = (codec: WebRenderVideoCodec): boolean => input.video[codec] === true
  const audioFor = (container: WebRenderContainer): string[] => input.audio[container] ?? []

  const encodable = VIDEO_CANDIDATES.filter(videoSupported)

  // Nothing can be encoded at all: the browser itself is the problem.
  if (encodable.length === 0) {
    const attempted = requestedCodec
      ? {
          container: requestedContainer ?? containerForVideoCodec(requestedCodec),
          videoCodec: requestedCodec,
          label: codecLabelFor(requestedCodec),
        }
      : undefined
    return {
      profile: preferredWebRenderProfile(input.video),
      audioCodec: null,
      muted: true,
      warning: null,
      error: webRenderUnsupportedMessage(attempted),
      errorReason: 'unsupported-browser',
    }
  }

  // A codec the chosen container cannot hold is a file-format rule, not a browser limit: say which containers can.
  if (requestedCodec && requestedContainer && !containerHoldsCodec(requestedContainer, requestedCodec)) {
    const holders = WEB_RENDER_CONTAINERS.filter((c) => containerHoldsCodec(c, requestedCodec)).map((c) => CONTAINER_NAME[c]).join(', ')
    return {
      profile: preferredWebRenderProfile(input.video),
      audioCodec: null,
      muted: true,
      warning: null,
      error: `${CONTAINER_NAME[requestedContainer]} cannot hold ${WEB_RENDER_CODEC_NAME[requestedCodec]} video. ${WEB_RENDER_CODEC_NAME[requestedCodec]} can be saved as ${holders}.`,
      errorReason: 'unsupported-codec',
    }
  }

  // An explicitly requested codec this browser cannot encode is an error, not a
  // silent downgrade — the message names the alternative we can produce.
  if (requestedCodec && !videoSupported(requestedCodec)) {
    const alternative = preferredWebRenderProfile(input.video)
    return {
      profile: alternative,
      audioCodec: null,
      muted: true,
      warning: null,
      error: `This browser cannot encode ${codecLabelFor(requestedCodec)}.${codecBrowserNote(requestedCodec)} Supported alternative: ${alternative.label} — we can produce that instead.`,
      errorReason: 'unsupported-codec',
    }
  }

  // Which codecs can go into the requested container (all of them when none was picked).
  const fitsContainer = (codec: WebRenderVideoCodec): boolean => !requestedContainer || containerHoldsCodec(requestedContainer, codec)
  const candidates = requestedCodec
    ? [requestedCodec, ...VIDEO_CANDIDATES.filter((codec) => codec !== requestedCodec)]
    : VIDEO_CANDIDATES
  const ordered = candidates.filter((codec) => videoSupported(codec) && fitsContainer(codec))

  if (ordered.length === 0 && requestedContainer) {
    const alternative = preferredWebRenderProfile(input.video)
    return {
      profile: alternative,
      audioCodec: null,
      muted: true,
      warning: null,
      error: `This browser cannot encode any video codec that ${CONTAINER_NAME[requestedContainer]} can hold. Supported alternative: ${alternative.label} — we can produce that instead.`,
      errorReason: 'unsupported-codec',
    }
  }

  // Prefer a container that can also carry the audio track (only when the container was not chosen).
  const containerOf = (codec: WebRenderVideoCodec): WebRenderContainer => requestedContainer ?? containerForVideoCodec(codec)
  const withAudio = ordered.filter((codec) =>
    AUDIO_CANDIDATES.some((audio) => audioFor(containerOf(codec)).includes(audio)),
  )
  const videoCodec = requestedCodec && ordered[0] === requestedCodec ? requestedCodec : (withAudio[0] ?? ordered[0])
  const container = containerOf(videoCodec)
  const profile: WebRenderProfile = {
    container,
    videoCodec,
    label: webRenderProfileLabel(container, videoCodec),
  }

  const availableAudio = audioFor(container)
  const audioCodec: WebExportAudioCodec | null =
    requestedAudio && availableAudio.includes(requestedAudio)
      ? requestedAudio
      : AUDIO_CANDIDATES.find((audio) => availableAudio.includes(audio)) ?? null

  let warning: string | null = null
  if (audioCodec === null) {
    warning = `This browser cannot encode an audio codec for ${profile.label}, so the source video's audio was left out.`
  } else if (requestedAudioInput && audioCodec !== requestedAudioInput) {
    warning = `Audio codec "${requestedAudioInput}" is not available in this browser for ${profile.label}; using "${audioCodec}" instead.`
  }

  return {
    profile,
    audioCodec,
    muted: audioCodec === null,
    warning,
    error: null,
    errorReason: 'unsupported-codec',
  }
}

/** Why a browser typically cannot encode a codec, so the message says what to do (not only "unsupported"). */
function codecBrowserNote(codec: WebRenderVideoCodec): string {
  if (codec === 'h265') return ' Most desktop browsers have no HEVC encoder (Chrome only offers one with hardware support, Firefox none); Safari on a recent Mac can.'
  if (codec === 'av1') return ' AV1 encoding needs a recent Chrome, Edge or Firefox.'
  return ''
}

/**
 * Transparent output: the renderer keeps alpha only for VP8 and VP9 (`canRenderMediaOnWeb` raises `transparent-video-unsupported` for every other
 * codec), and only the WebM and MKV (Matroska) containers can store the alpha plane. H.264 has no alpha channel at all, and this renderer
 * has no HEVC-with-alpha path (Chromium cannot encode HEVC alpha, and the check above rejects it), so an MP4 or MOV cannot be transparent here.
 */
export const TRANSPARENT_VIDEO_CODECS: readonly WebRenderVideoCodec[] = ['vp9', 'vp8']
export const TRANSPARENT_CONTAINERS: readonly WebRenderContainer[] = ['webm', 'mkv']
export const TRANSPARENT_MP4_MESSAGE = 'MP4 cannot hold a transparent picture here. H.264 has no alpha channel at all, browsers cannot encode HEVC with alpha, and the in-browser renderer refuses alpha in MP4 and MOV (it only writes alpha as VP9 or VP8 in WebM or MKV). Choose WebM (VP9 with alpha) instead, which keeps your text, logo and shapes over nothing.'

/** Why a transparent video cannot use this codec/container, or null when it can. */
export function transparentBlocker(codec: WebRenderVideoCodec | null, container: WebRenderContainer | null): string | null {
  if (container && !TRANSPARENT_CONTAINERS.includes(container)) {
    return container === 'mp4' || container === 'mov' ? TRANSPARENT_MP4_MESSAGE.replace('MP4 cannot', `${container === 'mov' ? 'MOV' : 'MP4'} cannot`) : `${container} cannot hold a transparent picture.`
  }
  if (codec && !TRANSPARENT_VIDEO_CODECS.includes(codec)) {
    return codec === 'h264' ? TRANSPARENT_MP4_MESSAGE : `${WEB_RENDER_CODEC_NAME[codec]} cannot carry a transparent picture in this renderer (only VP9 and VP8 can). Use WebM (VP9).`
  }
  return null
}

