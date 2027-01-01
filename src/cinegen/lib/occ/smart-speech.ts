// [remix] Smart Speech in the Timeline Studio Editor: the classic editor's own modal (lib/editor/agent/smartSpeechModal.js, with the
// 150 / 70 character limits, token insertion, saved voices and per-contact voices), hosted here. The generated audio becomes an asset
// plus an audio clip at the playhead; the speech settings (`tts`) are stored on the clip, separate from the audio file.
// @ts-expect-error plain JS modal
import { openSmartSpeechModal } from '../../../lib/editor/agent/smartSpeechModal.js';
// @ts-expect-error plain JS audio generation
import { generateAudio, persistAudio, probeDuration } from '../../../lib/editor/agent/audioGen.js';
// @ts-expect-error plain JS API keys
import { apiKeyManager } from '../../../lib/apiKeyManager.js';
// @ts-expect-error plain JS contact store
import * as contactStore from '../../../lib/contactStore.js';
// @ts-expect-error plain JS personalization
import { listContactProfiles } from '../../../lib/editor/personalize/perContact.js';
// @ts-expect-error plain JS token schema
import { TOKEN_DEFS } from '../../../components/personalize/tokenSchema.js';
import type { Clip } from '@cinegen/types/timeline';
import { indexFromTimeline, type TimelineClip as SceneClip } from '../../../features/personalization/shared/personalization/localAI/analysis/timelineIndex';
import { narrationForScenes } from '../../../features/personalization/shared/personalization/localAI/analysis/sceneScript';
import { makeSceneRewriter } from '../../../features/personalization/shared/personalization/localAI/analysis/narrationLlmRun';
import { analyzeTimelineClip, type TimelineVideoClip } from '../../../features/personalization/shared/personalization/localAI/analysis/timelineAnalyze';
import { analysisStore } from '../../../features/personalization/shared/personalization/localAI/analysis/indexCache';

export interface SmartSpeechHost {
  clips: () => Clip[];
  add: (a: { /** How loud the line should be (0 to 1), from the window's Volume slider. */ volume?: number; url: string; duration: number; tts: Record<string, unknown>; name: string; startSec?: number; target?: { startSec: number; rippleClipId?: string }; /** What the fit did: `extendSec` is how much longer the scene was made so the line fits. */ fit?: { extendSec?: number } }) => void | Promise<void>;
  /** Where the line will land and how much room it has (selected clip, playhead, voiceover windows); the window fits the line into it. */
  getTarget?: () => unknown;
  /** The host can hold the last frame or play a video scene again for the extra seconds. */
  holdPicture?: boolean;
  /** Pictures that may cover the extra seconds when a line is longer than its scene; the person picks one in the Fit panel (picking is the approval). */
  approvedImagery?: () => Array<{ id: string; name: string; url: string }>;
  toast?: (message: string, kind?: string) => void;
  /** Where the next line starts (the playhead) and how long the video is: needed for "at the start", "at the end" and in-order placement. */
  target?: () => { startSec: number; videoSec: number };
  /** The scenes on the timeline (each picture or video clip) and the titles shown over them. */
  scenes?: () => { scenes: SceneClip[]; titles: SceneClip[]; duration: number; businessName?: string };
  /**
   * The uploaded clip the analyzer reads (the selected video clip, else the first one) with the other clips and titles around it. The Timeline
   * Editor has no analyzer panel, so "From the video" reads this clip itself, on request.
   */
  analysisSource?: () => { url: string; clip: TimelineVideoClip; others: SceneClip[]; titles: SceneClip[]; duration: number; businessName?: string } | null;
  /** The video whose sound is transcribed by "Replace narration". */
  sourceVideo?: () => { url: string; name?: string } | null;
  /** Lowers (or mutes) the footage's own sound under a new voice. */
  setOriginalVolume?: (volume: number) => void;
  /** Shows pictures over exact time ranges (the product picture while its name is spoken). */
  addImages?: (images: Array<{ imageUrl: string; alt?: string; kind: string; startSec: number; endSec: number; source?: string }>) => string | void;
}

/** Window event that opens the Smart Speech window (from a Smart Text's "Convert to Smart Speech" button); `detail.text` pre-fills it. */
export const OPEN_SPEECH_EVENT = 'cinegen:open-smart-speech';

/** What a caller can preset in the window: the voice engine, language, voice and mode (the Timeline Editor's simple mode and "Regenerate narration"). */
export interface SmartSpeechPreset { provider?: string; language?: string; voice?: string; mode?: string }

export function openSmartSpeech(host: SmartSpeechHost, initialText = '', preset: SmartSpeechPreset = {}) {
  return openSmartSpeechModal({
    initialText,
    ...(preset.provider ? { initialProvider: preset.provider } : {}),
    ...(preset.language ? { initialLanguage: preset.language } : {}),
    ...(preset.voice ? { initialVoice: preset.voice } : {}),
    ...(preset.mode ? { initialMode: preset.mode } : {}),
    hasKey: (provider: string) => {
      const key = provider === 'openai' ? apiKeyManager.getOpenAIKey?.() : apiKeyManager.getMuapiKey?.();
      return !!key && key !== 'dev';
    },
    listClips: () => host.clips().filter((c) => c.tts).map((c) => ({ id: c.id, name: c.name, src: '', tts: c.tts })),
    listContacts: () => listContactProfiles(contactStore),
    getTarget: host.getTarget,
    ...(host.approvedImagery ? { approvedImagery: host.approvedImagery } : {}),
    // a video scene can be held on its last frame or played again when the line is longer than it (speech-hold.ts); freezing is the default
    ...(host.holdPicture ? { holdPicture: true, holdDefault: 'freeze' } : {}),
    tokens: (TOKEN_DEFS as Array<{ key: string; label: string }>).map((d) => [d.key, d.label]),
    resolveTokens: (text: string) => text,
    toast: host.toast,
    // Word timing needs a speech recogniser; it is downloaded once, only after a yes that names the model and its size (the guided flow asks the same way)
    confirmTimingDownload: ({ sizeMB, model, forced, license, purpose }: { sizeMB: number; model?: string; forced?: boolean; license?: string; purpose?: string }) => !!globalThis.confirm?.(
      purpose === 'listen'
        ? `To check what is actually spoken (wrong name, price, address, missing or repeated words), the speech recogniser ${model || 'Whisper base'} (about ${sizeMB} MB) is downloaded once to this browser. Download it? If not, nothing is checked and nothing is shown as passed.`
        : forced
          ? `To fit your script to the audio word by word, the alignment model ${model || ''} (about ${sizeMB} MB${license ? `, ${license}` : ''}) is downloaded once to this browser. The audio and text stay on this device. Download it? If not, the timing stays as it is.`
          : `To time the words exactly (so captions and on-screen text appear as they are spoken), the speech recogniser ${model || 'Whisper base'} (about ${sizeMB} MB) is downloaded once to this browser. Download it? If not, the timing stays estimated and nothing is moved automatically.`),
    // the older playhead-only `target` is used only when the host gives no `getTarget` (it carries the voiceover windows)
    ...(!host.getTarget && host.target ? { getTarget: () => host.target!() } : {}),
    // "From the video" / "Scene by scene": every clip on the timeline is a scene, and a title over it is its on-screen text.
    ...(host.scenes ? { sceneLines: () => {
      const s = host.scenes!();
      const index = indexFromTimeline(s.scenes, s.titles, s.duration);
      if (!index) return { scenes: [], note: 'Add a video or a picture to the timeline first; each clip becomes a scene.' };
      const facts = { businessName: s.businessName };
      return { scenes: narrationForScenes(index, facts).map((n) => ({ ...n, recommendation: { action: 'unknown', reason: 'The timeline does not know whether this clip has speech.' } })), source: 'the clips and titles on your timeline', rewrite: makeSceneRewriter(index, facts) };
    } } : {}),
    // Scene detection (and, when the person agrees to the download, on-screen text) of the uploaded clip, reusing the Personalization Modal's analyzer.
    ...(host.analysisSource ? { analyzeScenes: async ({ ocr, signal, onStatus }: { ocr: boolean; signal?: AbortSignal; onStatus?: (t: string) => void }) => {
      const src = host.analysisSource!();
      if (!src) return { scenes: [], note: 'Add a video to the timeline first (or select the clip to analyse).' };
      onStatus?.('Opening the video…');
      const file = await (await fetch(src.url, { signal })).blob();
      const done = await analyzeTimelineClip({ file, clip: src.clip, otherClips: src.others, titles: src.titles, durationSec: src.duration, ocr, store: analysisStore(), signal,
        onProgress: (p) => onStatus?.(p.message || (p.stage === 'scenes' ? 'Looking at the video…' : p.stage === 'text' ? 'Reading the text on screen…' : 'Working…')) });
      if (!done.index) return { scenes: [], note: 'No scenes were found.' };
      const facts = { businessName: src.businessName };
      const note = done.scenesFromPicture ? `${done.scenesFromPicture} scene${done.scenesFromPicture === 1 ? '' : 's'} found in the picture` : 'No cuts were found in the picture, so the clip is one scene';
      return {
        scenes: narrationForScenes(done.index, facts).map((n) => ({ ...n, recommendation: { action: 'unknown', reason: 'The timeline does not know whether this clip has speech.' } })),
        source: `${note} of “${src.clip.name ?? 'your video'}”${done.textRead ? ' and the text on screen' : ''}`, textRead: done.textRead, reused: done.reused, rewrite: makeSceneRewriter(done.index, facts),
        report: { scenesFromPicture: done.scenesFromPicture, textRead: done.textRead, reused: done.reused, framesSampled: done.framesSampled, engine: done.engine },
      };
    } } : {}),
    ...(host.sourceVideo ? { transcribeSource: () => host.sourceVideo!() ?? { reason: 'Add a video to the timeline first (or select the clip to transcribe).' } } : {}),
    ...(host.setOriginalVolume ? { setOriginalVolume: (v: number) => host.setOriginalVolume!(v) } : {}),
    persistAudio: async (blob: Blob, name: string) => persistAudio(URL.createObjectURL(blob), { name }),
    ...(host.addImages ? { addCues: (cues: Parameters<NonNullable<SmartSpeechHost['addImages']>>[0]) => ({ note: host.addImages!(cues) || '' }) } : {}),
    async generate(request: unknown, opts?: { signal?: AbortSignal; onProgress?: (p: Record<string, unknown>) => void }) {
      const remote = await generateAudio('tts', request, { signal: opts?.signal, onProgress: opts?.onProgress });
      const url = await persistAudio(remote, { name: 'speech' });
      return { url, duration: (await probeDuration(url)) || 3 };
    },
    add: host.add,
  });
}
