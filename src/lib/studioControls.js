// src/lib/studioControls.js
// Helper to integrate the dynamic control engine into existing studios.
// Renders model-specific advanced controls into a container.

import { ControlGenerator } from './controls/ControlGenerator.js';
import { ValidatedState } from './controls/ValidatedState.js';
import { buildApiPayload } from './controls/payload.js';

export function createAdvancedControls({ model, state, container, extraInputs = {}, onChange, exclude = new Set() }) {
  if (!model) return;
  const generator = new ControlGenerator();
  // Studio inputs the user has changed survive a model switch; model settings don't.
  const studioValues = {};
  let modelId, patchedModel, panelState, rendered;

  const build = (nextModel) => {
    modelId = nextModel?.id;
    const modelInputs = nextModel?.inputs || {};

    // Seed defaults from model inputs
    panelState = new ValidatedState(modelId);
    for (const [key, schema] of Object.entries(modelInputs)) {
      if (schema.default !== undefined) {
        panelState.setValue(key, schema.default);
      }
    }
    for (const [key, value] of Object.entries(studioValues)) {
      panelState.setValue(key, value);
    }

    // Patched model with extra studio-specific inputs
    patchedModel = { ...nextModel, inputs: { ...modelInputs, ...extraInputs } };

    // `exclude` names model inputs the studio owns (drawn by its own UI or set
    // from its own state): don't render them here either, only strip them from
    // the payload. Inputs the studio passes in `extraInputs` are its own on
    // purpose, so they still render even when excluded from the payload.
    const renderInputs = {};
    for (const [key, schema] of Object.entries(modelInputs)) {
      if (!exclude.has(key)) renderInputs[key] = schema;
    }
    const renderModel = { ...nextModel, inputs: { ...renderInputs, ...extraInputs } };

    rendered = generator.renderInto(renderModel, panelState, container, {
      onChange: (key, value) => {
        if (key in extraInputs) studioValues[key] = value;
        onChange?.(key, value);
      },
    });
  };

  build(model);

  return {
    get state() {
      return panelState;
    },
    /** Rebuilds for a different model; the same model only re-checks visibility. */
    update(newModel) {
      if (newModel?.id === modelId) {
        if (newModel) rendered.update(newModel);
        return;
      }
      rendered.destroy();
      build(newModel);
    },
    destroy() {
      rendered.destroy();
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
