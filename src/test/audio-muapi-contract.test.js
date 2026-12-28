// @vitest-environment jsdom
// Request bodies the Audio Studio sends, checked against MuAPI's openapi.json / llms.txt.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { audioModels, getAudioModelById } from '../lib/models.js';
import { muapi } from '../lib/muapi.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';

vi.mock('../lib/clerkEntitlements.js', async (o) => ({ ...(await o()), requireEntitlement: async () => true }));
const toasts = [];
vi.mock('../lib/loading.js', async (o) => ({ ...(await o()), showToast: (m) => toasts.push(String(m)) }));

let sent;
let reply;
beforeEach(() => {
  sent = [];
  toasts.length = 0;
  reply = () => ({ ok: false, status: 500, statusText: 'test', text: async () => '' });
  apiKeyManager.getMuapiKey = () => 'k';
  apiKeyManager.getKey = () => 'k';
  muapi._requireMuapiKey = () => {};
  muapi._getMuapiHeaders = () => ({});
  vi.stubGlobal('fetch', vi.fn(async (url, o) => {
    if (String(o?.body || '').includes('"endpoint"')) {
      const body = JSON.parse(o.body);
      sent.push(body);
      return reply(body);
    }
    return { ok: true, json: async () => ({}), text: async () => '' };
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = ''; localStorage.clear(); });

const URL1 = 'https://x/a.mp3';
const mount = async (selectedModelId, params) => {
  localStorage.setItem('hg_audio_studio_persistent', JSON.stringify({ selectedModelId, params }));
  localStorage.setItem('hg_audio_studio_persistent:2b', JSON.stringify({ selectedModelId, params }));
  const { AudioStudio } = await import('../components/AudioStudio.js');
  return document.body.appendChild(AudioStudio());
};
const type = (input, value) => { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
const prompt = (el, v) => type(el.querySelector('[data-studio-prompt]'), v);
const style = (el, v) => type(el.querySelector('[data-audio-style]'), v);
const click = (el) => el.querySelector('button[aria-label="Generate audio"]').click();
const generate = async (el) => {
  click(el);
  await vi.waitFor(() => expect(sent.length).toBe(1));
  return sent[0];
};
const blocked = async (el) => {
  click(el);
  await vi.waitFor(() => expect(toasts.length).toBeGreaterThan(0));
  expect(sent).toEqual([]);
  return toasts[0];
};

describe('MiniMax speech', () => {
  for (const id of ['minimax-speech-2.6-turbo', 'minimax-speech-2.6-hd']) {
    it(`${id} sends a documented voice_id, not voice`, async () => {
      const el = await mount(id);
      prompt(el, 'Hello');
      const { params } = await generate(el);
      expect(params.voice_id).toBe('Friendly_Person');
      expect(params).not.toHaveProperty('voice');
    });
  }
  it('sends a cloned voice ID typed by the user', async () => {
    const el = await mount('minimax-speech-2.6-hd');
    prompt(el, 'Hello');
    type(el.querySelector('[data-audio-custom-voice]'), 'MyVoice123');
    expect((await generate(el)).params.voice_id).toBe('MyVoice123');
  });
});

describe('MiniMax voice clone', () => {
  const params = { audio_url: URL1, custom_voice_id: 'MyVoice123', model_version: 'speech-2.6-hd' };
  it('sends the documented fields', async () => {
    const el = await mount('minimax-voice-clone', params);
    prompt(el, 'Preview text');
    const body = await generate(el);
    expect(body.endpoint).toBe('minimax-voice-clone');
    expect(body.params).toMatchObject({ audio_url: URL1, custom_voice_id: 'MyVoice123', model: 'speech-2.6-hd', prompt: 'Preview text' });
    expect(body.params).not.toHaveProperty('duration');
    expect(el.textContent).toContain('Custom Voice ID');
  });
  it('blocks a voice ID that breaks the documented format', async () => {
    const el = await mount('minimax-voice-clone', { ...params, custom_voice_id: 'short' });
    prompt(el, 'Preview text');
    expect(await blocked(el)).toMatch(/at least 8 characters/);
  });
  it('blocks without an audio sample', async () => {
    const el = await mount('minimax-voice-clone', { custom_voice_id: 'MyVoice123' });
    prompt(el, 'Preview text');
    expect(await blocked(el)).toMatch(/Voice Sample/);
  });
});

describe('Suno create / extend / remix', () => {
  for (const id of ['suno-create-music', 'suno-extend-music', 'suno-remix-music']) {
    const params = id === 'suno-create-music' ? {} : { audio_url: URL1 };
    it(`${id}: typed words are sung as lyrics`, async () => {
      const el = await mount(id, params);
      style(el, 'jazz');
      prompt(el, 'la la la');
      const body = await generate(el);
      expect(body.params).toMatchObject({ ...params, style: 'jazz', prompt: 'la la la', custom_mode: true, instrumental: false });
    });
    it(`${id}: an empty box makes an instrumental`, async () => {
      const el = await mount(id, params);
      style(el, 'jazz');
      const body = await generate(el);
      expect(body.params).toMatchObject({ instrumental: true, custom_mode: true });
      expect(body.params).not.toHaveProperty('prompt');
    });
    it(`${id}: blocks without a style`, async () => {
      const el = await mount(id, params);
      expect(await blocked(el)).toMatch(/Style/);
    });
  }
  it('a cloned voice ID is sent, and needs lyrics to sing', async () => {
    const el = await mount('suno-create-music');
    style(el, 'jazz');
    const voice = el.querySelector('[data-audio-field="persona_id"]');
    voice.value = 'voice-1';
    voice.dispatchEvent(new Event('input', { bubbles: true }));
    expect(await blocked(el)).toMatch(/lyrics/i);
    prompt(el, 'la la');
    const dbg = await generate(el);
    expect(dbg.params).toMatchObject({ persona_id: 'voice-1', persona_model: 'voice_persona', instrumental: false });
  });
  it('one click fills in the last cloned voice', async () => {
    localStorage.setItem('suno_last_voice_id', 'voice-9');
    const el = await mount('suno-create-music');
    style(el, 'jazz');
    prompt(el, 'la la');
    el.querySelector('[data-use-cloned-voice]').click();
    expect((await generate(el)).params.persona_id).toBe('voice-9');
  });
  it('extend has an audio upload and blocks without a track', async () => {
    const el = await mount('suno-extend-music');
    style(el, 'jazz');
    expect(el.textContent).toContain('Upload audio track');
    expect(await blocked(el)).toMatch(/Audio/);
  });
  it('add vocals has a style box and sends it', async () => {
    const el = await mount('suno-add-vocals', { audio_url: URL1 });
    expect(el.querySelector('[data-audio-style]').parentElement.classList.contains('hidden')).toBe(false);
    style(el, 'pop');
    prompt(el, 'lyrics here');
    expect((await generate(el)).params).toMatchObject({ style: 'pop', prompt: 'lyrics here', audio_url: URL1, title: 'New Vocal Track' });
  });
});

describe('flux-3-audio', () => {
  it('is gone (not in MuAPI\'s schema)', () => expect(getAudioModelById('flux-3-audio')).toBeUndefined());
});

describe('MMAudio duration', () => {
  it('has a 1-30 control instead of the 15-120s buttons', async () => {
    const el = await mount('mmaudio-v2-text-to-audio');
    prompt(el, 'rain');
    const slider = el.querySelector('#schema-controls input[type="range"]');
    expect([slider.min, slider.max]).toEqual(['1', '30']);
    expect(el.querySelector('[data-help="duration"]').parentElement.classList.contains('hidden')).toBe(true);
    expect((await generate(el)).params).not.toHaveProperty('duration');
  });
  it('clamps whatever a caller passes', async () => {
    for (const [given, want] of [[120, 30], [0.2, 1], [12, 12]]) {
      await muapi.generateAudio({ model: 'mmaudio-v2-text-to-audio', prompt: 'x', duration: given }).catch(() => {});
      expect(sent.at(-1).params.duration).toBe(want);
    }
  });
});

describe('mashup uploader', () => {
  it('keeps the first track when the second is uploaded', async () => {
    let n = 0;
    vi.doMock('../lib/muapiStudioMedia.js', async (o) => ({
      ...(await o()),
      ingestStudioUpload: async () => { n += 1; return { url: `https://x/${n}.mp3`, assetId: `a${n}` }; },
      resolveMuapiMediaRef: async (v) => (v && typeof v === 'object' ? v.url : v),
      resolveMuapiMediaRefs: async (list) => list.map((v) => (typeof v === 'object' ? v.url : v)),
    }));
    const el = await mount('suno-generate-mashup');
    for (let i = 0; i < 2; i += 1) {
      const input = el.querySelectorAll('#schema-controls input[type="file"]')[i];
      Object.defineProperty(input, 'files', { value: [new File(['a'], `t${i}.mp3`, { type: 'audio/mpeg' })] });
      input.dispatchEvent(new Event('change'));
      await vi.waitFor(() => expect(el.querySelector('#schema-controls').textContent.match(/Ready to generate/g)).toHaveLength(i + 1));
    }
    expect((await generate(el)).params.audios_list).toEqual(['https://x/1.mp3', 'https://x/2.mp3']);
    vi.doUnmock('../lib/muapiStudioMedia.js');
  });
});

describe('required fields', () => {
  it('mashup needs no prompt, but does need tracks', async () => {
    const el = await mount('suno-generate-mashup');
    expect(await blocked(el)).toMatch(/Mashup Tracks/);
  });
  it('minimax music needs lyrics of 10+ characters in a multi-line box', async () => {
    const el = await mount('minimax-music-3.0', { lyrics: 'short' });
    prompt(el, 'synth pop');
    expect(el.querySelector('#schema-controls textarea')).toBeTruthy();
    expect(await blocked(el)).toMatch(/Lyrics.*at least 10/);
  });
  it('gemini needs speakers and lines', async () => {
    const el = await mount('gemini-2-5-pro-tts');
    expect(await blocked(el)).toMatch(/Speakers.*Dialogue Turns/);
  });
  it('every model lists its documented required fields', () => {
    for (const m of audioModels) expect(m.required?.length, m.id).toBeGreaterThan(0);
  });
});

describe('Suno voice clone, two steps', () => {
  const json = (data) => ({ ok: true, json: async () => data, text: async () => JSON.stringify(data) });
  it('shows the phrase, then confirms with a recording of it', async () => {
    let confirmed = false;
    reply = ({ endpoint }) => {
      if (endpoint === 'suno-voice-clone') return json({ request_id: 'abc-1', status: 'processing' });
      if (endpoint === 'suno-voice-clone/abc-1/confirm') { confirmed = true; return json({ request_id: 'abc-1', status: 'processing' }); }
      return json(confirmed
        ? { status: 'completed', voice_id: 'voice_new', stage: 'completed', outputs: [] }
        : { status: 'processing', stage: 'awaiting_phrase', phrase: 'Blue cats sing' });
    };
    vi.doMock('../lib/muapiStudioMedia.js', async (o) => ({
      ...(await o()),
      ingestStudioUpload: async () => ({ url: 'https://x/phrase.mp3', assetId: 'p1' }),
      resolveMuapiMediaRef: async (v) => (v && typeof v === 'object' ? v.url : v),
    }));
    const el = await mount('suno-voice-clone', { audio_url: URL1 });
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 500 });
    click(el);
    await vi.waitFor(() => expect(el.textContent).toContain('Blue cats sing'), { timeout: 8000 });
    const panel = el.querySelector('[data-voice-phrase]');
    const input = panel.querySelector('input[type="file"]');
    Object.defineProperty(input, 'files', { value: [new File(['a'], 'p.mp3', { type: 'audio/mpeg' })] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(panel.textContent).toContain('Ready to generate'));
    panel.querySelector('[data-voice-confirm]').click();
    await vi.waitFor(() => expect(el.textContent).toContain('voice_new'), { timeout: 8000 });
    const confirm = sent.find((b) => b.endpoint.endsWith('/confirm'));
    expect(confirm.params).toEqual({ audio_url: 'https://x/phrase.mp3' });
    vi.doUnmock('../lib/muapiStudioMedia.js');
  }, 20000);
});
