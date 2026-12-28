// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { audioModels, getAudioModelById } from '../lib/models.js';
import { muapi } from '../lib/muapi.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';

vi.mock('../lib/clerkEntitlements.js', async (o) => ({ ...(await o()), requireEntitlement: async () => true }));

let sent;
beforeEach(() => {
  sent = [];
  apiKeyManager.getMuapiKey = () => 'k';
  apiKeyManager.getKey = () => 'k';
  muapi._requireMuapiKey = () => {};
  muapi._getMuapiHeaders = () => ({});
  vi.stubGlobal('fetch', vi.fn(async (url, o) => {
    if (String(o?.body || '').includes('"endpoint"')) {
      sent.push(JSON.parse(o.body));
      return { ok: false, status: 500, statusText: 'test', text: async () => '' };
    }
    return { ok: true, json: async () => ({}), text: async () => '' };
  }));
});
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; localStorage.clear(); });

const sample = (schema) => {
  if (schema.enum) return typeof schema.enum[0] === 'object' ? schema.enum[0].value : schema.enum[0];
  if (schema.type === 'array') return schema.items?.type === 'object' ? [{ text: 'hi' }] : ['https://x/a.mp3'];
  if (schema.type === 'boolean') return false;
  return ['int', 'integer', 'float', 'number'].includes(schema.type) ? (schema.minValue ?? 0) : 'x';
};
const send = async (params) => { await muapi.generateAudio(params).catch(() => {}); return sent.at(-1).params; };

describe('generateAudio sends every setting a model declares', () => {
  for (const model of audioModels.filter((m) => m.inputs)) {
    it(model.id, async () => {
      const settings = Object.fromEntries(Object.entries(model.inputs).filter(([k]) => k !== 'model').map(([k, s]) => [k, sample(s)]));
      const body = await send({ ...settings, model: model.id });
      expect(body).toMatchObject(settings);
      // A model with its own `model` setting (the Suno version) gets that, not our internal id.
      expect(body.model).toBe(model.inputs.model ? model.inputs.model.default : model.id);
    });
  }
  it('fills a required setting from its default, and sends nothing for blank ones', async () => {
    const body = await send({ model: 'suno-add-vocals', title: '', negative_tags: '' });
    expect(body.title).toBe('New Vocal Track');
    expect(body).not.toHaveProperty('negative_tags');
  });
  it('turns comma-separated reference audio into a list', async () => {
    const body = await send({ model: 'suno-generate-mashup', audios_list: 'https://x/a.mp3, https://x/b.mp3' });
    expect(body.audios_list).toEqual(['https://x/a.mp3', 'https://x/b.mp3']);
  });
});

describe('Audio Studio form', () => {
  const mount = async (selectedModelId) => {
    localStorage.setItem('hg_audio_studio_persistent', JSON.stringify({ selectedModelId }));
    const { AudioStudio } = await import('../components/AudioStudio.js');
    return document.body.appendChild(AudioStudio());
  };
  const type = (input, value) => { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
  const generate = async (el) => {
    [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Generate Audio').click();
    await vi.waitFor(() => expect(sent.length).toBe(1));
    return sent[0].params;
  };

  it('collects speakers and lines as lists', async () => {
    const el = await mount('gemini-2-5-pro-tts');
    for (const [key, field, value] of [['speakers', 'speaker_id', 'Speaker 1'], ['dialogue_turns', 'text', 'Hello']]) {
      const list = el.querySelector(`[data-list="${key}"]`);
      list.querySelector('[data-add-row]').click();
      if (field !== 'speaker_id') type(list.querySelector(`[data-field="${field}"]`), value);
    }
    const body = await generate(el);
    expect(body.speakers[0]).toMatchObject({ speaker_id: 'Speaker 1' });
    expect(body.dialogue_turns[0]).toMatchObject({ speaker_id: 'Speaker 1', text: 'Hello' });
  });
  it('lets you type a custom voice ID where the model allows it', async () => {
    const el = await mount('elevenlabs-text-to-dialogue-v3');
    const list = el.querySelector('[data-list="dialogue"]');
    list.querySelector('[data-add-row]').click();
    const voice = list.querySelector('[data-field="voice_id"]');
    expect(voice.tagName).toBe('INPUT');
    expect(voice.list.options.length).toBeGreaterThan(0);
    type(voice, 'my-own-voice');
    type(list.querySelector('[data-field="text"]'), 'Hello');
    expect((await generate(el)).dialogue[0].voice_id).toBe('my-own-voice');
  });
  it('never gives a new speaker an ID already in use', async () => {
    const el = await mount('gemini-2-5-pro-tts');
    const list = el.querySelector('[data-list="speakers"]');
    const add = () => list.querySelector('[data-add-row]').click();
    add(); add();
    [...list.querySelectorAll('button')].find((b) => b.textContent === 'Remove').click();
    add();
    const ids = [...list.querySelectorAll('[data-field="speaker_id"]')].map((i) => i.value);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('flips a switch that starts on', async () => {
    const el = await mount('suno-generate-mashup');
    const toggle = el.querySelector('[data-toggle="instrumental"]');
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    toggle.click();
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });
  it('does not ask for a prompt from a model that takes none', async () => {
    const el = await mount('suno-convert-to-wav');
    for (const key of ['task_id', 'audio_id']) {
      const title = getAudioModelById('suno-convert-to-wav').inputs[key].title || key;
      const label = [...el.querySelectorAll('label')].find((l) => l.textContent === title);
      type(label.parentElement.querySelector('input'), 'abc');
    }
    expect(await generate(el)).toMatchObject({ task_id: 'abc', audio_id: 'abc' });
  });
});
