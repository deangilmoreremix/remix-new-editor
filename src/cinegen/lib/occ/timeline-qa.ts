// [remix] Quality check of the Timeline Studio project: the same real checks the Personalization Modal runs (features/personalization/
// .../localAI/qa/projectQa.ts), fed from this editor's own state: its narration clips (Smart Speech), media clips, text overlays and the
// contact the preview shows. Pure: nothing is assumed, and what cannot be known from the state is reported as not checked.
import type { Clip, Timeline } from '@cinegen/types/timeline';
import type { Asset } from '@cinegen/types/project';
import type { OverlayClip } from '@cinegen/types/workspace';
import type { AudioTrack, SpeechTrackInfo } from '../../../features/personalization/shared/personalization/preview/audioMix';
import type { PreviewLayer } from '../../../features/personalization/shared/personalization/preview/types';
import { runProjectQa, type AssetProbe, type ProjectQaInput } from '../../../features/personalization/shared/personalization/localAI/qa/projectQa';
import type { QaCheck } from '../../../features/personalization/shared/personalization/localAI/qa/speechQa';
import type { PaidReport } from '../../../features/personalization/shared/personalization/localAI/qa/paidHosts';

const FPS = 30;
/** Operations this editor can carry out itself. Any other action is dropped so the panel never shows a button that does nothing. */
export const TIMELINE_QA_OPS = ['moveAfter', 'moveToStart', 'removeTrack', 'lowerVolume', 'verifyTiming', 'speakAgain', 'listenCheck'] as const;

const TEXT_KEYS = ['text', 'title', 'headline', 'heading', 'caption', 'label', 'buttonText', 'name1', 'line1', 'subtitle', 'body', 'cta'];

/** Every text an overlay will show: its own options and those kept under props, addon and config. */
export function overlayTexts(o: OverlayClip): string[] {
  const out: string[] = [];
  for (const src of [o, o.props, o.addon, o.config]) {
    if (!src || typeof src !== 'object') continue;
    for (const k of TEXT_KEYS) { const v = (src as Record<string, unknown>)[k]; if (typeof v === 'string' && v.trim() && v !== o.name) out.push(v.trim()); }
  }
  return out;
}

export interface TimelineQaSource {
  timeline: Timeline;
  assets: readonly Asset[];
  overlays: readonly OverlayClip[];
  /** The contact the preview shows; its values fill {{tokens}} (the editor fills them per contact at preview and export). */
  resolveText: (text: string) => string;
  recipient?: { name?: string; business?: string };
  assetProbes?: Readonly<Record<string, AssetProbe>>;
  paid?: PaidReport | null;
  timingCached?: boolean;
  timingMB?: number;
  /** What the recogniser heard in each narration clip (by clip id), after "Listen and check". */
  heard?: Readonly<Record<string, string>>;
  expectedSpoken?: ProjectQaInput['expectedSpoken'];
}

const ttsOf = (c: Clip) => (c.tts ?? {}) as { text?: string; fallback?: string; personalized?: boolean; language?: string; timing?: { source?: string; verified?: boolean; confidence?: number; words?: SpeechTrackInfo['words'] } };

/** Everything the check reads from the timeline, in the shape the shared checks take. */
export function timelineQaInput(s: TimelineQaSource): ProjectQaInput {
  const assetOf = (c: Clip) => s.assets.find((a) => a.id === c.assetId);
  const trackOf = (c: Clip) => s.timeline.tracks.find((t) => t.id === c.trackId);
  const narration = s.timeline.clips.filter((c) => c.tts && assetOf(c)?.type === 'audio');
  const tracks: AudioTrack[] = [
    ...narration.map((c): AudioTrack => {
      const t = ttsOf(c);
      const spoken = s.resolveText(String(t.personalized ? (t.fallback || t.text || '') : (t.text || '')));
      const tm = t.timing;
      const speech: SpeechTrackInfo | undefined = tm?.words?.length
        ? { language: t.language || 'en', script: spoken, source: (tm.source as SpeechTrackInfo['source']) || 'estimated', verified: !!tm.verified, confidence: Number(tm.confidence ?? 0), words: tm.words }
        : undefined;
      return { id: c.id, url: assetOf(c)?.url ?? '', name: c.name, kind: 'voiceover', volume: Math.min(1, c.volume), fadeIn: c.fadeIn ?? 0, fadeOut: c.fadeOut ?? 0, start: c.startTime, trimStart: 0, length: c.duration, muted: !!trackOf(c)?.muted, ...(speech ? { speech } : {}) };
    }),
    // other audio clips (music, the footage's own sound)
    ...s.timeline.clips.filter((c) => !c.tts && assetOf(c)?.type === 'audio').map((c): AudioTrack => ({ id: c.id, url: assetOf(c)?.url ?? '', name: c.name, kind: 'music', volume: Math.min(1, c.volume), fadeIn: c.fadeIn ?? 0, fadeOut: c.fadeOut ?? 0, start: c.startTime, trimStart: 0, length: c.duration, muted: !!trackOf(c)?.muted })),
  ];
  const pictureClips = s.timeline.clips.filter((c) => ['video', 'image'].includes(assetOf(c)?.type ?? ''));
  // the length the video runs for: the end of its last picture, else the timeline's own length
  const videoSec = pictureClips.length ? Math.max(...pictureClips.map((c) => c.startTime + c.duration)) : s.timeline.duration;
  const layers: PreviewLayer[] = s.overlays.flatMap((o) => overlayTexts(o).map((text, i) => ({ id: `${o.id}:${i}`, kind: 'headline' as const, visible: true, x: 0, y: 0, scale: 1, animation: 'none' as const, animationDelay: 0, startFrame: Math.round(o.start * FPS), opacity: 1, text: s.resolveText(text), label: 'the text of overlay "' + o.name + '"' } as PreviewLayer)));
  return {
    fps: FPS, durationInFrames: Math.max(1, Math.round(videoSec * FPS)), layers, tracks,
    media: pictureClips.map((c) => ({ id: c.id, label: c.name || assetOf(c)?.name || 'a clip', url: assetOf(c)?.url ?? '' })),
    assets: s.assetProbes, recipient: s.recipient, paid: s.paid, timingCached: s.timingCached, timingMB: s.timingMB,
    heard: s.heard, expectedSpoken: s.expectedSpoken, listenCached: s.timingCached,
  };
}

/** The checks, limited to actions this editor can perform. */
export function runTimelineQa(s: TimelineQaSource): QaCheck[] {
  return runProjectQa(timelineQaInput(s)).map((c) => (c.action && !(TIMELINE_QA_OPS as readonly string[]).includes(c.action.op) ? { ...c, action: undefined } : c));
}

/** URLs to read: audio and picture/video files the timeline uses. */
export function timelineFileUrls(s: Pick<TimelineQaSource, 'timeline' | 'assets'>): { audio: string[]; image: string[]; video: string[] } {
  const pick = (type: Asset['type']) => [...new Set(s.timeline.clips.map((c) => s.assets.find((a) => a.id === c.assetId)).filter((a): a is Asset => !!a && a.type === type && !!a.url).map((a) => a.url))];
  return { audio: pick('audio'), image: pick('image'), video: pick('video') };
}
