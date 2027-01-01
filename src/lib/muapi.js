import { normalizeSeedanceLiteDuration } from './animate.js';
import { getModelById, getVideoModelById, getI2IModelById, getI2VModelById, getV2VModelById, getLipSyncModelById, getAudioModelById, getVideoToolById, getAvatarModelById, getTextModelById, getTrainingModelById, i2vModels } from './models.js';
import { applyParameterRules } from './videoSettings.js';
import { getRecastModelById, getMotionControlModelById } from './motionModels.js';
import { apiKeyManager } from './apiKeyManager.js';
import { uploadFileToStorage } from './supabase.js';
import { validateMuAPIUpload, uploadImageToMuAPI, uploadVideoToMuAPI, uploadFileToMuapi } from './muapiUpload.js';
import { analytics } from './analytics.js';
import { rateLimiter } from './services/RateLimiter.js';
import { getVideoToolOptionDefinitions } from './videoToolCapabilities.js';
import { getExtendedModel } from './modelInputExtensions.js';
import {
  validateEffectParams,
  validateEffectName,
  validateResolution,
  validateQuality,
  EFFECT_PARAM_SCHEMA,
  EffectParamError,
} from './effectParamValidator.js';

/**
 * The effect-param schema, widened with the aspect ratios, resolutions and
 * durations a model itself declares (e.g. Seedance 2.5's `adaptive`, still models' `2k`),
 * so settings the studios offer for that model aren't rejected before submit.
 */
function schemaForModel(modelInfo) {
  const widen = (rule, extra) => (extra?.length
    ? { ...rule, values: [...new Set([...rule.values, ...extra.map(String)])] }
    : rule);
  const ratios = modelInfo?.inputs?.aspect_ratio?.enum;
  const resolutions = modelInfo?.inputs?.resolution?.enum;
  const formats = modelInfo?.inputs?.output_format?.enum;
  // Duration bounds the model declares (a range, or an enum of seconds).
  const dur = modelInfo?.inputs?.duration;
  const declared = Array.isArray(dur?.enum)
    ? dur.enum.map(Number).filter((n) => Number.isFinite(n))
    : [dur?.minValue ?? dur?.minimum, dur?.maxValue ?? dur?.maximum].filter((n) => Number.isFinite(n));
  if (!ratios?.length && !resolutions?.length && !formats?.length && !declared.length) return EFFECT_PARAM_SCHEMA;
  const base = EFFECT_PARAM_SCHEMA.duration;
  return {
    ...EFFECT_PARAM_SCHEMA,
    aspect_ratio: widen(EFFECT_PARAM_SCHEMA.aspect_ratio, ratios),
    resolution: widen(EFFECT_PARAM_SCHEMA.resolution, resolutions),
    output_format: widen(EFFECT_PARAM_SCHEMA.output_format, formats),
    duration: declared.length
      ? { ...base, min: Math.min(base.min, ...declared), max: Math.max(base.max, ...declared) }
      : base,
  };
}

// Second images some edit tools take next to the source: the outfit (Change
// Dress), a mask (Remove Object), a logo (Add Watermark). Those models list no
// such input, so they are forwarded by name whenever a studio provides them.
// (The new face of Face Swap goes through the model's `swapField` instead.)
const AUX_IMAGE_PARAMS = ['mask_image_url', 'garment_image_url', 'watermark_image_url'];

async function acquireRateLimitToken() {
    try {
        await rateLimiter.acquire(1, 10000);
    } catch (e) {
        const err = new Error('Rate limit exceeded. Please wait a moment and try again.');
        err.status = 429;
        err.code = 'rate_limited';
        throw err;
    }
}

// Authoritative allowlist for generate_wan_ai_effects `name` values.
// Built from the live API schema enums in i2vModels (ai-video-effects: 64, motion-controls: 47, vfx: 9).
// Kept in sync with models.js — no hand-curated drift.
const WAN_EFFECT_MODEL_IDS = ['ai-video-effects', 'motion-controls', 'vfx'];
const ALLOWED_WAN_EFFECT_NAMES = new Set(
  i2vModels
    .filter(m => WAN_EFFECT_MODEL_IDS.includes(m.id))
    .flatMap(m => m.inputs.name.enum)
);

function normalizeEffectName(name) {
  if (typeof name !== 'string') return name;
  return name.trim().replace(/\s+/g, ' ');
}

// --- Output Integrity ---

const STATIC_OUTPUT_PATTERNS = [
  '/muapi/homepage/',
  '/muapi/demo/',
  '/muapi/sandbox/',
  '/webassets/videomodels/',
  '/webassets/',
  '/placeholder/',
  '/sample/',
  '/static/demo/',
];

const DEFAULT_MINIMAX_VOICE = 'Friendly_Person';

class OutputIntegrityError extends Error {
  constructor(reason, url) {
    super(`Output integrity check failed: ${reason}`);
    this.name = 'OutputIntegrityError';
    this.url = url;
    this.reason = reason;
  }
}

function extractOutputUrls(result) {
  const urls = [];
  if (Array.isArray(result.outputs)) urls.push(...result.outputs);
  else if (typeof result.outputs === 'string') urls.push(result.outputs);
  if (Array.isArray(result.images)) urls.push(...result.images);
  if (result.url) urls.push(result.url);
  if (result.output?.url) urls.push(result.output.url);
  if (result.video?.url) urls.push(result.video.url);
  if (result.audio?.url) urls.push(result.audio.url);
  return urls.filter(Boolean);
}

function checkOutputIntegrity(result) {
  const urls = extractOutputUrls(result);
  for (const url of urls) {
    if (!url) continue;
    const lower = url.toLowerCase();
    const matched = STATIC_OUTPUT_PATTERNS.find(pattern => lower.includes(pattern));
    if (matched) {
      throw new OutputIntegrityError(`Static/demo URL detected: ${matched}`, url);
    }
  }
}

/**
 * Settings an app passes explicitly (`params.extraParams`) for a model whose bundled schema does not
 * list them (e.g. Video Background Remover's background colour). They only fill keys the client has not
 * already set, and only plain string / number / boolean values under simple names, so they can never
 * replace a validated field or smuggle in nested data.
 */
function mergeExtraParams(finalPayload, extra) {
    if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return finalPayload;
    for (const [key, value] of Object.entries(extra)) {
        if (key in finalPayload || value === undefined || value === null || value === '') continue;
        if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key)) continue;
        if (['string', 'number', 'boolean'].includes(typeof value)) finalPayload[key] = value;
    }
    return finalPayload;
}

/**
 * Copy every input the chosen model declares (its `inputs` schema) that the caller supplied and the
 * payload does not carry yet. Only declared keys. A declared `model` input is the provider's own
 * version (e.g. Topaz "Bloom 2"), never our catalog id, so it takes the schema default.
 */
function forwardDeclaredInputs(payload, modelInfo, params) {
    for (const [rawKey, schema] of Object.entries(modelInfo?.inputs || {})) {
        const key = rawKey.trim();
        if (key === 'model') {
            const version = schema.enum?.includes(params.modelVersion) ? params.modelVersion : (schema.default ?? schema.enum?.[0]);
            if (version !== undefined) payload.model = version;
            continue;
        }
        if (payload[key] !== undefined || key === 'thumbnail_url' || key === 'webhook_url') continue;
        let value = params[key];
        if (value === undefined || value === null || value === '') continue;
        // -1 means "random seed": leave it out, as the explicit handlers do.
        if (key === 'seed' && Number(value) === -1) continue;
        if (schema.type === 'array') {
            if (!Array.isArray(value)) value = [value];
            value = value.filter((item) => item !== undefined && item !== null && item !== '');
            if (!value.length) continue;
        }
        payload[key] = value;
    }
    return payload;
}

export class MuapiClient {
    constructor() {
        const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
        if (!supabaseUrl) {
            this.proxyUrl = '/functions/v1/muapi-proxy';
        } else {
            this.proxyUrl = `${supabaseUrl}/functions/v1/muapi-proxy`;
        }
        const muapiUrl = import.meta.env.VITE_MUAPI_URL;
        if (!muapiUrl) {
            console.warn('VITE_MUAPI_URL is not configured. Falling back to default muAPI URL.');
            this.muapiBaseUrl = 'https://api.muapi.ai/api/v1';
        } else {
            this.muapiBaseUrl = `${muapiUrl}/api/v1`;
        }
        this.activeControllers = new Map();
        this.apiKeyManager = apiKeyManager;
    }

    getKey() {
        return this.apiKeyManager.getKey();
    }

    _requireMuapiKey() {
        if (!this.apiKeyManager.hasMuapiKey()) {
            throw new Error('Muapi API key not configured. Add your key in Settings.');
        }
    }

    _getMuapiHeaders() {
        const key = this.apiKeyManager.getMuapiKey();
        if (key) {
            return { 'Content-Type': 'application/json', 'x-api-key': key };
        }
        return { 'Content-Type': 'application/json' };
    }

    /**
     * MuAPI credit balance for the user's own key (upstream shows this in its
     * shell). Returns a number, or null when no key is set or it can't be read.
     */
    async getBalance(signal) {
        if (!this.apiKeyManager.getMuapiKey()) return null;
        const response = await fetch(this.proxyUrl, {
            method: 'POST',
            headers: this._getMuapiHeaders(),
            body: JSON.stringify({ endpoint: 'account/balance', params: {}, generationType: 'list', studioType: 'image' }),
            signal,
        });
        if (!response.ok) return null;
        const data = await response.json();
        const balance = Number(data?.balance ?? data?.data?.balance);
        return Number.isFinite(balance) ? balance : null;
    }

    /**
     * Probes the stored key with the (free) balance call and says what happened:
     * { status: 'valid', balance } | { status: 'invalid' } (401/403) | { status: 'unknown' } (network, server, odd reply)
     * | { status: 'missing' }. Used by the onboarding "Test" so a typo is caught before the first generation.
     */
    async checkKey(signal) {
        if (!this.apiKeyManager.getMuapiKey()) return { status: 'missing' };
        try {
            const response = await fetch(this.proxyUrl, {
                method: 'POST',
                headers: this._getMuapiHeaders(),
                body: JSON.stringify({ endpoint: 'account/balance', params: {}, generationType: 'list', studioType: 'image' }),
                signal,
            });
            if (response.status === 401 || response.status === 403) return { status: 'invalid' };
            if (!response.ok) return { status: 'unknown' };
            const data = await response.json();
            const balance = Number(data?.balance ?? data?.data?.balance);
            return Number.isFinite(balance) ? { status: 'valid', balance } : { status: 'unknown' };
        } catch {
            return { status: 'unknown' };
        }
    }

    // ─── Calls ported from upstream Open-Generative-AI's muapi.js ────────────
    // All go through the same edge proxy as every other generate call, so the
    // user's key never leaves the proxy header path.

    /** POST a job, report its request id, and poll to completion. */
    async _submitAndPoll(endpoint, payload, params = {}, signal, { generationType = 'video', studioType = 'video', maxAttempts = 900, interval = 2000 } = {}) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const response = await fetch(this.proxyUrl, {
            method: 'POST',
            headers: this._getMuapiHeaders(),
            body: JSON.stringify({ endpoint, params: payload, generationType, studioType }),
            signal: effectiveSignal,
        });
        if (!response.ok) {
            const errText = await response.text();
            throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
        }
        const submitData = await response.json();
        this.validateResponse(submitData, 'submit');
        const requestId = submitData.request_id || submitData.id;
        if (requestId) params?.onRequestId?.(requestId);
        if (!requestId) {
            const url = submitData.outputs?.[0] || submitData.url || submitData.output?.url;
            return { ...submitData, url };
        }
        const result = await this.pollForResult(requestId, maxAttempts, interval, effectiveSignal);
        const url = result.outputs?.[0] || result.url || result.output?.url;
        return { ...result, id: result.id || requestId, request_id: requestId, url };
    }

    /**
     * Public wrapper around _submitAndPoll for callers that build their own payload.
     * opts: { signal, onRequestId, generationType, studioType, maxAttempts, interval }
     */
    submitAndPoll(endpoint, payload, opts = {}) {
        const { signal, onRequestId, ...pollOpts } = opts;
        return this._submitAndPoll(endpoint, payload, { onRequestId }, signal, pollOpts);
    }

    /** Vibe Motion: generate a motion-graphics clip from a prompt. */
    async runMotionGraphics(params, signal) {
        if (!params?.prompt?.trim()) throw new Error('Describe the motion graphic you want first.');
        return this._submitAndPoll('motion-graphics', {
            prompt: params.prompt,
            aspect_ratio: params.aspect_ratio || '16:9',
            duration_seconds: params.duration_seconds || 6,
        }, params, signal, { studioType: 'effects' });
    }

    /** Recast: drive a character image with the motion in a video (upstream processRecast). */
    async processRecast(params, signal) {
        const model = getRecastModelById(params?.model);
        const endpoint = model?.endpoint || params?.model;
        if (!endpoint) throw new Error('Pick a recast model first.');
        if (!params.video_url) throw new Error('Please upload a motion video first.');
        if (!params.image_url) throw new Error('Please upload a character image first.');
        const payload = { [model?.videoField || 'video_url']: params.video_url };
        if (model?.imageField && params.image_url) payload[model.imageField] = params.image_url;
        if (model?.hasPrompt && params.prompt) payload.prompt = params.prompt;
        if (params.aspect_ratio) payload.aspect_ratio = params.aspect_ratio;
        if (params.character_orientation) payload.character_orientation = params.character_orientation;
        return this._submitAndPoll(endpoint, payload, params, signal, { studioType: 'video' });
    }

    /** Motion Control: rebuild a performance video with new characters/assets (upstream processMotionControl). */
    async processMotionControl(params, signal) {
        const model = getMotionControlModelById(params?.model);
        if (!params?.video_url) throw new Error('Please upload a motion video first.');
        const images = (Array.isArray(params.images_list) ? params.images_list : params.image_url ? [params.image_url] : []).filter(Boolean);
        if (!images.length) throw new Error('Please add at least one character image.');
        const mode = params.mode || 'motion_transfer';
        const base = mode === 'objects_swap'
            ? 'Keep the rest of the scene as filmed, swap the characters, products, or clothes with the reference images.'
            : 'Extract motion from the reference video and rebuild the scene with the new characters and assets, preserving the original motion, choreography, and camera movements.';
        const user = String(params.prompt || '').trim();
        const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
        const payload = {
            video_url: params.video_url,
            images_list: images.slice(0, model.maxImages),
            aspect_ratio: params.aspect_ratio || model.defaultAspectRatio,
            duration: clamp(Number(params.duration) || model.defaultDuration, model.minDuration, model.maxDuration),
            generate_audio: !!params.generate_audio,
            prompt: user ? `${base} ${user}` : base,
        };
        if (model.supportsQuality) payload.quality = params.quality === 'basic' ? 'basic' : 'high';
        if (model.supportsBitrate) payload.high_bitrate = !!params.high_bitrate;
        if (model.supportsSeed && params.seed !== undefined && params.seed !== null && Number(params.seed) !== -1) payload.seed = Number(params.seed);
        return this._submitAndPoll(model.endpoint, payload, params, signal, { studioType: 'video' });
    }

    /** Vibe Motion: edit an earlier motion-graphics generation (needs its request id). */
    async runMotionGraphicsEdit(params, signal) {
        if (!params?.request_id) throw new Error('Pick the generation you want to edit.');
        if (!params?.edit_prompt?.trim()) throw new Error('Describe the change you want to make.');
        return this._submitAndPoll('motion-graphics-edit', {
            request_id: params.request_id,
            edit_prompt: params.edit_prompt,
            aspect_ratio: params.aspect_ratio || '16:9',
            duration_seconds: params.duration_seconds || 6,
        }, params, signal, { studioType: 'effects' });
    }

    /** Marketing: product + avatar + reference ad video (Seedance 2 omni-reference). */
    async generateMarketingStudioAd(params, signal) {
        const endpoint = params.resolution === '1080p' ? 'sd-2-vip-omni-reference-1080p' : 'seedance-2-vip-omni-reference';
        return this._submitAndPoll(endpoint, {
            prompt: params.prompt,
            aspect_ratio: params.aspect_ratio || '16:9',
            duration: params.duration || 5,
            images_list: params.images_list || [],
            video_files: params.video_files || [],
        }, params, signal, { studioType: 'commercial' });
    }

    /** Call a MuAPI route through the proxy and return its JSON (no polling). */
    async _proxyRequest(endpoint, { params = {}, generationType = 'list', apiMethod, studioType = 'social' } = {}, signal) {
        this._requireMuapiKey();
        const body = { endpoint, params, generationType, studioType };
        if (apiMethod) body.apiMethod = apiMethod;
        const response = await fetch(this.proxyUrl, {
            method: 'POST',
            headers: this._getMuapiHeaders(),
            body: JSON.stringify(body),
            signal,
        });
        if (!response.ok) {
            const errText = await response.text();
            throw new Error(`Request failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
        }
        return response.json();
    }

    /** Server-side generation history, one page at a time. */
    async getHistory({ cursor, limit = 50 } = {}, signal) {
        const query = [];
        if (cursor) query.push(`cursor=${encodeURIComponent(cursor)}`);
        if (limit) query.push(`limit=${encodeURIComponent(String(limit))}`);
        return this._proxyRequest(`history${query.length ? `?${query.join('&')}` : ''}`, { generationType: 'list' }, signal);
    }

    /** Remove a generation's stored media on the server. */
    async deleteMedia(requestId, signal) {
        if (!requestId) throw new Error('A request id is required to delete media.');
        return this._proxyRequest(`predictions/${encodeURIComponent(requestId)}/media`, { generationType: 'list', apiMethod: 'DELETE' }, signal);
    }

    /** Price a task before running it. Returns the raw cost payload. */
    async calculateDynamicCost(taskName, payload, signal) {
        return this._proxyRequest('app/calculate_dynamic_cost', { params: { task_name: taskName, payload }, generationType: 'social' }, signal);
    }

    /** Price a video-to-video run. `params.model` is a catalog id; the rest is the job payload. */
    async estimateV2VCost(params, signal) {
        const { model, signal: _s, onRequestId: _o, ...payload } = params || {};
        const endpoint = (getModelById(model)?.endpoint || model || '').toLowerCase();
        if (!endpoint) throw new Error('A video-to-video model is required to estimate cost.');
        return this._proxyRequest(`models/${endpoint}/estimate-cost`, { params: payload, generationType: 'social' }, signal);
    }

    /** Apps: tell MuAPI which template app the user wants (proxy routes this outside /api/v1). */
    async registerAppInterest(appName, signal) {
        if (!appName) throw new Error('An app name is required.');
        return this._proxyRequest('app/interest', { params: { app_name: appName }, generationType: 'social' }, signal);
    }

    async getAppInterests(signal) {
        return this._proxyRequest('app/interests', { generationType: 'list' }, signal);
    }

    async getModelSchema(modelId) {
        const url = `${this.muapiBaseUrl}/models/${encodeURIComponent(modelId)}`;
        const res = await fetch(url, { headers: this._getMuapiHeaders() });
        if (!res.ok) {
            const text = await res.text().catch(() => '');
            throw new Error(`Failed to load model schema for ${modelId}: ${res.status} ${res.statusText}${text ? ' - ' + text.slice(0, 200) : ''}`);
        }
        return res.json();
    }

    async getModelCatalog() {
        const url = `${this.muapiBaseUrl}/models`;
        const res = await fetch(url, { headers: this._getMuapiHeaders() });
        if (!res.ok) {
            const text = await res.text().catch(() => '');
            throw new Error(`Failed to load model catalog: ${res.status} ${res.statusText}${text ? ' - ' + text.slice(0, 200) : ''}`);
        }
        return res.json();
    }

    // Cancel a specific request
    cancelRequest(requestId) {
        const controller = this.activeControllers.get(requestId);
        if (controller) {
            controller.abort();
            this.activeControllers.delete(requestId);
        }
    }

    // Cancel all active requests
    cancelAllRequests() {
        for (const [requestId, controller] of this.activeControllers) {
            controller.abort();
        }
        this.activeControllers.clear();
    }

    _createRequestController(externalSignal) {
        const controllerRequestId = crypto.randomUUID();
        const controller = new AbortController();
        this.activeControllers.set(controllerRequestId, controller);
        if (externalSignal) {
            externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
        }
        return { controllerRequestId, signal: controller.signal };
    }

    // Validate API response structure
    validateResponse(data, expectedType) {
        if (!data || typeof data !== 'object') {
            throw new Error('Invalid response: expected object');
        }
        if (data.error) {
            throw new Error(`API Error: ${data.error}`);
        }
        return true;
    }

    async generateImage(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const { controllerRequestId, signal: controlledSignal } = this._createRequestController(effectiveSignal);
        const modelInfo = getModelById(params.model);
        const endpoint = modelInfo?.endpoint || params.model;
        analytics.trackGeneration(params.model, 'image', { endpoint, studioType: params.studioType });

        const finalPayload = {};

        if (params.prompt) finalPayload.prompt = params.prompt;

        if (params.aspect_ratio) finalPayload.aspect_ratio = params.aspect_ratio;
        if (params.resolution) finalPayload.resolution = params.resolution;
        if (params.quality) finalPayload.quality = params.quality;

        // Multimodal references (Phase 0): forward arrays + last_image_url + sheet_url
        if (params.reference_images?.length) finalPayload.reference_images = params.reference_images;
        if (params.reference_videos?.length) finalPayload.reference_videos = params.reference_videos;
        if (params.reference_audios?.length) finalPayload.reference_audios = params.reference_audios;
        if (params.last_image_url) finalPayload.last_image_url = params.last_image_url;
        if (params.sheet_url) finalPayload.sheet_url = params.sheet_url;

        // Edit-style models declare `imageField: 'images_list'`: they take their
        // reference(s) as a list, not as image_url.
        const referenceImages = params.images_list?.length ? params.images_list : (params.image_url ? [params.image_url] : null);
        if (modelInfo?.imageField === 'images_list' && referenceImages) {
            finalPayload.images_list = referenceImages;
        } else if (params.image_url) {
            finalPayload.image_url = params.image_url;
            finalPayload.strength = params.strength || 0.6;
        }

        if (params.seed && params.seed !== -1) finalPayload.seed = params.seed;
        if (params.negative_prompt) finalPayload.negative_prompt = params.negative_prompt;
        if (params.guidance_scale !== undefined && params.guidance_scale !== 7.5) finalPayload.guidance_scale = params.guidance_scale;
        if (params.steps !== undefined && params.steps !== 20) finalPayload.steps = params.steps;
        if (params.denoise_strength !== undefined && params.denoise_strength !== 0.7) finalPayload.denoise_strength = params.denoise_strength;
        if (params.effect_strength !== undefined && params.effect_strength !== 1.0) finalPayload.strength = params.effect_strength;
        if (params.cfg_scale !== undefined && params.cfg_scale !== 0.5) finalPayload.cfg_scale = params.cfg_scale;
        if (params.prompt_extend) finalPayload.prompt_extend = true;

        // A local-only (data:) thumbnail is a studio preview, not a hosted URL the API can use.

        if (params.thumbnail_url && !String(params.thumbnail_url).startsWith('data:')) finalPayload.thumbnail_url = params.thumbnail_url;
        if (params.webhook_url) finalPayload.webhook_url = params.webhook_url;

        // Forward any tool-specific params defined in the model's input schema
        // that weren't already handled above. This lets Edit Studio controls like
        // output_format, google_search, and other model-specific params reach the API.
        const modelInputKeys = new Set(
            Object.keys(modelInfo?.inputs || {}).map(k => k.trim())
        );
        const alreadyForwarded = new Set([
            'prompt',
            'image_url',
            'images_list',
            'aspect_ratio',
            'resolution',
            'quality',
            'name',
            'negative_prompt',
            'seed',
            'guidance_scale',
            'steps',
            'denoise_strength',
            'effect_strength',
            'cfg_scale',
            'prompt_extend',
            'thumbnail_url',
            'webhook_url',
            'reference_images',
            'reference_videos',
            'reference_audios',
            'last_image_url',
            'sheet_url',
            'first_frame_url',
            'last_frame_url',
            'character_consistency',
            'native_audio',
        ]);
        for (const [key, value] of Object.entries(params)) {
            if (alreadyForwarded.has(key)) continue;
            if (!modelInputKeys.has(key)) continue;
            if (value === undefined || value === null || value === '') continue;
            finalPayload[key] = value;
        }

        try {
            const response = await fetch(this.proxyUrl, {
                method: 'POST',
                headers: this._getMuapiHeaders(),
                body: JSON.stringify({
                    endpoint,
                    params: finalPayload,
                    generationType: 'image',
                    studioType: params.studioType || 'image'
                }),
                signal: controlledSignal
            });

            if (!response.ok) {
                const errText = await response.text();
                throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
            }

            const submitData = await response.json();
            this.validateResponse(submitData, 'submit');

            const requestId = submitData.request_id || submitData.id;
            // Lets studios persist the job so it can resume after a reload.
            if (requestId) params?.onRequestId?.(requestId);
            if (!requestId) {
                this.activeControllers.delete(controllerRequestId);
                return submitData;
            }

            const result = await this.pollForResult(requestId, 60, 2000, controlledSignal);

            // Validate output URL exists
            const imageUrl = result.outputs?.[0] || result.url || result.output?.url;
            if (!imageUrl) {
                throw new Error('No image URL in response');
            }
            analytics.trackGenerationComplete(params.model, 'image', true);
            return { ...result, url: imageUrl };

        } catch (error) {
            if (error.name === 'AbortError') {
                throw new Error('Request cancelled by user');
            }
            analytics.trackGenerationError(params.model, 'image', error);
            throw error;
        } finally {
            this.activeControllers.delete(controllerRequestId);
        }
    }

    async pollForResult(requestId, maxAttempts = 60, baseInterval = 2000, signal, until) {
        // Use exponential backoff with jitter for polling
        const getInterval = (attempt) => {
            const exponentialDelay = Math.min(baseInterval * Math.pow(1.5, attempt - 1), 30000); // Cap at 30s
            const jitter = exponentialDelay * 0.2 * Math.random(); // 20% jitter
            return exponentialDelay + jitter;
        };

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            // Check if request was cancelled before sleeping
            if (signal?.aborted) {
                throw new Error('Request cancelled');
            }

            await new Promise(resolve => setTimeout(resolve, getInterval(attempt)));

            // Check cancellation before making request
            if (signal?.aborted) {
                throw new Error('Request cancelled');
            }

            try {
                const response = await fetch(this.proxyUrl, {
                    method: 'POST',
                    headers: this._getMuapiHeaders(),
                    body: JSON.stringify({
                        endpoint: `predictions/${requestId}/result`,
                        params: {},
                        generationType: 'poll'
                    }),
                    signal
                });

                if (!response.ok) {
                    if (response.status >= 500) continue;
                    if (response.status === 404) {
                        const notFound = new Error('Request not found - may have expired');
                        notFound.terminal = true;
                        throw notFound;
                    }
                    // MuAPI answers a failed job with a 4xx and { detail: { status: 'failed', error } }. It will never
                    // succeed on retry, so report the real reason now instead of polling until the attempt limit.
                    // Bounded: a stuck proxy must not hang the poll loop on the error body.
                    const errText = await Promise.race([
                        response.text(),
                        new Promise((resolve) => setTimeout(() => resolve(''), 10_000)),
                    ]).catch(() => '');
                    let detail = null;
                    try {
                        const body = JSON.parse(errText);
                        detail = body?.detail ?? null;
                        // The muapi-proxy wraps MuAPI's reply as { error, details }, where `details` is the original body
                        // as a JSON string (or already an object). Unwrap it so a failed job is recognised as final.
                        if (detail == null && body?.details != null) {
                            const inner = typeof body.details === 'string' ? JSON.parse(body.details) : body.details;
                            detail = inner?.detail ?? null;
                        }
                    } catch { /* not JSON */ }
                    const rawReason = typeof detail === 'string' ? detail : (detail?.error?.message || detail?.error || null);
                    const reason = rawReason && typeof rawReason !== 'string' ? JSON.stringify(rawReason) : rawReason;
                    const failed = new Error(reason ? `Generation failed: ${reason}` : `Poll Failed: ${response.status} - ${errText.slice(0, 100)}`);
                    failed.requestId = requestId;
                    // Terminal when MuAPI says the job failed, or the request can never succeed (auth). Other 4xx
                    // (409/425/...) may be transient while a long job runs, so they keep polling.
                    const providerFailed = ['failed', 'error'].includes(String(detail?.status || '').toLowerCase());
                    failed.terminal = (providerFailed && response.status !== 429 && response.status !== 408) || response.status === 401 || response.status === 403;
                    throw failed;
                }

                let data = await response.json();
                // The same failure shape can arrive through a proxy as a 200 { detail: { status: 'failed', ... } }.
                if (data && !data.status && data.detail && typeof data.detail === 'object' && data.detail.status) data = data.detail;

                // NEW: Validate output integrity before accepting completed results
                const status = data.status?.toLowerCase();
                if (status === 'completed' || status === 'succeeded' || status === 'success') {
                  try {
                    checkOutputIntegrity(data);
                  } catch (integrityError) {
                    const placeholderError = new Error(
                      `Received a placeholder or demo result instead of a unique generation. ` +
                      `This usually means your MuAPI key is in sandbox mode or has no credits. ` +
                      `Please check your key at https://muapi.ai/access-keys. ` +
                      `(detected URL: ${integrityError.url})`
                    );
                    // A completed job will not change: report it now instead of
                    // re-polling until the attempt limit.
                    placeholderError.terminal = true;
                    placeholderError.requestId = requestId;
                    throw placeholderError;
                  }
                }

                // Failed jobs carry an `error` field; report them (terminally)
                // before validateResponse turns that into a retryable API error.
                if (status !== 'failed' && status !== 'error') this.validateResponse(data, 'poll');

                // A caller waiting for a half-way result (e.g. a phrase to read) takes it here.
                if (status !== 'failed' && status !== 'error' && until?.(data)) return data;

                if (status === 'completed' || status === 'succeeded' || status === 'success') {
                    return data;
                }

                if (status === 'failed' || status === 'error') {
                    // MuAPI refunds failed jobs; say so, like upstream's generationLifecycle.
                    const cost = data.cost;
                    let refund = '';
                    if (cost?.refunded === true) {
                        const credits = cost.amount_credits;
                        refund = Number.isFinite(credits)
                            ? ` Refunded ${credits} credit${credits === 1 ? '' : 's'}.`
                            : ' The generation cost was refunded.';
                    }
                    const detail = typeof data.error === 'string' ? data.error : (data.error?.message || 'Unknown error');
                    const err = new Error(`Generation failed: ${detail}${refund}`);
                    err.requestId = requestId;
                    err.generationResult = data;
                    err.terminal = true;
                    throw err;
                }

            } catch (error) {
                if (error.name === 'AbortError') {
                    throw new Error('Request cancelled');
                }
                // A failed or expired job won't change; only retry transient errors.
                if (error.terminal || attempt === maxAttempts) throw error;
            }
        }

        throw new Error('Generation timed out after polling.');
    }

    async generateVideo(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const { controllerRequestId, signal: controlledSignal } = this._createRequestController(effectiveSignal);
        const modelInfo = getVideoModelById(params.model);
        const endpoint = modelInfo?.endpoint || params.model;
        analytics.trackGeneration(params.model, 'video', { endpoint, studioType: params.studioType });

        const finalPayload = {};

        if (params.prompt) finalPayload.prompt = params.prompt;
        if (params.request_id) finalPayload.request_id = params.request_id;
        if (params.image_url) finalPayload.image_url = params.image_url;
        if (params.video_url) finalPayload.video_url = params.video_url;
        if (params.aspect_ratio) finalPayload.aspect_ratio = params.aspect_ratio;
        if (params.duration) finalPayload.duration = params.duration;
        if (params.resolution) finalPayload.resolution = params.resolution;
        if (params.quality) finalPayload.quality = params.quality;
        // Effect endpoints (generate_wan_ai_effects) REQUIRE `name`.
        if (params.name) finalPayload.name = params.name;

        if (params.negative_prompt) finalPayload.negative_prompt = params.negative_prompt;
        if (params.seed !== null && params.seed !== undefined && params.seed !== -1) finalPayload.seed = params.seed;
        if (params.guidance_scale !== undefined && params.guidance_scale !== 7.5) finalPayload.guidance_scale = params.guidance_scale;
        if (params.steps !== undefined && params.steps !== 20) finalPayload.steps = params.steps;
        if (params.denoise_strength !== undefined && params.denoise_strength !== 0.7) finalPayload.denoise_strength = params.denoise_strength;
        if (params.effect_strength !== undefined && params.effect_strength !== 1.0) finalPayload.strength = params.effect_strength;
        if (params.cfg_scale !== undefined && params.cfg_scale !== 0.5) finalPayload.cfg_scale = params.cfg_scale;
        if (params.prompt_extend) finalPayload.prompt_extend = true;

        // A local-only (data:) thumbnail is a studio preview, not a hosted URL the API can use.

        if (params.thumbnail_url && !String(params.thumbnail_url).startsWith('data:')) finalPayload.thumbnail_url = params.thumbnail_url;

        // Multimodal references (Phase 0)
        if (params.reference_images?.length) finalPayload.reference_images = params.reference_images;
        if (params.reference_videos?.length) finalPayload.reference_videos = params.reference_videos;
        if (params.reference_audios?.length) finalPayload.reference_audios = params.reference_audios;
        if (params.last_image_url) finalPayload.last_image_url = params.last_image_url;
        if (params.sheet_url) finalPayload.sheet_url = params.sheet_url;

        // Native audio (Phase 7)
        if (params.native_audio) finalPayload.native_audio = params.native_audio;

        // Everything else the model declares (images_list, audio_url, shots, …).
        forwardDeclaredInputs(finalPayload, modelInfo, params);
        applyParameterRules(modelInfo, finalPayload);

        try {
            const response = await fetch(this.proxyUrl, {
                method: 'POST',
                headers: this._getMuapiHeaders(),
                body: JSON.stringify({
                     endpoint,
                     params: finalPayload,
                     generationType: 'video',
                     studioType: params.studioType || 'video'
                 }),
                 signal: controlledSignal
             });

             if (!response.ok) {
                 const errText = await response.text();
                 throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
             }

             const submitData = await response.json();
             this.validateResponse(submitData, 'submit');

             const requestId = submitData.request_id || submitData.id;
             // Lets studios persist the job so it can resume after a reload.
             if (requestId) params?.onRequestId?.(requestId);
             if (!requestId) {
               const videoUrl = submitData.outputs?.[0] || submitData.url || submitData.output?.url;
               return { ...submitData, url: videoUrl };
             }

             const result = await this.pollForResult(requestId, 120, 2000, controlledSignal);

             const videoUrl = result.outputs?.[0] || result.url || result.output?.url;
             analytics.trackGenerationComplete(params.model, 'video', true);
             return { ...result, url: videoUrl };

         } catch (error) {
             if (error.name === 'AbortError') {
                 throw new Error('Request cancelled by user');
             }
             analytics.trackGenerationError(params.model, 'video', error);
             throw error;
         } finally {
             this.activeControllers.delete(controllerRequestId);
         }
     }

     async generateI2I(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const { controllerRequestId, signal: controlledSignal } = this._createRequestController(effectiveSignal);
        const modelInfo = getI2IModelById(params.model);
        const endpoint = modelInfo?.endpoint || params.model;
        analytics.trackGeneration(params.model, 'i2i', { endpoint, studioType: params.studioType });

        // ─── Validate & sanitize ─────────────────────────────────────────
        const validation = validateEffectParams(params, schemaForModel(modelInfo));
        if (!validation.valid) {
            const firstError = validation.errors[0];
            throw new EffectParamError(firstError.message, firstError.field, firstError.code);
        }
        const p = validation.sanitized;

        const finalPayload = {};

        if (p.prompt) finalPayload.prompt = p.prompt;

        const imageField = modelInfo?.imageField || 'image_url';
        // The validated copy drops unknown keys (images_list is not in the schema), so read the
        // caller's own list: Edit Studio sends its source and extra references that way.
        const callerList = Array.isArray(params.images_list) ? params.images_list.filter(Boolean) : [];
        const imagesList = callerList.length > 0 ? callerList : (p.image_url ? [p.image_url] : null);
        if (imagesList) {
            if (imageField === 'images_list') {
                finalPayload.images_list = imagesList;
            } else {
                finalPayload[imageField] = imagesList[0];
            }
        }

        // The validator fills in aspect_ratio / resolution defaults: send them only when the caller chose them.
        if (params.aspect_ratio) finalPayload.aspect_ratio = p.aspect_ratio;
        if (params.resolution) finalPayload.resolution = p.resolution;
        // Effect endpoints (generate_wan_ai_effects / video-effects) REQUIRE `name`.
        if (p.name) finalPayload.name = p.name;

        if (p.negative_prompt) finalPayload.negative_prompt = p.negative_prompt;

        // Advanced controls (forward when non-default)
        if (p.seed !== null && p.seed !== undefined && p.seed !== -1) finalPayload.seed = p.seed;
        if (p.guidance_scale !== undefined && p.guidance_scale !== 7.5) finalPayload.guidance_scale = p.guidance_scale;
        if (p.steps !== undefined && p.steps !== 20) finalPayload.steps = p.steps;
        if (p.denoise_strength !== undefined && p.denoise_strength !== 0.7) finalPayload.denoise_strength = p.denoise_strength;
        if (p.effect_strength !== undefined && p.effect_strength !== 1.0) finalPayload.strength = p.effect_strength;
        if (p.cfg_scale !== undefined && p.cfg_scale !== 0.5) finalPayload.cfg_scale = p.cfg_scale;
        if (p.prompt_extend) finalPayload.prompt_extend = true;

        // A local-only (data:) thumbnail is a studio preview, not a hosted URL the API can use.
        if (p.thumbnail_url && !String(p.thumbnail_url).startsWith('data:')) finalPayload.thumbnail_url = p.thumbnail_url;

        // Multimodal references (Phase 0)
        if (params.reference_images?.length) finalPayload.reference_images = params.reference_images;
        if (params.reference_videos?.length) finalPayload.reference_videos = params.reference_videos;
        if (params.reference_audios?.length) finalPayload.reference_audios = params.reference_audios;
        if (params.last_image_url) finalPayload.last_image_url = params.last_image_url;
        if (params.sheet_url) finalPayload.sheet_url = params.sheet_url;

        // Face-swap style models name their second image through `swapField`.
        if (modelInfo?.swapField && params.swap_url) finalPayload[modelInfo.swapField] = params.swap_url;

        // Character consistency params
        if (params.first_frame_url) finalPayload.first_frame_url = params.first_frame_url;
        if (params.last_frame_url) finalPayload.last_frame_url = params.last_frame_url;
        if (params.character_consistency !== undefined) finalPayload.character_consistency = params.character_consistency;

        // Tool-specific inputs the model declares (quality, output_format, upscale_factor, style, …).
        forwardDeclaredInputs(finalPayload, modelInfo, params);
        for (const key of AUX_IMAGE_PARAMS) {
            if (typeof params[key] === 'string' && params[key]) finalPayload[key] = params[key];
        }

        mergeExtraParams(finalPayload, params.extraParams);

        try {
            const response = await fetch(this.proxyUrl, {
                method: 'POST',
                headers: this._getMuapiHeaders(),
                body: JSON.stringify({
                     endpoint,
                     params: finalPayload,
                     generationType: 'i2i',
                     studioType: params.studioType || 'image'
                 }),
                 signal: controlledSignal
             });

             if (!response.ok) {
                 const errText = await response.text();
                 throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
             }

             const submitData = await response.json();
             this.validateResponse(submitData, 'submit');

             const requestId = submitData.request_id || submitData.id;
             // Lets studios persist the job so it can resume after a reload.
             if (requestId) params?.onRequestId?.(requestId);
             if (!requestId) {
               const imageUrl = submitData.outputs?.[0] || submitData.url || submitData.output?.url;
               return { ...submitData, url: imageUrl };
             }

             const result = await this.pollForResult(requestId, 60, 2000, controlledSignal);
             const imageUrl = result.outputs?.[0] || result.url || result.output?.url;
             analytics.trackGenerationComplete(params.model, 'i2i', true);
             return { ...result, url: imageUrl };
         } catch (error) {
             if (error.name === 'AbortError') {
                 throw new Error('Request cancelled by user');
             }
             analytics.trackGenerationError(params.model, 'i2i', error);
             throw error;
         } finally {
             this.activeControllers.delete(controllerRequestId);
         }
     }

     async generateI2V(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const { controllerRequestId, signal: controlledSignal } = this._createRequestController(effectiveSignal);
        const modelInfo = getI2VModelById(params.model);
        const endpoint = modelInfo?.endpoint || params.model;
        analytics.trackGeneration(params.model, 'i2v', { endpoint, studioType: params.studioType });

        // ─── Validate & sanitize ─────────────────────────────────────────
        const validation = validateEffectParams(params, schemaForModel(modelInfo));
        if (!validation.valid) {
            const firstError = validation.errors[0];
            throw new EffectParamError(firstError.message, firstError.field, firstError.code);
        }
        const p = validation.sanitized;

        const finalPayload = {};

        if (p.prompt) finalPayload.prompt = p.prompt;

        const imageField = modelInfo?.imageField || 'image_url';
        const callerList = Array.isArray(params.images_list) ? params.images_list.filter(Boolean) : [];
        if (callerList.length && (imageField === 'images_list' || modelInfo?.inputs?.images_list)) {
            // Several references chosen by the caller: send them all, in order.
            finalPayload.images_list = callerList;
        } else if (p.image_url) {
            if (imageField === 'images_list') {
                // Keyframe models take [start, end] in one list.
                const endFrame = params.lastFrameUrl || params.last_frame_url || params.last_image_url;
                finalPayload.images_list = endFrame ? [p.image_url, endFrame] : [p.image_url];
            } else if (modelInfo?.inputs?.[imageField]?.type === 'array') {
                // Any other list-typed image input (image_urls, reference_images, …).
                finalPayload[imageField] = [p.image_url];
            } else {
                finalPayload[imageField] = p.image_url;
            }
        }

        // Opt-in (template studios): send only the settings this model
        // declares — the validator fills aspect_ratio / resolution defaults
        // that models such as Kling v2.6 I2V do not accept.
        const declaresInput = (key) => !params.onlyDeclaredInputs || !modelInfo?.inputs
            || Object.prototype.hasOwnProperty.call(modelInfo.inputs, key);
        // The validator fills in defaults for these: send them only when the caller chose them.
        if (params.aspect_ratio && declaresInput('aspect_ratio')) finalPayload.aspect_ratio = p.aspect_ratio;
        if (params.duration) finalPayload.duration = p.duration;
        if (params.resolution && declaresInput('resolution')) finalPayload.resolution = p.resolution;
        // First/last-frame control (start + end image). Forwarded from the raw
        // params (not the sanitized object, which strips unknown keys) so
        // first-last-frame models (e.g. seedance-2.5-first-last-frame) can pin
        // both ends of the generated clip. Forward both camelCase and snake_case
        // conventions since different model endpoints expect different keys.
        if (params.firstFrameUrl || params.first_frame_url) finalPayload.firstFrameUrl = params.firstFrameUrl || params.first_frame_url;
        if (params.lastFrameUrl || params.last_frame_url) finalPayload.lastFrameUrl = params.lastFrameUrl || params.last_frame_url;
        // Models that declare the snake_case input (e.g. Seedance 2.5 I2V) get it under that name too.
        if (params.last_frame_url && modelInfo?.inputs && Object.prototype.hasOwnProperty.call(modelInfo.inputs, 'last_frame_url')) {
            finalPayload.last_frame_url = params.last_frame_url;
        }
        // Models that name their own end-frame input (last_image, last_image_url,
        // end_image_url, last_frame_url, …) get the end frame under that name,
        // whichever alias the studio supplied it as. (images_list models take it
        // inside the list, handled above.)
        const endFrameAlias = params.lastFrameUrl || params.last_frame_url || params.last_image_url;
        const declaredEndField = modelInfo?.lastImageField;
        if (endFrameAlias && declaredEndField && declaredEndField !== 'images_list' && finalPayload[declaredEndField] === undefined) {
            finalPayload[declaredEndField] = endFrameAlias;
        }
        // Character Lock: only for models that declare it.
        if (params.character_consistency !== undefined && modelInfo?.inputs
            && Object.prototype.hasOwnProperty.call(modelInfo.inputs, 'character_consistency')) {
            finalPayload.character_consistency = params.character_consistency;
        }
        if (p.startImageUrl) finalPayload.startImageUrl = p.startImageUrl;
        if (p.endImageUrl) finalPayload.endImageUrl = p.endImageUrl;
        // Effect endpoints (generate_wan_ai_effects) REQUIRE `name`.
        // Forward it from the template's effect selection input or defaultParams.
        if (p.name) finalPayload.name = p.name;

        if (p.negative_prompt) finalPayload.negative_prompt = p.negative_prompt;

        // Advanced controls (forward when non-default)
        if (p.seed !== null && p.seed !== undefined && p.seed !== -1) finalPayload.seed = p.seed;
        if (p.guidance_scale !== undefined && p.guidance_scale !== 7.5) finalPayload.guidance_scale = p.guidance_scale;
        if (p.steps !== undefined && p.steps !== 20) finalPayload.steps = p.steps;
        if (p.denoise_strength !== undefined && p.denoise_strength !== 0.7) finalPayload.denoise_strength = p.denoise_strength;
        if (p.effect_strength !== undefined && p.effect_strength !== 1.0) finalPayload.strength = p.effect_strength;
        if (p.cfg_scale !== undefined && p.cfg_scale !== 0.5) finalPayload.cfg_scale = p.cfg_scale;
        if (p.prompt_extend) finalPayload.prompt_extend = true;

        // A local-only (data:) thumbnail is a studio preview, not a hosted URL the API can use.
        if (p.thumbnail_url && !String(p.thumbnail_url).startsWith('data:')) finalPayload.thumbnail_url = p.thumbnail_url;
        if (params.webhook_url) finalPayload.webhook_url = params.webhook_url;

        // Multimodal references (Phase 0)
        if (params.reference_images?.length) finalPayload.reference_images = params.reference_images;
        if (params.reference_videos?.length) finalPayload.reference_videos = params.reference_videos;
        if (params.reference_audios?.length) finalPayload.reference_audios = params.reference_audios;
        if (params.last_image_url) finalPayload.last_image_url = params.last_image_url;
        if (params.sheet_url) finalPayload.sheet_url = params.sheet_url;

        // Native audio (Phase 7)
        if (params.native_audio) finalPayload.native_audio = params.native_audio;

        // Everything else the model declares (quality, last_image, audio_url, mode, …).
        forwardDeclaredInputs(finalPayload, modelInfo, params);
        applyParameterRules(modelInfo, finalPayload);

        mergeExtraParams(finalPayload, params.extraParams);

        try {
             const response = await fetch(this.proxyUrl, {
                 method: 'POST',
                 headers: this._getMuapiHeaders(),
                 body: JSON.stringify({
                     endpoint,
                     params: finalPayload,
                     generationType: 'i2v',
                     studioType: params.studioType || 'video'
                 }),
                 signal: controlledSignal
             });

             if (!response.ok) {
                 const errText = await response.text();
                 throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
             }

             const submitData = await response.json();
             this.validateResponse(submitData, 'submit');

             const requestId = submitData.request_id || submitData.id;
             // Lets studios persist the job so it can resume after a reload.
             if (requestId) params?.onRequestId?.(requestId);
             if (!requestId) {
               const videoUrl = submitData.outputs?.[0] || submitData.url || submitData.output?.url;
               return { ...submitData, url: videoUrl };
             }

             const result = await this.pollForResult(requestId, 120, 2000, controlledSignal);
             const videoUrl = result.outputs?.[0] || result.url || result.output?.url;
             analytics.trackGenerationComplete(params.model, 'i2v', true);
             return { ...result, url: videoUrl };

         } catch (error) {
             if (error.name === 'AbortError') {
                 throw new Error('Request cancelled by user');
             }
             analytics.trackGenerationError(params.model, 'i2v', error);
             throw error;
         } finally {
             this.activeControllers.delete(controllerRequestId);
         }
     }

    async uploadFile(file, { signal, onProgress } = {}) {
        this._requireMuapiKey();
        await acquireRateLimitToken();

        // BYOK: the MuAPI key is the user's own, held client-side. The shared
        // adapter (./muapiUpload.js) is now the SINGLE upload implementation:
        // validation, size limits, the Supabase edge proxy path for small
        // files, the direct-to-MuAPI path for large files, bounded retries, and
        // the XHR progress path all live there. userId/workspaceId are not
        // available to this client, so empty strings are passed (the adapter
        // tolerates them). Kept for API stability — callers still get the URL.
        const authContext = {
            userId: '',
            workspaceId: '',
            muapiKey: this.apiKeyManager.getMuapiKey() || this.getKey(),
        };

        let category;
        try {
            ({ category } = await validateMuAPIUpload(file));
        } catch (err) {
            throw this._toLegacyUploadError(err);
        }

        try {
            let result;
            if (category === 'image') {
                result = await uploadImageToMuAPI(file, authContext, { signal, onProgress });
            } else if (category === 'video') {
                result = await uploadVideoToMuAPI(file, authContext, { signal, onProgress });
            } else {
                result = await uploadFileToMuapi(file, authContext, { signal, onProgress });
            }
            return result.url;
        } catch (err) {
            const legacy = this._toLegacyUploadError(err);
            // Compatibility contract pinned by src/test/upload-file.test.ts and
            // src/test/muapi-fixes.test.js: retryable provider failures
            // (network, timeout, 429, 5xx) fall back to durable Supabase
            // Storage so existing callers keep a usable permanent URL.
            // Auth (401/403), credit (402), oversize (413), and format
            // (415/422) errors are surfaced instead — silently swapping in a
            // storage URL would mask a broken key or an empty balance, which
            // the upload requirements forbid.
            if (legacy.fallbackToStorage) {
                try {
                    return await uploadFileToStorage(file);
                } catch (fallbackErr) {
                    throw legacy;
                }
            }
            throw legacy;
        }
    }

    /**
     * Normalize a shared-adapter MuapiUploadError into the plain Error shape
     * existing callers expect (numeric `.status`, English `.message`, and the
     * legacy cancellation string). The adapter's `userMessage` is UI-safe and
     * never contains the API key. `fallbackToStorage` marks the errors the
     * legacy `uploadFile` contract routed to durable Supabase Storage.
     */
    _toLegacyUploadError(err) {
        if (!err) {
            const out = new Error('Upload failed');
            out.fallbackToStorage = true;
            return out;
        }
        if (err.code === 'MUAPI_CANCELLED') {
            return new Error('Request cancelled by user');
        }
        const status = typeof err.status === 'number' ? err.status : undefined;
        const retryable = err.retryable === true;
        const detail = err.userMessage || err.message || 'Upload failed';
        let message;
        if (err.code === 'MUAPI_INVALID_RESPONSE') {
            // Legacy string pinned by src/test/upload-file.test.ts.
            message = 'Upload Failed: No URL returned by the server';
        } else if (typeof status === 'number') {
            message = `Upload failed: ${detail}`;
        } else {
            message = detail;
        }
        const out = new Error(message);
        if (status !== undefined) out.status = status;
        out.cause = err;
        out.fallbackToStorage = retryable;
        return out;
    }
    async processV2V(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const modelInfo = getV2VModelById(params.model);
        const endpoint = modelInfo?.endpoint || params.model;
        analytics.trackGeneration(params.model, 'v2v', { endpoint, studioType: params.studioType });

        const videoField = modelInfo?.videoField || 'video_url';
        const finalPayload = { [videoField]: params.video_url };

        // A local-only (data:) thumbnail is a studio preview, not a hosted URL the API can use.
        if (params.thumbnail_url && !String(params.thumbnail_url).startsWith('data:')) {
            finalPayload.thumbnail_url = params.thumbnail_url;
        }

        // Forward any model-specific input fields that weren't already handled.
        const modelInputKeys = new Set(
            Object.keys(modelInfo?.inputs || {}).map(k => k.trim())
        );
        // Only skip keys that the explicit handlers above actually copy into
        // finalPayload (the model's video field and thumbnail_url), plus
        // `webhook_url`, which is proxy-managed and must never be forwarded
        // from caller params.
        //
        // This set previously ALSO listed `prompt`, `aspect_ratio`,
        // `images_list`, `resolution`, `output_format`, and the advanced
        // controls while nothing ever copied them into finalPayload — so every
        // V2V call (face swap, motion-control recast, nano-banana edit, …)
        // reached the provider with only video_url/image_url and the user's
        // instruction was silently dropped. Anything the model declares in its
        // input schema is now forwarded.
        const alreadyForwarded = new Set([
            videoField,
            'video_url',
            'thumbnail_url',
            'webhook_url',
        ]);
        // Models that require instructions (edit / extend) don't list `prompt` in
        // `inputs`, but still need it forwarded.
        const acceptsPrompt = modelInputKeys.has('prompt') || modelInfo?.promptRequired === true;
        for (const [key, value] of Object.entries(params)) {
            // `model` is filled in below from the model's own declared versions.
            if (alreadyForwarded.has(key) || key === 'model') continue;
            if (!modelInputKeys.has(key) && !(key === 'prompt' && acceptsPrompt)) continue;
            if (value === undefined || value === null || value === '') continue;
            finalPayload[key] = value;
        }
        if (modelInfo?.inputs?.model) forwardDeclaredInputs(finalPayload, modelInfo, params);

        mergeExtraParams(finalPayload, params.extraParams);

        try {
             const response = await fetch(this.proxyUrl, {
                 method: 'POST',
                 headers: this._getMuapiHeaders(),
                 body: JSON.stringify({
                      endpoint,
                      params: finalPayload,
                      generationType: 'v2v',
                      studioType: params.studioType || 'video'
                  }),
                  signal: effectiveSignal
              });

             if (!response.ok) {
                 const errText = await response.text();
                 throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
             }

             const submitData = await response.json();
             this.validateResponse(submitData, 'submit');

             const requestId = submitData.request_id || submitData.id;
             // Lets studios persist the job so it can resume after a reload.
             if (requestId) params?.onRequestId?.(requestId);
             if (!requestId) return submitData;

             const result = await this.pollForResult(requestId, 120, 2000, effectiveSignal);
             const videoUrl = result.outputs?.[0] || result.url || result.output?.url;
             analytics.trackGenerationComplete(params.model, 'v2v', true);
             return { ...result, url: videoUrl };
         } catch (error) {
             if (error.name === 'AbortError') {
                 throw new Error('Request cancelled by user');
             }
             analytics.trackGenerationError(params.model, 'v2v', error);
             throw error;
         }
     }

     async generateAvatar(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const modelInfo = getAvatarModelById(params.model);
        const endpoint = modelInfo?.endpoint || params.model || 'avatar';
        analytics.trackGeneration(params.model, 'avatar', { endpoint, studioType: params.studioType });

        const finalPayload = {};

        if (params.model) finalPayload.model = params.model;
        if (params.video_url) finalPayload.video_url = params.video_url;
        if (params.image_url) finalPayload.image_url = params.image_url;
        if (params.audio_url) finalPayload.audio_url = params.audio_url;
        if (params.prompt) finalPayload.prompt = params.prompt;
        // A local-only (data:) thumbnail is a studio preview, not a hosted URL the API can use.
        if (params.thumbnail_url && !String(params.thumbnail_url).startsWith('data:')) finalPayload.thumbnail_url = params.thumbnail_url;

        // Multimodal references (Phase 0)
        if (params.reference_images?.length) finalPayload.reference_images = params.reference_images;
        if (params.reference_videos?.length) finalPayload.reference_videos = params.reference_videos;
        if (params.reference_audios?.length) finalPayload.reference_audios = params.reference_audios;
        if (params.last_image_url) finalPayload.last_image_url = params.last_image_url;
        if (params.sheet_url) finalPayload.sheet_url = params.sheet_url;

        // Native audio (Phase 7)
        if (params.native_audio) finalPayload.native_audio = params.native_audio;

        // Everything else the model declares (seed, resolution, …), including studio extensions.
        const declared = getExtendedModel(modelInfo);
        forwardDeclaredInputs(finalPayload, declared, params);

        try {
             const response = await fetch(this.proxyUrl, {
                 method: 'POST',
                 headers: this._getMuapiHeaders(),
                 body: JSON.stringify({
                     endpoint,
                     params: finalPayload,
                     generationType: 'avatar',
                     studioType: 'avatar'
                 }),
                 signal: effectiveSignal
             });

             if (!response.ok) {
                 const errText = await response.text();
                 throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
             }

             const submitData = await response.json();
             this.validateResponse(submitData, 'submit');

             const requestId = submitData.request_id || submitData.id;
             // Lets studios persist the job so it can resume after a reload.
             if (requestId) params?.onRequestId?.(requestId);
             if (!requestId) return submitData;

             const result = await this.pollForResult(requestId, 120, 2000, effectiveSignal);
             const videoUrl = result.outputs?.[0] || result.url || result.output?.url;
             analytics.trackGenerationComplete(params.model, 'avatar', true);
             return { ...result, url: videoUrl };
         } catch (error) {
             if (error.name === 'AbortError') {
                 throw new Error('Request cancelled by user');
             }
             analytics.trackGenerationError(params.model, 'avatar', error);
             throw error;
         }
     }

     async generateAudio(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const modelInfo = getAudioModelById(params.model);
        const endpoint = modelInfo?.endpoint || params.model || 'audio';
        analytics.trackGeneration(params.model, 'audio', { endpoint });

        const finalPayload = {};

        if (params.model) finalPayload.model = params.model;
        // Speech callers pass the text as `text`; it was never forwarded. Send it as `prompt`.
        const spokenText = params.prompt || params.text;
        if (spokenText) finalPayload.prompt = spokenText;
        if (params.duration) finalPayload.duration = params.duration;
        if (params.style) finalPayload.style = params.style;
        if (params.audio_url) finalPayload.audio_url = params.audio_url;
        if (params.voice) finalPayload.voice = params.voice;
        if (params.speed !== undefined) finalPayload.speed = params.speed;
        if (params.pitch !== undefined) finalPayload.pitch = params.pitch;
        if (params.tone) finalPayload.tone = params.tone;
        if (params.emotion) finalPayload.emotion = params.emotion;

        // Multimodal references (Phase 0)
        if (params.reference_images?.length) finalPayload.reference_images = params.reference_images;
        if (params.reference_videos?.length) finalPayload.reference_videos = params.reference_videos;
        if (params.reference_audios?.length) finalPayload.reference_audios = params.reference_audios;
        if (params.last_image_url) finalPayload.last_image_url = params.last_image_url;
        if (params.sheet_url) finalPayload.sheet_url = params.sheet_url;

        // Native audio (Phase 7)
        if (params.native_audio) finalPayload.native_audio = params.native_audio;

        // Everything else the model declares (lyrics, voice_id, speakers, …).
        for (const [key, schema] of Object.entries(modelInfo?.inputs || {})) {
            // `model` in a schema is the provider's own version (Suno V5), not our id.
            // A user's pick arrives as `model_version`.
            if (key === 'model') {
                finalPayload.model = params.model_version || (schema.default ?? schema.enum?.[0]);
                continue;
            }
            let value = params[key];
            if (value === undefined || value === null || value === '') {
                value = modelInfo.required?.includes(key) ? schema.default : undefined;
            }
            if (value === undefined || value === null) continue;
            if (schema.type === 'array' && typeof value === 'string') {
                value = value.split(',').map((item) => item.trim()).filter(Boolean);
            }
            finalPayload[key] = value;
        }

        // MiniMax speech takes `voice_id` (required), not `voice`.
        if (String(params.model).startsWith('minimax-speech')) {
            finalPayload.voice_id = params.voice_id || params.voice || DEFAULT_MINIMAX_VOICE;
            delete finalPayload.voice;
        }
        // Some models only accept a duration inside a range (MMAudio: 1-30).
        const range = modelInfo?.inputs?.duration;
        if (range?.maxValue !== undefined && finalPayload.duration !== undefined) {
            finalPayload.duration = Math.round(Math.min(range.maxValue, Math.max(range.minValue ?? 1, finalPayload.duration)));
        }

        try {
             const response = await fetch(this.proxyUrl, {
                 method: 'POST',
                 headers: this._getMuapiHeaders(),
                 body: JSON.stringify({
                     endpoint,
                     params: finalPayload,
                     generationType: 'audio',
                     studioType: 'audio'
                 }),
                 signal: effectiveSignal
             });

             if (!response.ok) {
                 const errText = await response.text();
                 throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
             }

             const submitData = await response.json();
             this.validateResponse(submitData, 'submit');

             const requestId = submitData.request_id || submitData.id;
             // Lets studios persist the job so it can resume after a reload.
             if (requestId) params?.onRequestId?.(requestId);
             if (!requestId) return submitData;

             // Suno voice cloning stops half-way: it returns a phrase to read aloud.
             const until = params.model === 'suno-voice-clone' ? (data) => Boolean(data.phrase || data.output?.phrase) : undefined;
             const result = await this.pollForResult(requestId, 120, 2000, effectiveSignal, until);
             if (until) return { ...result, requestId, phrase: result.phrase || result.output?.phrase };
             const audioUrl = result.outputs?.[0] || result.url || result.output?.url;
             analytics.trackGenerationComplete(params.model, 'audio', true);
             return { ...result, url: audioUrl };
         } catch (error) {
             if (error.name === 'AbortError') throw new Error('Request cancelled by user');
             analytics.trackGenerationError(params.model, 'audio', error);
             throw error;
         }
     }

     /** Stage 2 of Suno voice cloning: send a recording of the returned phrase, get a voice_id. */
     async confirmSunoVoiceClone(requestId, audioUrl, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const response = await fetch(this.proxyUrl, {
            method: 'POST',
            headers: this._getMuapiHeaders(),
            body: JSON.stringify({
                endpoint: `suno-voice-clone/${requestId}/confirm`,
                params: { audio_url: audioUrl },
                generationType: 'audio',
                studioType: 'audio'
            }),
            signal
        });
        if (!response.ok) {
            const errText = await response.text();
            throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 200)}`);
        }
        const voiceId = (data) => data.voice_id || data.output?.voice_id;
        const result = await this.pollForResult(requestId, 120, 2000, signal, (data) => Boolean(voiceId(data)));
        if (!voiceId(result)) throw new Error('MuAPI finished without returning a voice ID.');
        return voiceId(result);
     }

     async generateMusic(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const modelInfo = getAudioModelById(params.model);
        const endpoint = modelInfo?.endpoint || params.model || 'suno-create-music';
        analytics.trackGeneration(params.model, 'music', { endpoint });

        const finalPayload = {};

        if (params.prompt) finalPayload.prompt = params.prompt;
        if (params.duration) finalPayload.duration = params.duration;
        if (params.style) finalPayload.style = params.style;
        if (params.audio_url) finalPayload.audio_url = params.audio_url;
        if (params.instrumental !== undefined) finalPayload.instrumental = params.instrumental;
        if (params.custom_mode !== undefined) finalPayload.custom_mode = params.custom_mode;
        // A cloned Suno voice is sent as a voice persona.
        const personaId = String(params.persona_id || '').trim();
        if (personaId) Object.assign(finalPayload, { persona_id: personaId, persona_model: 'voice_persona' });

        // Multimodal references (Phase 0)
        if (params.reference_images?.length) finalPayload.reference_images = params.reference_images;
        if (params.reference_videos?.length) finalPayload.reference_videos = params.reference_videos;
        if (params.reference_audios?.length) finalPayload.reference_audios = params.reference_audios;
        if (params.last_image_url) finalPayload.last_image_url = params.last_image_url;
        if (params.sheet_url) finalPayload.sheet_url = params.sheet_url;

        try {
             const response = await fetch(this.proxyUrl, {
                 method: 'POST',
                 headers: this._getMuapiHeaders(),
                 body: JSON.stringify({
                     endpoint,
                     params: finalPayload,
                     generationType: 'music',
                     studioType: 'audio'
                 }),
                 signal: effectiveSignal
             });

             if (!response.ok) {
                 const errText = await response.text();
                 throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
             }

             const submitData = await response.json();
             this.validateResponse(submitData, 'submit');

             const requestId = submitData.request_id || submitData.id;
             // Lets studios persist the job so it can resume after a reload.
             if (requestId) params?.onRequestId?.(requestId);
             if (!requestId) return submitData;

             const result = await this.pollForResult(requestId, 180, 3000, effectiveSignal);
             const audioUrl = result.outputs?.[0] || result.url || result.output?.url || result.audio?.url;
             analytics.trackGenerationComplete(params.model, 'music', true);
             return { ...result, url: audioUrl };
         } catch (error) {
             if (error.name === 'AbortError') throw new Error('Request cancelled by user');
             analytics.trackGenerationError(params.model, 'music', error);
             throw error;
         }
     }

     async generateVideoEffect(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const endpoint = 'generate_wan_ai_effects';
        analytics.trackGeneration(params.model, 'video-effect', { endpoint, effectName: params.name, studioType: params.studioType });

        // ─── Validate effect name against allowlist ───────────────────────
        if (!params.name || typeof params.name !== 'string' || !params.name.trim()) {
            throw new Error('generateVideoEffect requires a non-empty `name` (effect preset).');
        }
        const trimmedName = normalizeEffectName(params.name);
        if (!ALLOWED_WAN_EFFECT_NAMES.has(trimmedName)) {
            throw new Error(`Effect "${trimmedName}" is not supported by the API. Use a preset from the studio's effect list.`);
        }

        // ─── Validate & sanitize all parameters ──────────────────────────
        const validation = validateEffectParams(params, EFFECT_PARAM_SCHEMA);
        if (!validation.valid) {
            const firstError = validation.errors[0];
            throw new EffectParamError(firstError.message, firstError.field, firstError.code);
        }
        const p = validation.sanitized;

        // ─── Validate source media ───────────────────────────────────────
        if (!p.image_url && !p.video_url) {
            throw new Error('generateVideoEffect requires at least one source media (`image_url` or `video_url`).');
        }

        // ─── Apply endpoint-specific constraints ─────────────────────────
        // generate_wan_ai_effects only supports 480p/720p
        const resolution = validateResolution(p.resolution, ['480p', '720p']);
        const quality = validateQuality(p.quality, ['medium', 'high']);

        // ─── Build payload ───────────────────────────────────────────────
        const finalPayload = {};

        // Required / core fields
        finalPayload.name = trimmedName;
        if (p.image_url) finalPayload.image_url = p.image_url;
        if (p.video_url) finalPayload.video_url = p.video_url;
        if (p.prompt) finalPayload.prompt = p.prompt;
        if (p.negative_prompt) finalPayload.negative_prompt = p.negative_prompt;
        if (p.aspect_ratio) finalPayload.aspect_ratio = p.aspect_ratio;
        finalPayload.resolution = resolution;
        finalPayload.quality = quality;
        if (p.duration) finalPayload.duration = p.duration;

        // Advanced generation controls (forwarded when provided)
        // These are passed through to the backend if the endpoint supports them.
        // The proxy / backend should ignore unknown params gracefully.
        if (p.seed !== null && p.seed !== undefined && p.seed !== -1) {
            finalPayload.seed = p.seed;
        }
        if (p.guidance_scale !== undefined && p.guidance_scale !== 7.5) {
            finalPayload.guidance_scale = p.guidance_scale;
        }
        if (p.steps !== undefined && p.steps !== 20) {
            finalPayload.steps = p.steps;
        }
        if (p.denoise_strength !== undefined && p.denoise_strength !== 0.7) {
            finalPayload.denoise_strength = p.denoise_strength;
        }
        if (p.effect_strength !== undefined && p.effect_strength !== 1.0) {
            finalPayload.strength = p.effect_strength;
        }
        if (p.cfg_scale !== undefined && p.cfg_scale !== 0.5) {
            finalPayload.cfg_scale = p.cfg_scale;
        }
        if (p.prompt_extend) {
            finalPayload.prompt_extend = true;
        }

        // Multimodal references (Phase 0)
        if (params.reference_images?.length) finalPayload.reference_images = params.reference_images;
        if (params.reference_videos?.length) finalPayload.reference_videos = params.reference_videos;
        if (params.reference_audios?.length) finalPayload.reference_audios = params.reference_audios;
        if (params.last_image_url) finalPayload.last_image_url = params.last_image_url;
        if (params.sheet_url) finalPayload.sheet_url = params.sheet_url;

        try {
            const response = await fetch(this.proxyUrl, {
                method: 'POST',
                headers: this._getMuapiHeaders(),
                body: JSON.stringify({
                    endpoint,
                    params: finalPayload,
                    generationType: 'video',
                    studioType: params.studioType || 'video'
                }),
                 signal: effectiveSignal
             });

             if (!response.ok) {
                 const errText = await response.text();
                 throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
             }

             const submitData = await response.json();
             this.validateResponse(submitData, 'submit');

             const requestId = submitData.request_id || submitData.id;
             // Lets studios persist the job so it can resume after a reload.
             if (requestId) params?.onRequestId?.(requestId);
             if (!requestId) {
               const videoUrl = submitData.outputs?.[0] || submitData.url || submitData.output?.url || submitData.video?.url;
               return { ...submitData, url: videoUrl };
             }

             const result = await this.pollForResult(requestId, 120, 2000, effectiveSignal);
             const videoUrl = result.outputs?.[0] || result.url || result.output?.url || result.video?.url;
             analytics.trackGenerationComplete(params.model, 'video-effect', true);
             return { ...result, url: videoUrl };
         } catch (error) {
             if (error.name === 'AbortError') throw new Error('Request cancelled by user');
             analytics.trackGenerationError(params.model, 'video-effect', error);
             throw error;
         }
     }

     async listAssets(params, signal) {
        const effectiveSignal = signal ?? params?.signal;
        // NOTE: asset listing is a FIRST-PARTY SmartVideo service, NOT a
        // muapi endpoint (muapi exposes no asset-list route). Route to the
        // app's own backend, never the muapi proxy.
        const base = this.proxyUrl.replace(/\/functions\/v1\/muapi-proxy$/, '') || import.meta.env.VITE_SUPABASE_URL;
        if (!base) {
            throw new Error('App backend URL not configured');
        }
        const finalPayload = {};

        if (params.project) finalPayload.project = params.project;
        if (params.category) finalPayload.category = params.category;
        if (params.type) finalPayload.type = params.type;

        try {
             const response = await fetch(`${base}/functions/v1/assets`, {
                 method: 'POST',
                 headers: this._getMuapiHeaders(),
                 body: JSON.stringify(finalPayload),
                 signal: effectiveSignal
             });

            if (!response.ok) {
                const errText = await response.text();
                throw new Error(`Asset Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
            }

            const data = await response.json();
            this.validateResponse(data, 'list');
            return data;
        } catch (error) {
            if (error.name === 'AbortError') throw new Error('Request cancelled by user');
            throw error;
        }
    }

    // ─── Open-Pomelli helpers (Brand Studio) ─────────────────────────────
    // Port of Open-Pomelli's src/lib/muapi.ts: submit through the proxy, poll
    // the prediction, and pull text or a media URL out of the result. The
    // brand libs (brandAnalyzer, campaignGenerator, photoStudio) call these.

    async _runPrediction(endpoint, params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const submit = await this.makeRequest(endpoint, params, signal);
        const requestId = submit?.request_id || submit?.id;
        if (!requestId) return submit;
        return this.pollForResult(requestId, 120, 2500, signal);
    }

    static extractText(r) {
        if (!r) return '';
        if (typeof r === 'string') return r;
        for (const k of ['result', 'text', 'output', 'content']) {
            if (typeof r[k] === 'string') return r[k];
        }
        if (Array.isArray(r.outputs) && typeof r.outputs[0] === 'string') return r.outputs[0];
        if (r.output && typeof r.output.text === 'string') return r.output.text;
        return JSON.stringify(r);
    }

    static extractMediaUrl(r) {
        if (!r) return null;
        for (const list of [r.images, r.outputs]) {
            if (Array.isArray(list) && typeof list[0] === 'string') return list[0];
        }
        for (const k of ['url', 'image_url', 'video_url', 'output_url']) {
            if (typeof r[k] === 'string') return r[k];
        }
        if (r.output?.url) return r.output.url;
        if (r.video?.url) return r.video.url;
        if (typeof r.result === 'string' && r.result.startsWith('http')) return r.result;
        return null;
    }

    // MuAPI dashed GPT-6 ids: gpt-6-luna is the cheap text model (no image
    // input); gpt-6-1-sol accepts `image_url`, so vision defaults to it.
    async text(prompt, model = 'gpt-6-luna', signal) {
        return MuapiClient.extractText(await this._runPrediction(model, { prompt }, signal));
    }

    async vision(prompt, imageUrl, model = 'gpt-6-1-sol', signal) {
        return MuapiClient.extractText(await this._runPrediction(model, { prompt, image_url: imageUrl }, signal));
    }

    async imageEdit2(prompt, imagesList, opts = {}, signal) {
        const r = await this._runPrediction('nano-banana-2-edit', {
            prompt,
            images_list: imagesList,
            aspect_ratio: opts.aspectRatio ?? 'Auto',
            resolution: opts.resolution ?? '2k',
            output_format: opts.outputFormat ?? 'png',
        }, signal);
        return MuapiClient.extractMediaUrl(r);
    }

    // nano-banana text-to-image (Open-Pomelli `muapi.image`).
    async image(prompt, aspectRatio = '1:1', signal) {
        const r = await this._runPrediction('nano-banana', { prompt, aspect_ratio: aspectRatio }, signal);
        const url = MuapiClient.extractMediaUrl(r);
        if (!url) throw new Error('No image URL in response');
        return url;
    }

    // nano-banana-edit with reference images, e.g. the brand logo (Open-Pomelli `muapi.imageEdit`).
    async imageEdit(prompt, imagesList, aspectRatio = 'Auto', signal) {
        const r = await this._runPrediction('nano-banana-edit', {
            prompt,
            images_list: imagesList,
            aspect_ratio: aspectRatio,
        }, signal);
        const url = MuapiClient.extractMediaUrl(r);
        if (!url) throw new Error('No image URL in response');
        return url;
    }

    async image2(prompt, opts = {}, signal) {
        const r = await this._runPrediction('nano-banana-2', {
            prompt,
            aspect_ratio: opts.aspectRatio ?? '1:1',
            resolution: opts.resolution ?? '2k',
            output_format: opts.outputFormat ?? 'png',
        }, signal);
        return MuapiClient.extractMediaUrl(r);
    }

    async videoI2V(prompt, imageUrl, opts = {}, signal) {
        const r = await this._runPrediction('seedance-lite-i2v', {
            prompt,
            image_url: imageUrl,
            resolution: opts.resolution ?? '480p',
            duration: normalizeSeedanceLiteDuration(opts.duration),
        }, signal);
        return MuapiClient.extractMediaUrl(r);
    }

    /** Upload a base64/data-URL or Blob (e.g. a site screenshot) and return its URL. */
    async uploadBrandAsset(data, filename = 'asset.png', contentType = 'image/png') {
        let blob = data;
        if (typeof data === 'string') {
            const b64 = data.includes(',') ? data.split(',')[1] : data;
            const bin = atob(b64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            blob = new Blob([bytes], { type: contentType });
        }
        const file = typeof File !== 'undefined' ? new File([blob], filename, { type: contentType }) : blob;
        return this.uploadFile(file);
    }

    async makeRequest(endpoint, params, signal) {
        if (!endpoint || typeof endpoint !== 'string') {
            throw new Error('Endpoint is required for makeRequest');
        }

        try {
            const response = await fetch(this.proxyUrl, {
                method: 'POST',
                headers: this._getMuapiHeaders(),
                body: JSON.stringify({
                    endpoint,
                    params: params || {},
                    generationType: 'custom',
                    studioType: 'custom'
                }),
                signal
            });

            if (!response.ok) {
                const errText = await response.text();
                throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
            }

            const data = await response.json();
            this.validateResponse(data, 'custom');

            // NEW: Validate output integrity for direct-return custom endpoints
            try {
              checkOutputIntegrity(data);
            } catch (integrityError) {
              throw new Error(
                `Received a placeholder or demo result instead of a unique generation. ` +
                `This usually means your MuAPI key is in sandbox mode or has no credits. ` +
                `Please check your key at https://muapi.ai/access-keys. ` +
                `(detected URL: ${integrityError.url})`
              );
            }

            return data;
        } catch (error) {
            if (error.name === 'AbortError') throw new Error('Request cancelled by user');
            throw error;
        }
    }

    // Generic JSON passthrough to the muapi proxy for non-generation
    // endpoints (social publishing, result polling, account management).
    // `generationType` maps to the proxy's GET/POST decision: 'list' and
    // 'poll' become GET; anything else (e.g. 'social') becomes POST.
    async proxyJson(endpoint, { method = 'POST', params = {}, generationType, apiMethod } = {}, signal) {
        if (!endpoint || typeof endpoint !== 'string') {
            throw new Error('Endpoint is required for proxyJson');
        }
        const resolvedGenerationType = generationType || (method === 'GET' ? 'list' : 'social');

        const body = {
            endpoint,
            params: params || {},
            generationType: resolvedGenerationType,
            studioType: 'social',
        };
        // Optional upstream HTTP method (e.g. 'PATCH' / 'DELETE') for account
        // management endpoints that the edge proxy forwards verbatim.
        if (apiMethod) body.apiMethod = apiMethod;

        try {
            // The proxy has no server-side key: it forwards the user's own Muapi
            // key, so the key header has to go out with every social call.
            const response = await fetch(this.proxyUrl, {
                method: 'POST',
                headers: this._getMuapiHeaders(),
                body: JSON.stringify(body),
                signal,
            });

            if (!response.ok) {
                const errText = await response.text();
                throw new Error(`Social API failed: ${response.status} ${response.statusText} - ${errText.slice(0, 200)}`);
            }

            const data = await response.json();
            if (data && data.error) {
                // The parsed answer rides on the error so a caller that polls can tell a finished-and-failed prediction (status `failed` or
                // `error` with an `error` text) from a transient fault, instead of re-polling a failure for minutes.
                throw Object.assign(new Error(`Social API error: ${data.error}${data.details ? ` — ${data.details}` : ''}`), { data });
            }

            // NEW: Validate output integrity for passthrough responses
            try {
              checkOutputIntegrity(data);
            } catch (integrityError) {
              throw new Error(
                `Received a placeholder or demo result instead of a unique generation. ` +
                `This usually means your MuAPI key is in sandbox mode or has no credits. ` +
                `Please check your key at https://muapi.ai/access-keys. ` +
                `(detected URL: ${integrityError.url})`
              );
            }

            return data;
        } catch (error) {
            if (error.name === 'AbortError') throw new Error('Request cancelled by user');
            throw error;
        }
    }

    async generateText(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const modelInfo = getTextModelById(params.model);
        const endpoint = modelInfo?.endpoint || params.model || 'text';
        analytics.trackGeneration(params.model, 'text', { endpoint });
        const finalPayload = {};

        if (params.model) finalPayload.model = params.model;
        if (params.prompt) finalPayload.prompt = params.prompt;
        if (params.system_prompt) finalPayload.system_prompt = params.system_prompt;
        if (params.temperature) finalPayload.temperature = params.temperature;
        if (params.max_tokens) finalPayload.max_tokens = params.max_tokens;

         try {
             const response = await fetch(this.proxyUrl, {
                 method: 'POST',
                 headers: this._getMuapiHeaders(),
                 body: JSON.stringify({
                     endpoint,
                     params: finalPayload,
                     generationType: 'text',
                     studioType: 'chat'
                 }),
                 signal: effectiveSignal
             });

            if (!response.ok) {
                const errText = await response.text();
                throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
            }

            const data = await response.json();
            this.validateResponse(data, 'text');

            // NEW: Validate output integrity for direct-return text/specialized endpoints
            try {
              checkOutputIntegrity(data);
            } catch (integrityError) {
              throw new Error(
                `Received a placeholder or demo result instead of a unique generation. ` +
                `This usually means your MuAPI key is in sandbox mode or has no credits. ` +
                `Please check your key at https://muapi.ai/access-keys. ` +
                `(detected URL: ${integrityError.url})`
              );
            }

            analytics.trackGenerationComplete(params.model, 'text', true);
            return data;
        } catch (error) {
            if (error.name === 'AbortError') {
                throw new Error('Request cancelled by user');
            }
            analytics.trackGenerationError(params.model, 'text', error);
            throw error;
        }
    }

    async generateTextStream(params, signal, onDelta, onDone, onError) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const modelInfo = getTextModelById(params.model);
        const endpoint = modelInfo?.endpoint || params.model || 'text';
        analytics.trackGeneration(params.model, 'text', { endpoint });

        const finalPayload = {};
        if (params.model) finalPayload.model = params.model;
        if (params.prompt) finalPayload.prompt = params.prompt;
        if (params.system_prompt) finalPayload.system_prompt = params.system_prompt;
        if (params.temperature) finalPayload.temperature = params.temperature;
        if (params.max_tokens) finalPayload.max_tokens = params.max_tokens;

        try {
            const response = await fetch(this.proxyUrl, {
                method: 'POST',
                headers: this._getMuapiHeaders(),
                body: JSON.stringify({
                    endpoint,
                    params: finalPayload,
                    generationType: 'text',
                    studioType: 'chat',
                    stream: true,
                }),
                signal,
            });

            if (!response.ok) {
                const errText = await response.text();
                throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
            }

            const contentType = response.headers.get('content-type') || '';
            if (contentType.includes('text/event-stream') || contentType.includes('application/octet-stream')) {
                const reader = response.body.getReader();
                const decoder = new TextDecoder();
                let buffer = '';
                let fullText = '';

                while (true) {
                    const { done, value } = await reader.read();
                    if (done) {
                        onDone && onDone(fullText);
                        return;
                    }
                    buffer += decoder.decode(value, { stream: true });
                    const lines = buffer.split('\n');
                    buffer = lines.pop() || '';
                    for (const line of lines) {
                        if (line.startsWith('data: ')) {
                            const data = line.slice(6).trim();
                            if (data === '[DONE]') {
                                return;
                            }
                            try {
                                const parsed = JSON.parse(data);
                                const delta = parsed.choices?.[0]?.delta?.content || parsed.text || parsed.delta || '';
                                if (delta) {
                                    fullText += delta;
                                    onDelta && onDelta(delta);
                                }
                            } catch { /* skip unparseable */ }
                        }
                    }
                }
            }

            const data = await response.json();
            this.validateResponse(data, 'text');
            analytics.trackGenerationComplete(params.model, 'text', true);
            const text = data.text || data.output?.text || data.response || '';
            onDone && onDone(text);
            return data;
        } catch (error) {
            if (error.name === 'AbortError') throw new Error('Request cancelled by user');
            analytics.trackGenerationError(params.model, 'text', error);
            throw error;
        }
    }

    async trainLora(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const modelInfo = getTrainingModelById(params.model);
        const endpoint = modelInfo?.endpoint || params.model || 'flux-lora-trainer';
        analytics.trackGeneration(params.model, 'train', { endpoint });
        const finalPayload = {};

        if (params.name) finalPayload.name = params.name;
        if (params.images) finalPayload.images = params.images;
        if (params.trigger_word) finalPayload.trigger_word = params.trigger_word;
        if (params.epochs) finalPayload.epochs = params.epochs;

        try {
            const response = await fetch(this.proxyUrl, {
                method: 'POST',
                headers: this._getMuapiHeaders(),
                body: JSON.stringify({
                    endpoint,
                    params: finalPayload,
                    generationType: 'train',
                    studioType: 'training'
                }),
                signal
            });

            if (!response.ok) {
                const errText = await response.text();
                throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
            }

            const submitData = await response.json();
            this.validateResponse(submitData, 'submit');

            const requestId = submitData.request_id || submitData.id;
            // Lets studios persist the job so it can resume after a reload.
            if (requestId) params?.onRequestId?.(requestId);
            if (!requestId) return submitData;

            const result = await this.pollForResult(requestId, 300, 5000, signal);
            analytics.trackGenerationComplete(params.model, 'train', true);
            return result;
        } catch (error) {
            if (error.name === 'AbortError') {
                throw new Error('Request cancelled by user');
            }
            analytics.trackGenerationError(params.model, 'train', error);
            throw error;
        }
    }

    async processVideoTool(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const modelInfo = getVideoToolById(params.model);
        const endpoint = modelInfo?.endpoint || params.model || 'video-tool';
        analytics.trackGeneration(params.model, 'video-tool', { endpoint });
        const finalPayload = {};

        if (params.model) finalPayload.model = params.model;
        if (params.video_url) finalPayload.video_url = params.video_url;
        if (params.image_url) finalPayload.image_url = params.image_url;
        if (params.prompt) finalPayload.prompt = params.prompt;
        // A local-only (data:) thumbnail is a studio preview, not a hosted URL the API can use.
        if (params.thumbnail_url && !String(params.thumbnail_url).startsWith('data:')) finalPayload.thumbnail_url = params.thumbnail_url;
        if (params.webhook_url) finalPayload.webhook_url = params.webhook_url;

        // Native audio
        if (params.native_audio) finalPayload.native_audio = params.native_audio;

        // Multimodal references (Phase 0)
        if (params.reference_images?.length) finalPayload.reference_images = params.reference_images;
        if (params.reference_videos?.length) finalPayload.reference_videos = params.reference_videos;
        if (params.reference_audios?.length) finalPayload.reference_audios = params.reference_audios;
        if (params.last_image_url) finalPayload.last_image_url = params.last_image_url;
        if (params.sheet_url) finalPayload.sheet_url = params.sheet_url;

        // Forward any model-specific input fields that weren't already handled.
        const modelInputKeys = new Set(
            Object.keys(modelInfo?.inputs || {}).map(k => k.trim())
        );
        // Options the video-tool capability table declares (e.g. translate's target `language`)
        // are not always listed in the model's own `inputs`, so allow them too.
        for (const def of getVideoToolOptionDefinitions(modelInfo)) modelInputKeys.add(def.key);
        const alreadyForwarded = new Set([
            'model', 'video_url', 'image_url', 'prompt', 'thumbnail_url', 'webhook_url',
            'native_audio', 'reference_images', 'reference_videos', 'reference_audios',
            'last_image_url', 'sheet_url', 'signal',
            'name', 'negative_prompt', 'seed', 'guidance_scale', 'steps',
            'denoise_strength', 'effect_strength', 'cfg_scale', 'prompt_extend',
            'first_frame_url', 'last_frame_url', 'character_consistency',
        ]);
        for (const [key, value] of Object.entries(params)) {
            if (alreadyForwarded.has(key)) continue;
            if (!modelInputKeys.has(key)) continue;
            if (value === undefined || value === null || value === '') continue;
            finalPayload[key] = value;
        }

        try {
            const response = await fetch(this.proxyUrl, {
                method: 'POST',
                headers: this._getMuapiHeaders(),
                body: JSON.stringify({
                    endpoint,
                    params: finalPayload,
                    generationType: 'video-tool',
                    studioType: 'video-tools'
                }),
                signal: effectiveSignal
            });

            if (!response.ok) {
                const errText = await response.text();
                throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
            }

            const submitData = await response.json();
            this.validateResponse(submitData, 'submit');

            const requestId = submitData.request_id || submitData.id;
            // Lets studios persist the job so it can resume after a reload.
            if (requestId) params?.onRequestId?.(requestId);
            if (!requestId) return submitData;

            const result = await this.pollForResult(requestId, 120, 2000, effectiveSignal);
            const videoUrl = result.outputs?.[0] || result.url || result.output?.url;
            analytics.trackGenerationComplete(params.model, 'video-tool', true);
            return { ...result, url: videoUrl };
        } catch (error) {
            if (error.name === 'AbortError') {
                throw new Error('Request cancelled by user');
            }
            analytics.trackGenerationError(params.model, 'video-tool', error);
            throw error;
        }
    }

    async processLipSync(params, signal) {
        this._requireMuapiKey();
        await acquireRateLimitToken();
        const effectiveSignal = signal ?? params?.signal;
        const modelInfo = getLipSyncModelById(params.model);
        const endpoint = modelInfo?.endpoint || params.model;
        analytics.trackGeneration(params.model, 'lipsync', { endpoint });

        if (signal?.aborted) {
            throw new Error('Request cancelled by user');
        }

        const { controllerRequestId, signal: controlledSignal } = this._createRequestController(effectiveSignal);

        const finalPayload = {};

        if (params.audio_url) finalPayload.audio_url = params.audio_url;
        if (params.image_url) finalPayload.image_url = params.image_url;
        if (params.video_url) finalPayload.video_url = params.video_url;
        if (params.prompt) finalPayload.prompt = params.prompt;
        if (params.resolution) finalPayload.resolution = params.resolution;
        if (params.seed !== undefined && params.seed !== -1) finalPayload.seed = params.seed;
        if (params.webhook_url) finalPayload.webhook_url = params.webhook_url;

        // Multimodal references (Phase 0)
        if (params.reference_images?.length) finalPayload.reference_images = params.reference_images;
        if (params.reference_videos?.length) finalPayload.reference_videos = params.reference_videos;
        if (params.reference_audios?.length) finalPayload.reference_audios = params.reference_audios;
        if (params.last_image_url) finalPayload.last_image_url = params.last_image_url;
        if (params.sheet_url) finalPayload.sheet_url = params.sheet_url;

        // Native audio (Phase 7)
        if (params.native_audio) finalPayload.native_audio = params.native_audio;

        // Forward any model-specific input fields that weren't already handled.
        const modelInputKeys = new Set(
            Object.keys(modelInfo?.inputs || {}).map(k => k.trim())
        );
        const alreadyForwarded = new Set([
            'audio_url', 'image_url', 'video_url', 'prompt', 'resolution', 'seed',
            'webhook_url', 'native_audio', 'reference_images', 'reference_videos',
            'reference_audios', 'last_image_url', 'sheet_url', 'signal',
            'mode', 'separate_vocal', 'open_scenedet', 'align_audio',
            'align_audio_reverse', 'templ_start_seconds',
            'name', 'negative_prompt', 'guidance_scale', 'steps',
            'denoise_strength', 'effect_strength', 'cfg_scale', 'prompt_extend',
            'first_frame_url', 'last_frame_url', 'character_consistency',
        ]);
        for (const [key, value] of Object.entries(params)) {
            if (alreadyForwarded.has(key)) continue;
            if (!modelInputKeys.has(key)) continue;
            if (value === undefined || value === null || value === '') continue;
            finalPayload[key] = value;
        }

         try {
             const response = await fetch(this.proxyUrl, {
                 method: 'POST',
                 headers: this._getMuapiHeaders(),
                 body: JSON.stringify({
                     endpoint,
                     params: finalPayload,
                      generationType: 'lipsync',
                      studioType: 'lipsync'
                  }),
                  signal: controlledSignal
              });

             if (!response.ok) {
                 const errText = await response.text();
                 throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
             }

             const submitData = await response.json();
             this.validateResponse(submitData, 'submit');

              const requestId = submitData.request_id || submitData.id;
              // Lets studios persist the job so it can resume after a reload.
              if (requestId) params?.onRequestId?.(requestId);
              if (!requestId) {
                const videoUrl = submitData.outputs?.[0] || submitData.url || submitData.output?.url;
                return { ...submitData, url: videoUrl };
              }

              if (params.onRequestId) params.onRequestId(requestId);

              const result = await this.pollForResult(requestId, 900, 2000, controlledSignal);
              const videoUrl = result.outputs?.[0] || result.url || result.output?.url;
              analytics.trackGenerationComplete(params.model, 'lipsync', true);
              return { ...result, url: videoUrl };
          } catch (error) {
              if (error.name === 'AbortError') {
                  throw new Error('Request cancelled by user');
              }
              analytics.trackGenerationError(params.model, 'lipsync', error);
              throw error;
          } finally {
              this.activeControllers.delete(controllerRequestId);
          }
      }

     getDimensionsFromAR(ar) {
        switch (ar) {
            case '1:1': return [1024, 1024];
            case '16:9': return [1280, 720];
            case '9:16': return [720, 1280];
            case '4:3': return [1152, 864];
            case '3:2': return [1216, 832];
            case '21:9': return [1536, 640];
            default: return [1024, 1024];
        }
    }

    // Low-level primitives for GenerationService / MuAPIProvider compatibility
    async submitOnly(endpoint, payload, key, generationType = 'video', studioType = 'video') {
        const url = this.proxyUrl;
        const response = await fetch(url, {
            method: 'POST',
            headers: this._getMuapiHeaders(),
            body: JSON.stringify({
                endpoint,
                params: payload,
                generationType,
                studioType
            })
        });
        if (!response.ok) {
            const errText = await response.text();
            throw new Error(`API Request Failed: ${response.status} ${response.statusText} - ${errText.slice(0, 100)}`);
        }
        const submitData = await response.json();
        const requestId = submitData.request_id || submitData.id || null;
        return { requestId, submitData };
    }

    async checkStatus(requestId, key) {
        if (!requestId) {
            return { status: 'failed', error: 'No requestId provided' };
        }
        const url = this.proxyUrl;
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: this._getMuapiHeaders(),
                body: JSON.stringify({
                    endpoint: `predictions/${requestId}/result`,
                    params: {},
                    generationType: 'poll'
                })
            });
            if (!response.ok) {
                if (response.status >= 500) {
                    return { status: 'processing', error: `Server error: ${response.status}`, retryable: true };
                }
                if (response.status === 404) {
                    return { status: 'failed', error: 'Request not found - may have expired' };
                }
                const errText = await response.text();
                return { status: 'failed', error: `Poll Failed: ${response.status} - ${errText.slice(0, 100)}` };
            }
            const data = await response.json();
            const status = (data.status || '').toLowerCase();
            const outputUrl = data.outputs?.[0] || data.url || data.output?.url || null;
            if (status === 'completed' || status === 'succeeded' || status === 'success') {
                return { status: 'completed', url: outputUrl, data, progress: 100 };
            }
            if (status === 'failed' || status === 'error') {
                return { status: 'failed', error: data.error || 'Generation failed', data };
            }
            const progress = data.progress != null ? data.progress : 50;
            return { status: 'processing', progress, data, url: null };
        } catch (error) {
            return { status: 'failed', error: error.message || 'Poll request failed', retryable: true };
        }
    }

    async downloadResult(url) {
        if (!url) return null;
        try {
            const response = await fetch(url);
            if (!response.ok) return null;
            return await response.blob();
        } catch (e) {
            return null;
        }
    }
}

export default MuapiClient;

export const muapi = new MuapiClient();

// Low-level standalone wrappers for GenerationService / MuAPIProvider tests and compatibility.
// These delegate to the singleton muapi instance so existing mocks in tests keep working.
export async function submitOnly(endpoint, payload, key, generationType, studioType) {
    return muapi.submitOnly(endpoint, payload, key, generationType, studioType);
}

export async function checkStatus(requestId, key) {
    return muapi.checkStatus(requestId, key);
}

export async function downloadResult(url) {
    return muapi.downloadResult(url);
}

