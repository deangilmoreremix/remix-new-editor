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

export interface SmartSpeechHost {
  clips: () => Clip[];
  add: (a: { url: string; duration: number; tts: Record<string, unknown>; name: string; startSec?: number; target?: { startSec: number; rippleClipId?: string }; /** What the fit did: `extendSec` is how much longer the scene was made so the line fits. */ fit?: { extendSec?: number } }) => void | Promise<void>;
  /** Where the line will land and how much room it has (selected clip, playhead, voiceover windows); the window fits the line into it. */
  getTarget?: () => unknown;
  toast?: (message: string, kind?: string) => void;
  /** Where the next line starts (the playhead) and how long the video is: needed for "at the start", "at the end" and in-order placement. */
  target?: () => { startSec: number; videoSec: number };
  /** The scenes on the timeline (each picture or video clip) and the titles shown over them. */
  scenes?: () => { scenes: SceneClip[]; titles: SceneClip[]; duration: number; businessName?: string };
  /** The video whose sound is transcribed by "Replace narration". */
  sourceVideo?: () => { url: string; name?: string } | null;
  /** Lowers (or mutes) the footage's own sound under a new voice. */
  setOriginalVolume?: (volume: number) => void;
  /** Shows pictures over exact time ranges (the product picture while its name is spoken). */
  addImages?: (images: Array<{ imageUrl: string; alt?: string; kind: string; startSec: number; endSec: number; source?: string }>) => string | void;
}

/** Window event that opens the Smart Speech window (from a Smart Text's "Convert to Smart Speech" button); `detail.text` pre-fills it. */
export const OPEN_SPEECH_EVENT = 'cinegen:open-smart-speech';

export function openSmartSpeech(host: SmartSpeechHost, initialText = '') {
  return openSmartSpeechModal({
    initialText,
    hasKey: (provider: string) => {
      const key = provider === 'openai' ? apiKeyManager.getOpenAIKey?.() : apiKeyManager.getMuapiKey?.();
      return !!key && key !== 'dev';
    },
    listClips: () => host.clips().filter((c) => c.tts).map((c) => ({ id: c.id, name: c.name, src: '', tts: c.tts })),
    listContacts: () => listContactProfiles(contactStore),
    getTarget: host.getTarget,
    tokens: (TOKEN_DEFS as Array<{ key: string; label: string }>).map((d) => [d.key, d.label]),
    resolveTokens: (text: string) => text,
    toast: host.toast,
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
    ...(host.sourceVideo ? { transcribeSource: () => host.sourceVideo!() ?? { reason: 'Add a video to the timeline first (or select the clip to transcribe).' } } : {}),
    ...(host.setOriginalVolume ? { setOriginalVolume: (v: number) => host.setOriginalVolume!(v) } : {}),
    persistAudio: async (blob: Blob, name: string) => persistAudio(URL.createObjectURL(blob), { name }),
    ...(host.addImages ? { addCues: (cues: Parameters<NonNullable<SmartSpeechHost['addImages']>>[0]) => ({ note: host.addImages!(cues) || '' }) } : {}),
    async generate(request: unknown) {
      const remote = await generateAudio('tts', request);
      const url = await persistAudio(remote, { name: 'speech' });
      return { url, duration: (await probeDuration(url)) || 3 };
    },
    add: host.add,
  });
}
