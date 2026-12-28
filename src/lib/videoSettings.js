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
    out.duration = seconds ? Math.min(max, Math.max(min, seconds)) : (dur.default ?? 5);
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
