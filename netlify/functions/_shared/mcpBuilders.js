// Prompt builders and option lists from the studios, for the MCP: Cinema's camera/lens prompt, the image and video quick starters and
// enhancer tags, Animate's default motion prompts, and Effects' parameter rules. All pure and free; they use the app's own modules
// (src/lib/promptUtils.js, animate.js, effectParamValidator.js), so the MCP cannot drift from the studios.
import { buildNanoBananaPrompt, CAMERA_MAP, LENS_MAP, FOCAL_PERSPECTIVE, APERTURE_EFFECT, ENHANCE_TAGS, QUICK_PROMPTS, VIDEO_QUICK_PROMPTS } from '../../../src/lib/promptUtils.js';
import { DEFAULT_PROMPTS, SOURCE_PROMPTS } from '../../../src/lib/animate.js';
import { EFFECT_PARAM_SCHEMA, validateEffectParams } from '../../../src/lib/effectParamValidator.js';

export const BUILDER_ACTIONS = { cinema_options: 'read', cinema_prompt: 'read', enhancers: 'read', animate_prompts: 'read', effect_params: 'read', effect_validate: 'read' };
const reply = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const err = (statusCode, message) => reply(statusCode, { error: { message } });
const pick = (v, list) => (typeof v === 'string' && list.includes(v) ? v : null);

export function createBuildersStudio() {
  return async function buildersStudio(body, who) {
    if (!who?.userId || who.userId === 'byok') return err(401, 'This needs a signed-in SmartVid MCP key.');
    const action = String(body?.action || '');
    if (!Object.hasOwn(BUILDER_ACTIONS, action)) return err(400, 'Unknown action.');
    if (action === 'cinema_options') {
      return reply(200, { cameras: Object.keys(CAMERA_MAP), lenses: Object.keys(LENS_MAP), focal_lengths_mm: Object.keys(FOCAL_PERSPECTIVE), apertures: Object.keys(APERTURE_EFFECT) });
    }
    if (action === 'cinema_prompt') {
      const prompt = typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 4000) : '';
      if (!prompt) return err(400, 'Give the scene to describe.');
      const camera = pick(body?.camera, Object.keys(CAMERA_MAP)); const lens = pick(body?.lens, Object.keys(LENS_MAP));
      const focal = pick(String(body?.focal_length ?? ''), Object.keys(FOCAL_PERSPECTIVE)); const aperture = pick(body?.aperture, Object.keys(APERTURE_EFFECT));
      if (!camera || !lens || !focal || !aperture) return err(400, 'Pick a camera, lens, focal length and aperture from cinema_options.');
      return reply(200, { prompt: buildNanoBananaPrompt(prompt, camera, lens, focal, aperture) });
    }
    if (action === 'enhancers') return reply(200, { enhance_tags: ENHANCE_TAGS, image_starters: QUICK_PROMPTS, video_starters: VIDEO_QUICK_PROMPTS });
    if (action === 'animate_prompts') return reply(200, { defaults: DEFAULT_PROMPTS, by_source: SOURCE_PROMPTS });
    if (action === 'effect_params') {
      return reply(200, { fields: Object.fromEntries(Object.entries(EFFECT_PARAM_SCHEMA).map(([k, r]) => [k, { type: r.type, required: !!r.required, min: r.min, max: r.max, maxLength: r.maxLength, enum: r.enum, default: r.default, description: r.description }])) });
    }
    const params = body?.params && typeof body.params === 'object' && !Array.isArray(body.params) ? body.params : null;
    if (!params) return err(400, 'Give the effect parameters as an object.');
    try {
      const out = validateEffectParams(params);
      return reply(200, { valid: out.valid, errors: out.errors, sanitized: out.sanitized });
    } catch {
      return reply(200, { valid: false, errors: [{ message: 'These parameters could not be checked.' }], sanitized: null });
    }
  };
}
