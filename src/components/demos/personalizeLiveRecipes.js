// personalizeLiveRecipes.js
//
// Pure logic for the "Try personalization" live preview: sanitise what the
// visitor types, turn it into a token profile, and resolve a demo's overlay
// recipe into ready-to-render text boxes. No DOM, no network, no paid APIs.
//
// Token syntax and resolution are the app's own (tokenSchema + overlayRender),
// so what the visitor sees here matches what the real Personalizer produces.

import { buildVariables } from '../personalize/tokenSchema.js';
import { resolveOverlayText } from '../../lib/editor/addons/overlayRender.js';

export const MAX_FIELD_LENGTH = 40;

export const FIELD_KEYS = ['firstName', 'company', 'title', 'painPoint'];

export const SAMPLE_INPUTS = Object.freeze({
  firstName: 'Alex',
  company: 'Acme Co',
  title: 'Founder',
  painPoint: 'Cut your editing time in half',
});

/**
 * Strip control characters and angle brackets, collapse whitespace, cap length.
 * Text is rendered through React (escaped) anyway; this keeps the preview tidy
 * and stops markup-looking strings from reaching any other consumer.
 */
export function sanitizeField(value, max = MAX_FIELD_LENGTH) {
  return String(value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
}

export function sanitizeInputs(input = {}) {
  const out = {};
  for (const key of FIELD_KEYS) out[key] = sanitizeField(input[key]);
  return out;
}

/** Profile shape the token engine expects: `{ variables }`. */
export function buildLiveProfile(input = {}) {
  const clean = sanitizeInputs(input);
  const seed = {};
  for (const key of FIELD_KEYS) if (clean[key]) seed[key] = clean[key];
  return { variables: buildVariables({ variables: seed }, seed) };
}

/** Recipe used by any demo that has no hand-written one. */
export const DEFAULT_RECIPE = Object.freeze({
  boxes: [
    { id: 'greeting', kind: 'lower-third', position: 'bottom-left', text: 'Hi {{d firstName "there"}}, this one is for you' },
    { id: 'badge', kind: 'badge', position: 'top-right', text: '{{up company}}', requires: 'company' },
    { id: 'cta', kind: 'cta', position: 'bottom-right', text: '{{painPoint}}', requires: 'painPoint' },
  ],
});

/**
 * Resolve a recipe against the visitor's inputs.
 * Boxes with `requires` are dropped while that field is empty, and any box
 * whose text still contains an unresolved `{{token}}` is dropped too, so a raw
 * token never leaks onto the video.
 *
 * @returns {{id:string,kind:string,position:string,text:string}[]}
 */
export function resolveRecipe(recipe, input = {}) {
  const profile = buildLiveProfile(input);
  const boxes = (recipe && Array.isArray(recipe.boxes) ? recipe.boxes : DEFAULT_RECIPE.boxes);
  const out = [];
  for (const box of boxes) {
    if (box.requires && !profile.variables[box.requires]) continue;
    const text = resolveOverlayText(box.text, profile).trim();
    if (!text || /\{\{.*\}\}/.test(text)) continue;
    out.push({ id: box.id, kind: box.kind || 'lower-third', position: box.position || 'bottom-left', text });
  }
  return out;
}
