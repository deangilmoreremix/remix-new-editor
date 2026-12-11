// @vitest-environment jsdom
// Every image-editing model the Edit Studio offers, run through the real muapi
// client with the default settings the studio sends. A model whose own default
// is rejected (or whose image never reaches the request) fails here.

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { MuapiClient } from '../lib/muapi.js';
import { EDIT_TOOLS, getSchemaControls } from '../components/EditStudio.js';
import { getModelSpec } from '../components/edit/editModels.js';
import { isFreeEditTool } from '../lib/freeImageEdit/index.js';

vi.mock('../lib/supabase.js', () => ({ uploadFileToStorage: vi.fn() }));
vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));

const IMG = 'https://cdn.example.com/photo.png';
const SECOND = 'https://cdn.example.com/second.png';

// What the studio would send for a model left on its defaults.
function studioParams(tool, modelId) {
  const spec = getModelSpec(modelId);
  const params = { model: modelId };
  const images = [IMG, IMG + '?2', IMG + '?3'].slice(0, spec.maxImages);
  if (spec.sourceKey === 'images_list') params.images_list = images;
  else if (spec.sourceKey === 'reference_images') params.reference_images = images;
  else params.image_url = images[0];
  if (spec.promptKey) params[spec.promptKey] = 'a test prompt';
  if (tool.secondary) params[tool.secondary.key] = SECOND;
  const handWritten = modelId === tool.id ? (tool.controls || []) : [];
  for (const control of [...handWritten, ...getSchemaControls(tool, modelId)]) {
    if (control.type === 'text') continue;
    let value = control.default;
    if (control.type === 'select' && control.options.every((opt) => typeof opt === 'number')) value = Number(value);
    params[control.key] = value;
  }
  return params;
}

// On-device tools (Remove object, Remove background, Reframe, Watermark, and Upscale since #407) never call the
// API, so they are not API cases here.
const LOCAL_TOOLS = EDIT_TOOLS.filter((tool) => tool.local);
const CASES = EDIT_TOOLS.filter((tool) => !tool.local).flatMap((tool) => (tool.models?.length ? tool.models : [tool.id]).map((id) => [tool.slug, id, tool]));

describe('every editing model runs with the studio defaults', () => {
  let client;
  let sent;
  beforeEach(async () => {
    sent = [];
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
      sent.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ outputs: ['https://cdn.example.com/out.png'] }), text: async () => '' };
    }));
    client = new MuapiClient();
    await client.apiKeyManager.setMuapiKey('test-muapi-key');
  });
  afterEach(() => vi.unstubAllGlobals());

  test('covers all 16 tools and every model they list', () => {
    expect(EDIT_TOOLS).toHaveLength(16);
    // Every local tool really runs on the device, so leaving it out here hides no API path.
    expect(LOCAL_TOOLS.map((tool) => tool.slug)).toEqual(['remove-object', 'remove-background', 'reframe', 'add-watermark', 'upscale']);
    for (const tool of LOCAL_TOOLS) expect(isFreeEditTool(tool.slug), tool.slug).toBe(true);
    // 41 models inside the model-based tools + 6 single-model API tools.
    expect(CASES).toHaveLength(47);
    expect(CASES.some(([slug]) => LOCAL_TOOLS.some((tool) => tool.slug === slug))).toBe(false);
  });

  test.each(CASES)('%s: %s', async (_slug, modelId, tool) => {
    const params = studioParams(tool, modelId);
    await client.generateI2I(params);
    expect(sent).toHaveLength(1);
    const body = sent[0].params;
    // The image(s) arrived, under whichever field this model reads.
    const spec = getModelSpec(modelId);
    if (spec.sourceKey === 'reference_images') {
      expect(body.reference_images?.length).toBe(Math.min(spec.maxImages, 3));
    } else {
      const field = spec.sourceKey;
      const got = body[field] ?? body.image_url;
      expect(got, `${modelId} should receive its image under ${field}`).toBeTruthy();
      if (field === 'images_list') expect(body.images_list.length).toBe(Math.min(spec.maxImages, 3));
    }
    // A tool's second image arrived too.
    if (tool.secondary && modelId === tool.id) expect(body[tool.secondary.key]).toBe(SECOND);
    // The prompt arrived under the key the model reads.
    if (spec.promptKey) expect(body[spec.promptKey]).toBe('a test prompt');
  });
});
