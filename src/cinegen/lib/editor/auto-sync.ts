// [remix] TLN-006 AutoSync: lines of narration are moved so that their first spoken word lands on the start of the nearest scene.
// Pure plan; the Timeline Editor's simple mode applies it (timeline-workflow-bar.tsx -> timeline-host-actions.ts) and the render reads the moved clips.
import type { Clip, Timeline } from '@cinegen/types/timeline';
import { usableTiming, sanitizeWordTimes } from '../../../lib/editor/agent/speechTimingGuard.js';

type Words = Array<{ word: string; startSec: number; endSec: number }>;
/** The narration's word times, only when they belong to this clip's current audio, and always drawable (inside the audio, in order). */
const wordsOf = (c: Clip): Words => {
  const tts = c.tts as { timing?: { words?: Words } } | undefined;
  const t = usableTiming(tts, c.duration) as { words?: Words } | null;
  return t?.words ? (sanitizeWordTimes(t.words, c.duration) as Words) : [];
};

export interface SyncMove { clipId: string; fromSec: number; toSec: number; sceneSec: number }
export interface SyncPlan { moves: SyncMove[]; inSync: number; note: string }

const spanOf = (c: Clip) => (c.duration - c.trimStart - c.trimEnd) / (c.speed || 1);

/** When the first word is heard on the timeline (the clip start plus the leading silence the timing measured). */
export function firstSoundSec(c: Clip): number {
  const words = wordsOf(c);
  const lead = words.length ? Math.max(0, words[0].startSec - c.trimStart) / (c.speed || 1) : 0;
  return c.startTime + lead;
}

export function planAutoSync(tl: Timeline, sceneStarts: number[], maxShiftSec = 2): SyncPlan {
  const speech = tl.clips.filter((c) => c.tts).sort((a, b) => a.startTime - b.startTime);
  if (!speech.length) return { moves: [], inSync: 0, note: 'There is no narration on the timeline to synchronize.' };
  if (!sceneStarts.length) return { moves: [], inSync: 0, note: 'Analyze the video first: the scenes are what the narration is synchronized to.' };
  const taken = new Set<number>();
  const placed: Array<{ id: string; track: string; start: number; end: number }> = speech.map((c) => ({ id: c.id, track: c.trackId, start: c.startTime, end: c.startTime + spanOf(c) }));
  const moves: SyncMove[] = [];
  let inSync = 0;
  for (const c of speech) {
    const heard = firstSoundSec(c);
    let best = -1;
    sceneStarts.forEach((s, i) => { if (!taken.has(i) && (best < 0 || Math.abs(s - heard) < Math.abs(sceneStarts[best] - heard))) best = i; });
    if (best < 0) continue;
    const shift = sceneStarts[best] - heard;
    if (Math.abs(shift) < 0.05) { inSync += 1; taken.add(best); continue; }
    if (Math.abs(shift) > maxShiftSec) continue; // too far to be the same scene: leave it where the person put it
    const toSec = Math.max(0, c.startTime + shift);
    const end = toSec + spanOf(c);
    const mine = placed.find((p) => p.id === c.id)!;
    if (placed.some((p) => p.id !== c.id && p.track === mine.track && p.start < end && p.end > toSec)) continue; // never on top of another line
    taken.add(best); mine.start = toSec; mine.end = end;
    moves.push({ clipId: c.id, fromSec: c.startTime, toSec, sceneSec: sceneStarts[best] });
  }
  const note = moves.length
    ? `Moved ${moves.length} line${moves.length === 1 ? '' : 's'} so the first word starts with its scene (${moves.map((m) => `${(m.toSec - m.fromSec >= 0 ? '+' : '') + (m.toSec - m.fromSec).toFixed(2)} s`).join(', ')}).`
    : inSync ? 'The narration already starts with its scenes.' : `No line is within ${maxShiftSec} s of a scene start, so nothing was moved.`;
  return { moves, inSync, note };
}

/** [remix] TLN-014: caption words (timeline ms) for a narration clip, from the timing the voice made (honors trim and speed). */
export function captionsFromSpeech(c: Clip): Clip['captions'] | null {
  const words = wordsOf(c);
  if (!words.length) return null;
  const sp = c.speed || 1;
  const at = (sec: number) => Math.round((c.startTime + (sec - c.trimStart) / sp) * 1000);
  const out = words.map((w, i) => ({ id: `${c.id}-w${i}`, text: w.word, start: at(w.startSec), end: Math.max(at(w.startSec) + 1, at(w.endSec)) }));
  return { enabled: true, template: 'tiktok', pacing: 'phrase', motionPreset: 'pop', words: out, offsetFrames: 0 } as unknown as Clip['captions'];
}

export function applyAutoSync(tl: Timeline, plan: SyncPlan): Timeline {
  const by = new Map(plan.moves.map((m) => [m.clipId, m]));
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      const mv = by.get(c.id);
      if (!mv) return c;
      const caps = c.captions as { words?: Array<{ start: number; end: number }> } | undefined;
      const dMs = Math.round((mv.toSec - mv.fromSec) * 1000);
      // captions made from this narration move with it
      const captions = caps?.words ? { ...caps, words: caps.words.map((w) => ({ ...w, start: w.start + dMs, end: w.end + dMs })) } : c.captions;
      return { ...c, startTime: mv.toSec, ...(captions ? { captions: captions as Clip['captions'] } : {}) };
    }),
  };
}
