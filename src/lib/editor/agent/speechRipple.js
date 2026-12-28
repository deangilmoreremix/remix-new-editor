/**
 * What moves when a scene is made longer so its narration fits: everything after it (clips on every track, on-screen layers, caption cues,
 * visual cues, transition points) shifts later by the same amount, and layers that end together with the scene end with its new end.
 *
 * The scene arithmetic is `recomputeFrames` of the speech timing plan (the same one the preview and the export read), so this adds only the mapping from timeline
 * items to scenes; it does not compute a second ripple. Pure: no DOM, no timers.
 */
import { recomputeFrames } from '../../../features/personalization/shared/personalization/localAI/speech/SpeechTimingPlan';

const EPS = 0.02;

/**
 * @typedef {{ id: string, startSec: number, endSec: number }} SceneSpan
 * @typedef {{ id: string, kind: 'clip'|'overlay'|'caption'|'cue'|'transition', startSec: number, endSec?: number, stretchable?: boolean }} RippleItem
 * @param {{ fps?: number, scenes: SceneSpan[], sceneId: string, extendSec: number, items: RippleItem[] }} i
 * @returns {{ updates: Array<{ id: string, kind: string, startSec: number, endSec?: number }>, extendSec: number, notes: string[], totalSec: number }}
 */
export function planRipple({ fps = 30, scenes, sceneId, extendSec, items }) {
  const ordered = [...scenes].sort((a, b) => a.startSec - b.startSec);
  const idx = ordered.findIndex((s) => s.id === sceneId);
  if (idx < 0 || !(extendSec > 0)) return { updates: [], extendSec: 0, notes: [], totalSec: ordered.length ? ordered[ordered.length - 1].endSec : 0 };
  const frames = ordered.map((s, k) => ({
    sceneId: s.id, startFrame: Math.round(s.startSec * fps), endFrame: Math.round(s.endSec * fps), script: '', speechStartSec: s.startSec, speechEndSec: s.endSec, speechDurationSec: s.endSec - s.startSec,
    audioAssetId: '', playbackRate: 1, words: [], timestampSource: null, confidence: 0, captions: [], visualCues: [], needsReview: [], extensionFrames: k === idx ? Math.round(extendSec * fps) : 0,
  }));
  // the plan packs scenes end to end from 0; a gap before the first scene or between scenes is kept by shifting with the scene's own start
  const out = recomputeFrames({ version: 1, fps, scenes: frames, totalFrames: 0 });
  const shift = ordered.map((s, k) => out.scenes[k].startFrame / fps - Math.round(s.startSec * fps) / fps);
  // recomputeFrames removes gaps; only the growth of the extended scene matters, so the shift of every later scene is the extension (gaps unchanged)
  const ext = (out.scenes[idx].endFrame - out.scenes[idx].startFrame) / fps - (ordered[idx].endSec - ordered[idx].startSec);
  const target = ordered[idx];
  const updates = []; const notes = [];
  for (const it of items) {
    const end = it.endSec;
    if (it.startSec >= target.endSec - EPS) { updates.push({ id: it.id, kind: it.kind, startSec: it.startSec + ext, ...(end !== undefined ? { endSec: end + ext } : {}) }); continue; }
    if (it.startSec >= target.startSec - EPS) {
      // starts inside the extended scene: a layer that ends with the scene ends with its new end; anything shorter stays as it is
      if (end !== undefined && end >= target.endSec - EPS) updates.push({ id: it.id, kind: it.kind, startSec: it.startSec, endSec: end + ext });
      continue;
    }
    // started before the scene
    if (end !== undefined && end > target.startSec + EPS) {
      if (end >= target.endSec - EPS && (it.kind === 'overlay' || it.kind === 'cue' || it.kind === 'caption' || it.stretchable)) updates.push({ id: it.id, kind: it.kind, startSec: it.startSec, endSec: end + ext });
      else if (end > target.endSec - EPS && it.kind === 'clip') notes.push(`"${it.id}" runs across this scene and cannot be stretched; it was left as it is.`);
    }
  }
  void shift;
  return { updates, extendSec: ext, notes, totalSec: ordered[ordered.length - 1].endSec + ext };
}
