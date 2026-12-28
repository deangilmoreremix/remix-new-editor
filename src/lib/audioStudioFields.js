// Audio Studio: which "delivery" controls a model really supports (pure, unit-testable).
// Tone, Emotion and Pitch used to be shown for every model but were never sent anywhere.
// They now appear only for a model whose input schema has the matching field, and are
// then sent; otherwise the studio shows DELIVERY_HINT instead of a control that does nothing.

export const modelHasField = (model, name) => Boolean(model?.inputs) && Object.prototype.hasOwnProperty.call(model.inputs, name);

/** Whether the studio shows (and requires) its prompt box for this model. */
export const takesPrompt = (model) => model?.hasPrompt !== false
  && (!model?.inputs || Object.keys(model.inputs).length === 0 || modelHasField(model, 'prompt'));

export const DELIVERY_HINT = 'Tone, emotion and pitch aren\'t supported by this model. Describe the delivery in your prompt instead (for example: "in a warm, slow, cheerful voice").';

/** Request fields for the delivery controls, only for fields this model's schema has. */
export function deliveryParams(model, { tone, emotion, pitch } = {}) {
  const out = {};
  if (modelHasField(model, 'tone') && tone && tone !== 'neutral') out.tone = tone;
  if (modelHasField(model, 'emotion') && emotion && emotion !== 'none') out.emotion = emotion;
  if (modelHasField(model, 'pitch') && pitch !== undefined) out.pitch = pitch;
  return out;
}

/**
 * Schema fields the studio draws with its own controls (so the generic schema renderer skips them).
 * `speed` is hardcoded only for speech (tts) models: a model like elevenlabs-tts-turbo-2-5 has no
 * `type` but its own `speed` field, which must render and be sent like any other schema field.
 */
export function hardcodedAudioKeys(model) {
  const keys = ['prompt', 'style', 'duration', 'voice', 'tone', 'emotion', 'pitch'];
  if (model?.type === 'tts') keys.push('speed');
  // A model with its own duration range (MMAudio: 1-30s) draws that instead of the 15-120s buttons.
  return hasDurationRange(model) ? keys.filter((key) => key !== 'duration') : keys;
}

export const hasDurationRange = (model) => model?.inputs?.duration?.maxValue !== undefined;

const isBlank = (value) => value === undefined || value === null || (Array.isArray(value) ? value.length === 0 : String(value).trim() === '');

/** A message naming the documented required fields that are empty or malformed, or ''. */
export function missingRequired(model, values) {
  const required = [...(model.required || (takesPrompt(model) ? ['prompt'] : []))];
  // Mashup with vocals: the prompt is the lyrics, and a style is needed too.
  if (model.id === 'suno-generate-mashup' && values.instrumental === false) required.push('prompt', 'style');
  const missing = [];
  const invalid = [];
  for (const key of required) {
    // The studio always supplies a voice for MiniMax speech.
    if (key === 'voice_id' && !model.inputs) continue;
    const schema = model.inputs?.[key] || {};
    const value = isBlank(values[key]) ? schema.default : values[key];
    const title = schema.title || key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
    const rowFields = schema.items?.required || [];
    if (isBlank(value) || (Array.isArray(value) && value.some((row) => rowFields.some((name) => isBlank(row?.[name]))))) {
      if (key === 'prompt') return 'Please enter a prompt for this model.';
      missing.push(title);
    }
  }
  for (const [key, schema] of Object.entries(model.inputs || {})) {
    const value = values[key];
    if (isBlank(value)) continue;
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) invalid.push(`${schema.title} ${schema.patternHint}.`);
  }
  // MuAPI: minimax-music lyrics are 10-3000 characters.
  if (model.id.startsWith('minimax-music') && !isBlank(values.lyrics)) {
    const length = values.lyrics.trim().length;
    if (length < 10 || length > 3000) invalid.push('Lyrics need at least 10 and at most 3,000 characters.');
  }
  if (!isBlank(values.persona_id) && isBlank(values.prompt)) invalid.push('Add lyrics for your cloned voice to sing.');
  if (missing.length) return `Please fill in: ${missing.join(', ')}.`;
  return invalid[0] || '';
}
