// [remix] Smart Speech in the Timeline Editor: when a narration line is longer than its video scene and the person chose "Hold the last frame"
// or "Play the video again", the scene is not made to play footage that does not exist. The extra seconds become ordinary clips right after the
// scene (a still of the last frame, or the same footage again from its first visible frame), so preview and export need no new rendering rules.
// The amount of extra time and the choice come from lib/editor/agent/speechFit.js; this file only turns them into clips.
import type { Clip } from '../../types/timeline';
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
