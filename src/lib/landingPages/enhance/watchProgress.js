/**
 * Video progress milestones (25 / 50 / 75 percent) credited only for PLAYBACK that actually passed them (VP-092).
 *
 * A seek, a scrub or a jump to the end moves the playhead without anybody watching the part in between, so it must never credit the
 * milestones it skipped: a viewer who drags to 80% has not watched 25%, 50% or 75%. The playhead counts as "playing normally" while
 * successive time readings advance by no more than `maxStep` seconds; any backward move, bigger jump, hidden tab or unknown length
 * starts again from the new position without crediting anything.
 */
export const MARKS = Object.freeze([{ at: 0.25, kind: 'progress_25' }, { at: 0.5, kind: 'progress_50' }, { at: 0.75, kind: 'progress_75' }]);
export const MAX_STEP_SECONDS = 2.5;

export const newProgress = () => ({ last: null });
/** Forget the previous reading (a seek started, the tab was hidden). The next reading only sets the position. */
export function resetProgress(state) { state.last = null; }

/**
 * @param {{last:number|null}} state
 * @param {number} cur playhead seconds
 * @param {number} start first second that counts (trim start, 0 otherwise)
 * @param {number} end last second that counts (trim end or the video's length); 0 when unknown
 * @returns {string[]} milestone kinds this step walked over, e.g. ['progress_25']
 */
export function stepProgress(state, cur, start, end, { maxStep = MAX_STEP_SECONDS, hidden = false } = {}) {
  if (hidden || !Number.isFinite(cur)) { state.last = null; return []; }
  const prev = state.last;
  state.last = cur;
  if (prev === null || cur < prev || cur - prev > maxStep || !(end > start)) return [];
  const span = end - start;
  return MARKS.filter((m) => { const at = start + span * m.at; return prev < at && cur >= at; }).map((m) => m.kind);
}

/** A finished video counts as completed only when it was watched through (the 75% milestone was credited), or when its length is unknown so no milestone could be. */
export const completionCredited = (hasFired, lengthKnown) => !lengthKnown || hasFired('progress_75');
