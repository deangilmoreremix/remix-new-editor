/**
 * Live A/B tests (VP-103): which experiment a published page runs, which arms it can serve, and what an arm changes.
 *
 * An experiment is saved in `config.experiments` (see sanitizeExperiments in configExtras.js). The FIRST arm is always the
 * page as it is (the control). Every other arm may carry `changes`: a small allow-listed set of words (headline, sub
 * headline, button text) and an optional video, applied with the same applyVariantToPuck the personal pages use.
 *
 * Privacy and flicker rules the page follows:
 *   - The server renders ONLY the control into the HTML and sends the browser the arm ids and weights, never the text.
 *   - A visitor's arm is picked in the browser from their per-visit id (assignVariant); the arm's words are then fetched for
 *     that one arm, so another arm's text never sits in the page of a visitor who is not in it.
 *   - The page stays hidden until the arm is applied, so the wrong arm is never painted.
 *   - Personal links (?c=), Do Not Track, Global Privacy Control and the opt-out are never put in a test: they get the control.
 */
import { sanitizeVariant } from './variants.js';

/** What an arm may change. Everything else about the page stays as it is. */
export const ARM_FIELDS = Object.freeze(['headline', 'subhead', 'ctaLabel', 'video']);

/** The allow-listed changes of one arm, or {} when it has none. */
export function sanitizeArmChanges(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return sanitizeVariant(Object.fromEntries(ARM_FIELDS.filter((k) => r[k] !== undefined).map((k) => [k, r[k]])));
}

/** True when at least one non-control arm changes something (otherwise the test could not show any difference). */
export const hasDifference = (exp) => !!exp && Array.isArray(exp.arms) && exp.arms.slice(1).some((a) => a && a.changes && Object.keys(a.changes).length > 0);

/** The experiment a page serves now: the first one that is running, has 2+ arms with weight and changes something. */
export function runningExperiment(experiments) {
  return (Array.isArray(experiments) ? experiments : []).find((e) => e && e.status === 'running' && Array.isArray(e.arms) && e.arms.filter((a) => a && a.weight > 0).length >= 2 && hasDifference(e)) || null;
}

/** What the browser receives with the page: ids and weights only (no labels, no words). */
export function publicExperiment(exp) {
  return exp ? { id: exp.id, arms: exp.arms.map((a) => ({ id: a.id, weight: a.weight })) } : null;
}

/** The changes for one arm of a running experiment; null for the control, an unknown arm or an experiment that is not running. */
export function armChanges(experiments, experimentId, armId) {
  const exp = runningExperiment(experiments);
  if (!exp || exp.id !== experimentId) return null;
  const idx = exp.arms.findIndex((a) => a.id === armId);
  if (idx < 1) return null;
  const changes = exp.arms[idx].changes;
  return changes && Object.keys(changes).length ? changes : null;
}
