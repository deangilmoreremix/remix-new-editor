// [remix] Smart Speech in the Timeline Editor: when a narration line is longer than its video scene and the person chose "Hold the last frame"
// or "Play the video again", the scene is not made to play footage that does not exist. The extra seconds become ordinary clips right after the
// scene (a still of the last frame, or the same footage again from its first visible frame), so preview and export need no new rendering rules.
// The amount of extra time and the choice come from lib/editor/agent/speechFit.js; this file only turns them into clips.
import type { Clip, Timeline, Transition } from '../../types/timeline';
import { clipEffectiveDuration, clipEndTime } from '../../types/timeline';

export type HoldKind = 'freeze' | 'loop';

export interface HoldPiece {
  /** where the piece starts on the timeline (seconds) */
  startTime: number;
  /** how long it plays on the timeline (seconds) */
  length: number;
  /** loop: the piece's own trim end, so it plays `length` seconds of the scene's footage from its first visible frame */
  trimEnd?: number;
}

export interface HoldPlan {
  kind: HoldKind;
  pieces: HoldPiece[];
  /** freeze: the source time (seconds into the asset) of the frame to hold, just before the visible end of the scene */
  freezeSourceSec?: number;
}

const FRAME_BACK = 0.05;

/** The pieces that fill `extendSec` seconds after `clip`. Returns null when there is nothing to fill or the clip has no footage to hold. */
export function planHold(clip: Clip, extendSec: number, kind: HoldKind): HoldPlan | null {
  const extend = Number(extendSec);
  const eff = clipEffectiveDuration(clip);
  const speed = clip.speed || 1;
  if (!(extend > 0.001) || !(eff > 0.001)) return null;
  const start = clipEndTime(clip);
  if (kind === 'freeze') {
    const visibleEnd = clip.duration - clip.trimEnd;
    return { kind, pieces: [{ startTime: start, length: extend }], freezeSourceSec: Math.max(clip.trimStart, visibleEnd - FRAME_BACK) };
  }
  const pieces: HoldPiece[] = [];
  let left = extend;
  let at = start;
  while (left > 0.001) {
    const length = Math.min(eff, left);
    pieces.push({ startTime: at, length, trimEnd: Math.max(0, clip.duration - clip.trimStart - length * speed) });
    at += length;
    left -= length;
  }
  return { kind, pieces };
}

/** The footage clips for a loop plan: copies of `clip` (and of the clips linked to it, such as its own sound) that play again from the first visible frame. */
export function loopClips(clip: Clip, plan: HoldPlan, newId: () => string, linked: Clip[] = []): Clip[] {
  const out: Clip[] = [];
  for (const p of plan.pieces) {
    const idMap = new Map<string, string>([[clip.id, newId()], ...linked.map((l) => [l.id, newId()] as [string, string])]);
    for (const c of [clip, ...linked]) {
      out.push({ ...c, id: idMap.get(c.id)!, startTime: p.startTime, trimEnd: Math.max(0, c.duration - c.trimStart - p.length * (c.speed || 1)),
        linkedClipIds: (c.linkedClipIds ?? []).filter((x) => idMap.has(x)).map((x) => idMap.get(x)!), tts: undefined, sceneLocked: undefined });
    }
  }
  return out;
}

/** The still picture clip for a freeze plan (the frame asset already made). */
export function freezeClip(clip: Clip, plan: HoldPlan, assetId: string, newId: () => string): Clip {
  const p = plan.pieces[0];
  return { ...clip, id: newId(), assetId, name: `${clip.name} (held frame)`, startTime: p.startTime, duration: p.length, trimStart: 0, trimEnd: 0, speed: 1,
    linkedClipIds: undefined, tts: undefined, sceneLocked: undefined, speedCurve: undefined, fadeIn: undefined, keyframes: [] };
}

/**
 * Transitions keyed to the END of a held or looped scene follow the end of its last held piece. The scene's own footage stops where it did and the extra
 * seconds are separate clips, so a dissolve from the scene into the next clip (which the export draws from the overlap of the two) or a fade to black
 * would otherwise find nothing to overlap and be silently dropped. Transitions at the start of the scene, and between other clips, are untouched.
 */
export function retargetTransitionsToHeldEnd(transitions: Transition[], sceneClipId: string, lastPieceClipId: string): Transition[] {
  return transitions.map((t) => (t.clipAId === sceneClipId && (t.type === 'dissolve' || t.type === 'fadeToBlack') ? { ...t, clipAId: lastPieceClipId } : t));
}

/** The picture clip of the last piece of a loop (loopClips returns each piece's picture clip followed by its linked clips). */
export function lastLoopPictureId(copies: Clip[], plan: HoldPlan, linkedCount: number): string | undefined {
  return copies[(plan.pieces.length - 1) * (1 + linkedCount)]?.id;
}

/** Moves the words of clip captions (timeline milliseconds, made from a narration clip) with the clip when the clip is moved by `deltaSec`. */
export function shiftClipCaptions(c: Clip, deltaSec: number): Clip {
  const caps = c.captions as { words?: Array<{ start: number; end: number }> } | undefined;
  if (!caps?.words?.length || !deltaSec) return c;
  const dMs = Math.round(deltaSec * 1000);
  return { ...c, captions: { ...caps, words: caps.words.map((w) => ({ ...w, start: w.start + dMs, end: w.end + dMs })) } as unknown as Clip['captions'] };
}

/**
 * The clip side of a scene extension (the plan itself is lib/editor/agent/speechRipple.js): the scene grows by `extendSec` (unless it is held or looped, which
 * keeps its footage and adds clips after it), every clip the plan moved starts later with its caption words, and scene markers after the scene move later.
 * Transitions name their clips, so they follow them; the ones keyed to a held scene's end are re-targeted by retargetTransitionsToHeldEnd.
 */
export function applyRippleToTimeline(tl: Timeline, clip: Clip, updates: Array<{ id: string; kind: string; startSec: number }>, extendSec: number, held: boolean): Timeline {
  const byId = new Map(updates.map((u) => [u.id, u]));
  const sceneEnd = clipEndTime(clip);
  // the clip a dissolve leads into starts BEFORE the scene ends (the two overlap), so the ripple plan sees it as inside the scene and leaves it: it must move too
  const dissolveTargets = new Set((tl.transitions ?? []).filter((t) => t.clipAId === clip.id && t.clipBId && t.type === 'dissolve').map((t) => t.clipBId as string));
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id === clip.id) return held ? c : { ...c, duration: c.duration + extendSec * (c.speed || 1) };
      if (dissolveTargets.has(c.id) && c.startTime < sceneEnd - 0.02 && c.startTime >= clip.startTime) return shiftClipCaptions({ ...c, startTime: c.startTime + extendSec }, extendSec);
      const u = byId.get(c.id);
      return u && u.kind === 'clip' ? shiftClipCaptions({ ...c, startTime: u.startSec }, u.startSec - c.startTime) : c;
    }),
    markers: (tl.markers ?? []).map((m) => (m.time >= sceneEnd - 0.02 ? { ...m, time: m.time + extendSec } : m)),
  };
}
