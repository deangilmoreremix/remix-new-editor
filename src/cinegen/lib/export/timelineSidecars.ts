// [remix] REN-032 / REN-033 for the Timeline Editor: the caption cues and the timing metadata of a timeline, from the clips the render reads
// (same startTime / trim / speed the Export tab hands to the renderer). Format writers are the shared ones in src/lib/export/sidecars.ts.
import type { Timeline } from '../../types/timeline';
import { clipEffectiveDuration, clipEndTime } from '../../types/timeline';
import { usableTiming } from '../../../lib/editor/agent/speechTimingGuard.js';
import { cuesForSpeech, timingMetadata, type Cue, type PlacedItem, type SpeechWordsLike } from '../../../lib/export/sidecars';

interface TtsLike extends SpeechWordsLike { text?: string; voice?: string; provider?: string; timing?: SpeechWordsLike; language?: string; fallback?: string }

export function timelineCues(tl: Timeline): Cue[] {
  const out: Cue[] = [];
  for (const c of tl.clips) {
    const tts = (c as { tts?: TtsLike }).tts;
    if (tts) {
      // the speech starts where the clip starts on the timeline; the words are seconds from the start of the audio file
      const timing = (usableTiming(tts, c.duration) as SpeechWordsLike | null) ?? (tts.timing ? { words: [] } as unknown as SpeechWordsLike : tts);
      out.push(...cuesForSpeech({ ...timing, language: tts.language ?? timing.language, script: String(tts.fallback || tts.text || timing.script || '') }, c.startTime - c.trimStart / Math.max(0.1, c.speed), `speech-${c.id}`)
        .filter((q) => q.end > c.startTime && q.start < clipEndTime(c) + 0.01));
    }
    const words = (c.captions as { words?: Array<{ text: string; start: number; end: number }> } | undefined)?.words;
    if (words?.length) {
      // OpenChatCut caption words are timeline milliseconds; group them into phrases of up to 7 words / a 0.6 s gap
      let cur: typeof words = [];
      const flush = () => { if (cur.length) { out.push({ id: `cap-${c.id}-${out.length}`, start: cur[0].start / 1000, end: cur[cur.length - 1].end / 1000, text: cur.map((w) => w.text).join(' '), words: cur.map((w) => ({ text: w.text, start: w.start / 1000, end: w.end / 1000 })) }); cur = []; } };
      words.forEach((w, i) => { cur.push(w); const n = words[i + 1]; if (/[.!?]$/.test(w.text) || cur.length >= 7 || (n && n.start - w.end > 600)) flush(); });
      flush();
    }
  }
  return out;
}

export function timelinePlacement(tl: Timeline): PlacedItem[] {
  const trackName = new Map(tl.tracks.map((t) => [t.id, t.name || t.id]));
  return tl.clips.map((c) => {
    const tts = (c as { tts?: TtsLike }).tts;
    const timing = tts?.timing;
    return {
      id: c.id, kind: tts ? 'speech' : c.type, name: c.name, track: trackName.get(c.trackId) ?? c.trackId,
      start: c.startTime, end: c.startTime + clipEffectiveDuration(c), speed: c.speed, ...(tts ? { text: String(tts.text ?? ''), language: tts.language, voice: tts.voice, provider: tts.provider, timingSource: timing?.source ?? 'none', timingVerified: !!timing?.verified, timingConfidence: timing?.confidence, wordCount: timing?.words?.length ?? 0 } : {}),
    };
  });
}

export function timelineTimingMetadata(tl: Timeline, fps: number): string {
  const end = Math.max(tl.duration || 0, ...tl.clips.map(clipEndTime), 0);
  return timingMetadata({ generatedBy: 'timeline-editor export', fps, durationSec: end, items: timelinePlacement(tl), locked: [...tl.tracks.filter((t) => t.locked).map((t) => `track:${t.id}`)] });
}
