/**
 * Map a studio's chosen duration / resolution / aspect ratio onto what a video model declares, so
 * the choice is kept when the model accepts it and nothing the model would reject is sent.
 * A key is absent from the result when the model has no such input.
 */
export function videoSettings(model, { duration, resolution, aspect_ratio } = {}) {
  const inputs = model?.inputs || {};
  const out = {};

  const dur = inputs.duration;
  const seconds = Number(duration);
  if (dur?.enum) {
    out.duration = dur.enum.find((d) => Number(d) === seconds) ?? dur.default ?? dur.enum[0];
  } else if (dur) {
    const min = dur.minValue ?? dur.minimum ?? -Infinity;
    const max = dur.maxValue ?? dur.maximum ?? Infinity;
    let fitted = seconds ? Math.min(max, Math.max(min, seconds)) : (dur.default ?? 5);
    if (dur.step && Number.isFinite(min)) fitted = Math.min(max, min + Math.round((fitted - min) / dur.step) * dur.step);
    out.duration = fitted;
  }

  const pick = (schema, value) => {
    if (!schema?.enum) return undefined;
    const wanted = String(value || '').toLowerCase();
    return schema.enum.find((v) => String(v).toLowerCase() === wanted) ?? schema.default ?? schema.enum[0];
  };
  const res = pick(inputs.resolution, resolution);
  if (res !== undefined) out.resolution = res;
  const ar = pick(inputs.aspect_ratio, aspect_ratio);
  if (ar !== undefined) out.aspect_ratio = ar;
  return out;
}

const RULE_FIELDS = { durations: 'duration', resolutions: 'resolution', aspectRatios: 'aspect_ratio' };

/** The options a model's `commonParameterRules` still allow for the given settings. */
export function allowedByRules(model, values = {}) {
  const allowed = {};
  for (const rule of model?.commonParameterRules || []) {
    const applies = Object.entries(rule.when).every(([key, wanted]) => wanted.some((w) => String(w) === String(values[key])));
    if (applies) Object.assign(allowed, rule.options);
  }
  return allowed;
}

/** Bring a request body within those rules (e.g. Vidu Q2 with background music is 4 seconds). */
export function applyParameterRules(model, payload) {
  for (const [option, options] of Object.entries(allowedByRules(model, payload))) {
    const field = RULE_FIELDS[option];
    if (field && !options.some((o) => String(o) === String(payload[field]))) payload[field] = options[0];
  }
  return payload;
}
