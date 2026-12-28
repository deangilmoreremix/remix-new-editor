// [remix] REN-032 / REN-033: caption files (SRT, VTT, JSON) and a timing-metadata file, written from the SAME cues and the SAME placement
// the preview and the render read. One implementation for the Personalization Modal and the Timeline Editor: both hand it plain seconds.
import { speechCaptionCues } from '../../features/personalization/shared/personalization/localAI/speech/applySpeech';
import type { SpeechTrackInfo } from '../../features/personalization/shared/personalization/preview/audioMix';

export interface Cue { id?: string; start: number; end: number; text: string; words?: Array<{ text: string; start: number; end: number }> }
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
export function timecode(sec: number, sep: ',' | '.'): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor((ms % 3_600_000) / 60_000))}:${pad(Math.floor((ms % 60_000) / 1000))}${sep}${pad(ms % 1000, 3)}`;
}
const clean = (cues: Cue[]) => cues.filter((c) => c.text.trim() && c.end > c.start).sort((a, b) => a.start - b.start);
export const cuesToSrt = (cues: Cue[]) => clean(cues).map((c, i) => `${i + 1}\n${timecode(c.start, ',')} --> ${timecode(c.end, ',')}\n${c.text.trim()}\n`).join('\n');
const vttEscape = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export const cuesToVtt = (cues: Cue[]) => `WEBVTT\n\n${clean(cues).map((c) => `${timecode(c.start, '.')} --> ${timecode(c.end, '.')}\n${vttEscape(c.text.trim())}\n`).join('\n')}`;
export const cuesToJson = (cues: Cue[], extra: Record<string, unknown> = {}) => JSON.stringify({ version: 1, ...extra, cues: clean(cues).map((c) => ({ start: +c.start.toFixed(3), end: +c.end.toFixed(3), text: c.text.trim(), ...(c.words ? { words: c.words.map((w) => ({ text: w.text, start: +w.start.toFixed(3), end: +w.end.toFixed(3) })) } : {}) })) }, null, 2);

/** What a Smart Speech clip carries about its words (the shape `clip.tts` / the voiceover track's `speech` has). */
export interface SpeechWordsLike { language?: string; script?: string; text?: string; source?: string; verified?: boolean; confidence?: number; words?: Array<{ word?: string; text?: string; startSec?: number; endSec?: number; start?: number; end?: number }> }
export function speechInfoFrom(s: SpeechWordsLike | undefined | null): SpeechTrackInfo | null {
  const words = (s?.words ?? []).map((w) => ({ word: String(w.word ?? w.text ?? ''), startSec: Number(w.startSec ?? w.start), endSec: Number(w.endSec ?? w.end) })).filter((w) => w.word && Number.isFinite(w.startSec) && Number.isFinite(w.endSec));
  if (!words.length) return null;
  return { language: s?.language || 'en', script: String(s?.script ?? s?.text ?? words.map((w) => w.word).join(' ')), source: (s?.source as SpeechTrackInfo['source']) || 'estimated', verified: !!s?.verified, confidence: s?.confidence ?? 0, words };
}
/** Caption cues for one spoken line placed at `startSec` on the timeline (the very function the modal uses to draw captions). */
export function cuesForSpeech(s: SpeechWordsLike | undefined | null, startSec: number, idPrefix = 'speech'): Cue[] {
  const info = speechInfoFrom(s);
  return info ? speechCaptionCues(info, startSec, idPrefix).map((c) => ({ id: c.id, start: c.start, end: c.end, text: c.text, words: c.words })) : [];
}

export interface PlacedItem { id: string; kind: string; name?: string; start: number; end: number; track?: string; source?: string; gainDb?: number; speed?: number; text?: string; language?: string; voice?: string; provider?: string; timingSource?: string; timingVerified?: boolean; timingConfidence?: number; wordCount?: number }
export interface TimingMetadata { version: 1; generatedBy: string; fps: number; durationSec: number; items: PlacedItem[]; locked?: string[] }
/** The approved timing plan as data: where every piece is placed. Written next to the render so the placement can be audited. */
export function timingMetadata(o: { fps: number; durationSec: number; items: PlacedItem[]; locked?: string[]; generatedBy: string }): string {
  const items = [...o.items].sort((a, b) => a.start - b.start).map((i) => ({ ...i, start: +i.start.toFixed(3), end: +i.end.toFixed(3) }));
  return JSON.stringify({ version: 1, generatedBy: o.generatedBy, fps: o.fps, durationSec: +o.durationSec.toFixed(3), items, ...(o.locked?.length ? { locked: o.locked } : {}) }, null, 2);
}

export function downloadText(name: string, text: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
