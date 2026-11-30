// src/lib/studioControls.js
// Helper to integrate the dynamic control engine into existing studios.
// Renders model-specific advanced controls into a container.

import { ControlGenerator } from './controls/ControlGenerator.js';
import { ValidatedState } from './controls/ValidatedState.js';
import { buildApiPayload } from './controls/payload.js';

/**
 * Video settings the Video Studio shows in its Advanced panel besides seed and negative prompt (see the live-catalog
 * patch at the end of src/lib/models.js). They are sent through the request's `extraParams`. The panel only draws
 * the settings a model's own `inputs` list, so a model never sends one it does not declare.
 */
export const ADVANCED_EXTRA_KEYS = Object.freeze([
  'generate_audio', 'camera_fixed', 'sound', 'shot_type', 'mode', 'style', 'thinking', 'multi_clip',
]);

/** The advanced-panel values that go through `extraParams` (empty when the panel was never opened). */
export function pickAdvancedExtras(payload = {}) {
  const out = {};
  for (const key of ADVANCED_EXTRA_KEYS) {
    const v = payload[key];
    if (v !== undefined && v !== null && v !== '') out[key] = v;
  }
  return out;
}

/** Fields the studio fills itself in video-to-video mode (media, prompt, hidden switches): never drawn as settings. */
const V2V_STUDIO_KEYS = new Set([
  'video_url', 'image_url', 'prompt', 'thumbnail_url', 'webhook_url', 'native_audio', 'last_image_url', 'sheet_url',
  'reference_images', 'reference_videos', 'reference_audios', 'images_list', 'videos_list', 'audios_list', 'audio_url',
]);

/** True for a video-to-video model input the Advanced panel should draw as a setting. */
export function isV2VSetting(key, schema) {
  if (V2V_STUDIO_KEYS.has(key)) return false;
  // Media pickers (type video / image / audio, or a media field) are the studio's, not settings.
  if (schema && ['video', 'image', 'image[]', 'audio'].includes(schema.type)) return false;
  if (schema && schema.field && ['video', 'image', 'audio', 'audios_list'].includes(schema.field)) return false;
  return true;
}

/**
 * The Advanced-panel values to send with a video-to-video request: only this model's own settings, so a value left over
 * from another model never goes out.
 */
export function pickV2VSettings(payload = {}, inputs = {}) {
  const out = {};
  for (const [key, value] of Object.entries(payload || {})) {
    if (key === 'model' || !inputs || !Object.prototype.hasOwnProperty.call(inputs, key)) continue;
    if (!isV2VSetting(key, inputs[key])) continue;
    if (value === undefined || value === null || value === '') continue;
    out[key] = value;
  }
  return out;
}

export function createAdvancedControls({ model, state, container, extraInputs = {}, onChange, exclude = new Set() }) {
  if (!model) return;
  const generator = new ControlGenerator();
  const panelState = new ValidatedState(model.id);

  // `exclude` names model inputs the studio owns (drawn by its own UI or set from its own state): don't render them
  // here either, only strip them from the payload. Inputs the studio passes in `extraInputs` are its own on purpose,
  // so they still render even when excluded from the payload.
  let patchedModel = null;
  let rendered = null;

  const seedDefaults = (inputs) => {
    for (const [key, schema] of Object.entries(inputs || {})) {
      if (schema.default !== undefined && !(key in panelState.values)) panelState.setValue(key, schema.default);
    }
  };

  /** Is a value carried over from the previous model still one this model's setting allows? */
  const stillValid = (schema, value) => {
    if (value === undefined || value === null) return false;
    if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum.some((o) => String(o) === String(value));
    if (typeof value === 'number') {
      if (schema.minValue != null && value < schema.minValue) return false;
      if (schema.maxValue != null && value > schema.maxValue) return false;
    }
    return true;
  };

  const draw = (m) => {
    // Patched model with extra studio-specific inputs
    patchedModel = { ...m, inputs: { ...m.inputs, ...extraInputs } };
    const renderInputs = {};
    for (const [key, schema] of Object.entries(m.inputs || {})) {
      if (!exclude.has(key)) renderInputs[key] = schema;
    }
    const renderModel = { ...m, inputs: { ...renderInputs, ...extraInputs } };
    rendered = generator.renderInto(renderModel, panelState, container, {
      onChange: (key, value) => {
        onChange?.(key, value);
      },
    });
  };

  seedDefaults(model.inputs);
  draw(model);

  return {
    state: panelState,
    /**
     * Switch to another model: draw its settings, send its settings, keep the values that still apply (a seed, a
     * negative prompt) and drop the rest. (The engine's own update only hid or showed controls already drawn for the
     * first model, so a studio that built the panel once never showed the next model's settings.)
     */
    update(newModel) {
      if (!newModel) return;
      const nextInputs = { ...newModel.inputs, ...extraInputs };
      for (const key of Object.keys(panelState.values)) {
        const schema = nextInputs[key];
        if (!schema || !stillValid(schema, panelState.values[key])) {
          delete panelState.values[key];
          panelState.dirty.delete(key);
        }
      }
      seedDefaults(nextInputs);
      rendered?.destroy?.();
      draw(newModel);
    },
    destroy() {
      rendered?.destroy?.();
    },
    getPayload(extra = {}) {
      const payload = buildApiPayload(panelState, patchedModel, exclude);
      return { ...payload, ...extra };
    },
    validate() {
      return panelState.validate(patchedModel);
    },
    getValue(key) {
      return panelState.getValue(key);
    },
    setValue(key, value) {
      panelState.setValue(key, value);
    },
  };
}
