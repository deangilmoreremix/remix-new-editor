// Which catalogue models AI Micro Drama can use, and what each one accepts. The pipeline animates one generated
// frame from a text prompt, so only image-to-video models that need nothing more qualify.
// The gateway's allowlist is generated from this same rule: node apps/microdrama/gateway/gen_models.mjs
// (copy of OpenHiggsBolt packages/studio/src/microdramaModels.js; keep the two identical).
export const DRAMA_DEFAULT_MODEL = "ltx-2-19b-image-to-video";
export const DRAMA_RATIOS = ["16:9", "9:16", "1:1"];

// Reference, two-frame, effect and motion-transfer models do not animate a single start frame.
const NOT_FRAME_ANIMATION = /reference|first-last|start-end|transition|keyframe|effects|act-two|motion-controls|flux-3-omni/;
const PIPELINE_INPUTS = ["prompt", "images_list", "image_url", "image_urls", "first_frame_url"];

function durationsOf(input) {
  if (!input) return [];
  if (input.enum) return input.enum.map(Number).filter(Number.isInteger);
  if (input.minValue && input.maxValue) {
    const out = [];
    for (let s = input.minValue; s <= input.maxValue; s += input.step || 1) out.push(s);
    return out;
  }
  return input.default ? [Number(input.default)] : [];
}

export function dramaSpec(model) {
  const inputs = model.inputs || {};
  if (NOT_FRAME_ANIMATION.test(model.id) || model.endImageRequired || model.videoField || inputs.name || !inputs.prompt) return null; // inputs.name: pick-an-effect models
  const needsMore = Object.entries(inputs).some(([name, input]) =>
    (input.required || model.required?.includes(name)) && !PIPELINE_INPUTS.includes(name) && input.default === undefined);
  if (needsMore) return null;
  const field = model.imageField || "image_url";
  const ratios = DRAMA_RATIOS.filter((r) => inputs.aspect_ratio?.enum?.includes(r));
  return {
    endpoint: model.endpoint || model.id,
    image_field: field,
    image_list: inputs[field]?.type === "array" || /(_list|_urls)$/.test(field),
    durations: durationsOf(inputs.duration),
    // A model with no matching choice takes its shape from the frame, which is drawn in the chosen ratio.
    aspects: ratios.length ? ratios : DRAMA_RATIOS,
    send_aspect: ratios.length > 0,
    // The cheap default is pinned to 720p rather than left to MuAPI's default.
    fixed: { ...model.fixedParameters, ...(model.id === DRAMA_DEFAULT_MODEL && { resolution: "720p" }) },
  };
}

export function dramaSpecs(models) {
  return Object.fromEntries(models.map((m) => [m.id, dramaSpec(m)]).filter(([, spec]) => spec));
}

/** The video picker's own entries, cut down to one usable image-to-video variant each. */
export function dramaPickerEntries(models, entries, entryByVariantId) {
  const specs = dramaSpecs(models);
  return entries.flatMap((entry) => {
    let variant = entry.variantsByMode.i2v;
    if (!variant || !specs[variant.model.id]) {
      const model = models.find((m) => specs[m.id] && entryByVariantId.get(m.id)?.id === entry.id);
      if (!model) return [];
      variant = { model, mode: "i2v" };
    }
    // A family named after a variant we cannot use would mislead: show the usable model's own name.
    const name = /text.to.video|reference/i.test(entry.name) ? variant.model.name : entry.name;
    return [{ ...entry, name, variantsByMode: { i2v: variant }, defaultVariant: variant }];
  });
}

/** Keeps the current value when the model supports it, else the closest one. */
export const fitLength = (durations, seconds) => (durations.length === 0 || durations.includes(seconds)
  ? seconds
  : durations.reduce((best, d) => (Math.abs(d - 5) < Math.abs(best - 5) ? d : best)));
export const fitRatio = (aspects, ratio) => (aspects.includes(ratio) ? ratio : aspects[0]);
