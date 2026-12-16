import { describe, it, expect, vi } from 'vitest';
import { validateSpeech, speechRequest, ttsMeta, previewLine, saveVoice, loadSavedVoices, LIMIT, PERSONAL_LIMIT } from '../smartSpeech.js';
import { openSmartSpeechModal, voiceInfo } from '../smartSpeechModal.js';
import { tokensForLine, fetchPersonalVoice, usesAiVoice } from '../../publish/personalVoice.js';
import { createInteractivePlayer } from '../../publish/interactivePlayer.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

describe('Smart Speech', () => {
  it('enforces upstream limits (150, 70 personalized) and a fallback', () => {
    const base = { provider: 'minimax', voice: 'Wise_Woman', speed: 1 };
    expect(validateSpeech({ ...base, text: 'x'.repeat(LIMIT) })).toEqual([]);
    expect(validateSpeech({ ...base, text: 'x'.repeat(LIMIT + 1) })[0]).toMatch(/150/);
    expect(validateSpeech({ ...base, text: `Hi {{firstname}} ${'x'.repeat(PERSONAL_LIMIT)}`, fallback: 'Hi' })[0]).toMatch(/70/);
    expect(validateSpeech({ ...base, text: 'Hi {{firstname}}' })[0]).toMatch(/fallback/);
    expect(validateSpeech({ ...base, text: 'Hi {{firstname}}', fallback: 'Hi {{company}}' })[0]).toMatch(/can’t contain/);
  });

  it('builds provider-specific requests and clip metadata', () => {
    expect(speechRequest({ provider: 'minimax', voice: 'Calm_Woman', speed: 3, pitch: 4 }, 'Hi')).toEqual({ provider: 'minimax', text: 'Hi', voice: 'Calm_Woman', speed: 2, pitch: 4 });
    expect(speechRequest({ provider: 'openai', voice: 'Calm_Woman', speed: 3, instructions: ' warm ' }, 'Hi')).toEqual({ provider: 'openai', text: 'Hi', voice: 'Calm_Woman', speed: 3, instructions: 'warm' });
    expect(ttsMeta({ provider: 'openai', voice: 'cedar', speed: 1, text: 'Hi {{firstname}}', fallback: 'Hi there' })).toMatchObject({ provider: 'openai', voice: 'cedar', text: 'Hi {{firstname}}', fallback: 'Hi there', personalized: true });
    expect(previewLine({ text: 'Hi {{firstname}}', fallback: 'Hi there' }, () => 'Hi Ann')).toBe('Hi Ann');
    expect(previewLine({ text: 'Hi {{firstname}}', fallback: 'Hi there' }, (t) => t)).toBe('Hi there');
  });

  it('saves voices', () => {
    const storage = memory();
    saveVoice({ name: 'Narrator', provider: 'openai', voice: 'cedar', speed: 1.1 }, storage);
    expect(loadSavedVoices(storage)).toEqual([{ name: 'Narrator', provider: 'openai', voice: 'cedar', speed: 1.1 }]);
  });

  it('the window adds the fallback audio with tts metadata for personalized lines', async () => {
    const generate = vi.fn(async (req) => ({ url: `https://a/${encodeURIComponent(req.text)}.mp3`, duration: 2 }));
    const add = vi.fn();
    const m = openSmartSpeechModal({ generate, add, storage: memory(), resolveTokens: () => 'Hi Ann', tokens: [['firstname', 'First name']] });
    const el = m.el;
    expect(el.querySelectorAll('[data-tab]')).toHaveLength(2);
    expect(el.querySelector('[data-k="fallback"]')).toBeNull();
    // Personalize voice inserts a token, which reveals the fallback and the 70 limit.
    const ta = el.querySelector('[data-k="text"]');
    ta.value = 'Hi , welcome!';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
    ta.setSelectionRange(3, 3);
    el.querySelector('[data-act="tokens"]').focus(); // the text box loses focus, like a real click
    el.querySelector('[data-act="tokens"]').click();
    el.querySelector('[data-token="firstname"]').click();
    expect(m.draft.text).toBe('Hi {{firstname}}, welcome!'); // at the cursor
    expect(el.querySelector('[data-out="text"]').textContent).toBe(`26/${PERSONAL_LIMIT}`);
    const fb = el.querySelector('[data-k="fallback"]');
    fb.value = 'Hi there';
    fb.dispatchEvent(new Event('input', { bubbles: true }));
    el.querySelector('[data-act="add"]').click();
    // No contacts in the Personalization Studio yet: the contacts step says so and offers the fallback only.
    expect(el.querySelector('.speech-modal__empty').textContent).toMatch(/Personalize/);
    expect(el.querySelector('[data-act="voice-all"]').textContent).toBe('Add with fallback only');
    el.querySelector('[data-act="voice-all"]').click();
    await vi.waitFor(() => expect(add).toHaveBeenCalled());
    expect(generate.mock.calls[0][0].text).toBe('Hi there');
    expect(add.mock.calls[0][0]).toMatchObject({ url: 'https://a/Hi%20there.mp3', tts: { personalized: true, text: 'Hi {{firstname}}, welcome!', fallback: 'Hi there' } });
    expect(document.querySelector('.speech-modal')).toBeNull(); // closes after adding
  });

  it('Stop or close while generating never adds to the timeline', async () => {
    const contacts = [{ id: 'c-ann', variables: { firstname: 'Ann' } }, { id: 'c-bob', variables: { firstname: 'Bob' } }];
    const gate = () => { let go; const p = new Promise((r) => { go = r; }); return { p, go }; };
    const setup = (extra) => {
      const add = vi.fn();
      const m = openSmartSpeechModal({ add, storage: memory(), resolveTokens: () => 'Hi Ann', tokens: [['firstname', 'First name']], listContacts: () => contacts, ...extra });
      const set = (k, v) => { const t = m.el.querySelector(`[data-k="${k}"]`); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); };
      set('text', 'Hi {{firstname}}');
      set('fallback', 'Hi there');
      return { m, add };
    };
    // Stop while the last contact's voice is being made.
    const last = gate();
    const generate = vi.fn(async (req) => { if (req.text === 'Hi Bob') await last.p; return { url: `https://a/${req.text}.mp3`, duration: 1 }; });
    const a = setup({ generate });
    a.m.el.querySelector('[data-act="add"]').click();
    a.m.el.querySelector('[data-act="voice-all"]').click();
    await vi.waitFor(() => expect(generate.mock.calls.map((c) => c[0].text)).toContain('Hi Bob'));
    a.m.el.querySelector('[data-act="stop"]').click();
    last.go();
    await vi.waitFor(() => expect(a.m.el.textContent).toMatch(/Stopped\. Nothing was added/));
    expect(a.add).not.toHaveBeenCalled();
    a.m.close();
    // Close while the fallback-only voice is being made.
    const fb = gate();
    const b = setup({ listContacts: () => [], generate: async () => { await fb.p; return { url: 'u', duration: 1 }; } });
    b.m.el.querySelector('[data-act="add"]').click();
    b.m.el.querySelector('[data-act="voice-all"]').click();
    b.m.close();
    fb.go();
    await new Promise((r) => setTimeout(r, 5));
    expect(b.add).not.toHaveBeenCalled();
    // Close while a plain line's "Add to timeline" is generating.
    const one = gate();
    const add = vi.fn();
    const c = openSmartSpeechModal({ add, storage: memory(), generate: async () => { await one.p; return { url: 'u', duration: 1 }; } });
    const t = c.el.querySelector('[data-k="text"]');
    t.value = 'Hello there';
    t.dispatchEvent(new Event('input', { bubbles: true }));
    c.el.querySelector('[data-act="add"]').click();
    c.close();
    one.go();
    await new Promise((r) => setTimeout(r, 5));
    expect(add).not.toHaveBeenCalled();
  });

  it('switches provider settings, steps voices and shows the missing-key note', () => {
    const m = openSmartSpeechModal({ storage: memory(), hasKey: (p) => p === 'minimax' });
    const el = m.el;
    expect(el.querySelector('[data-k="pitch"]')).toBeTruthy();
    expect(el.querySelector('.speech-modal__key')).toBeNull();
    el.querySelector('[data-provider="openai"]').click();
    expect(el.querySelector('[data-k="pitch"]')).toBeNull();
    expect(el.querySelector('[data-k="instructions"]')).toBeTruthy();
    expect(el.querySelector('.speech-modal__key').textContent).toMatch(/OpenAI key/);
    expect(m.draft.voice).toBe('marin');
    el.querySelector('[data-step="1"]').click();
    expect(m.draft.voice).toBe('cedar');
    expect(el.querySelector('.speech-modal__voice-name').textContent).toBe('Cedar');
    el.querySelector('[data-step="-1"]').click();
    el.querySelector('[data-step="-1"]').click();
    expect(m.draft.voice).toBe('verse'); // wraps around
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('.speech-modal')).toBeNull();
  });

  it('the library splits Voice and Personalized voice lines and reuses settings', () => {
    const clips = [
      { id: 'a', src: 'https://x/a.mp3', tts: { provider: 'openai', voice: 'cedar', speed: 1.2, text: 'Welcome', personalized: false } },
      { id: 'b', src: 'https://x/b.mp3', tts: { provider: 'minimax', voice: 'Calm_Woman', speed: 1, pitch: 3, text: 'Hi {{firstname}}', fallback: 'Hi', personalized: true } },
    ];
    const m = openSmartSpeechModal({ storage: memory(), listClips: () => clips });
    const el = m.el;
    el.querySelector('[data-tab="library"]').click();
    expect([...el.querySelectorAll('.speech-modal__row strong')].map((n) => n.textContent)).toEqual(['Welcome']);
    el.querySelector('[data-lib="personalized"]').click();
    expect([...el.querySelectorAll('.speech-modal__row strong')].map((n) => n.textContent)).toEqual(['Hi {{firstname}}']);
    el.querySelector('[data-use="b"]').click();
    expect(m.draft).toMatchObject({ provider: 'minimax', voice: 'Calm_Woman', pitch: 3, text: 'Hi {{firstname}}', fallback: 'Hi' });
    expect(el.querySelector('[data-k="fallback"]').value).toBe('Hi');
    m.close();
    expect(voiceInfo('minimax', 'Calm_Woman')).toEqual({ id: 'Calm_Woman', name: 'Calm Woman', desc: 'Calm female' });
  });
});

describe('personalized voice on /watch', () => {
  it('needs every token unless it has a default', () => {
    expect(tokensForLine('Hi {{firstname}}', { variables: { FirstName: 'Ann' } })).toEqual({ firstname: 'Ann' });
    expect(tokensForLine('Hi {{firstname}}', { variables: {} })).toBeNull();
    expect(tokensForLine('Hi {{d firstname "friend"}}', null)).toEqual({});
  });

  it('polls watch-voice and gives up quietly', async () => {
    const clip = { id: 's1', tts: { personalized: true, text: 'Hi {{firstname}}' } };
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, requestId: 'r1', cacheKey: 'k' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, status: 'done', url: 'https://cdn/a.mp3' })));
    expect(await fetchPersonalVoice({ publishedId: 'abcd1234', clip, profile: { variables: { firstname: 'Ann' } } }, { fetchImpl, pollMs: 1 })).toBe('https://cdn/a.mp3');
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ action: 'submit', publishedId: 'abcd1234', clipId: 's1', tokens: { firstname: 'Ann' } });
    expect(await fetchPersonalVoice({ publishedId: 'abcd1234', clip, profile: null }, { fetchImpl })).toBeNull();
    const failing = vi.fn(async () => new Response('{}', { status: 422 }));
    expect(await fetchPersonalVoice({ publishedId: 'abcd1234', clip, profile: { variables: { firstname: 'Ann' } } }, { fetchImpl: failing })).toBeNull();
    expect(usesAiVoice({ tracks: [{ items: [clip] }] })).toBe(true);
  });

  it('the player swaps in the viewer’s line when it arrives', async () => {
    const updates = [];
    const engine = { play() {}, pause() {}, seekToFrame() {}, update: (m) => updates.push(m), destroy() {} };
    const project = { timelineSeconds: 10, tracks: [{ type: 'audio', name: 'Voiceover', items: [{ id: 's1', type: 'audio', src: 'https://x/fallback.mp3', start: 0, end: 2, tts: { personalized: true, text: 'Hi {{firstname}}' } }] }] };
    const frame = document.createElement('div');
    const player = createInteractivePlayer({ project, stage: document.createElement('div'), frame, createEngine: () => engine, profile: { variables: { firstname: 'Ann' } }, voiceFor: async () => 'https://cdn/ann.mp3' });
    expect(player.model.audio?.[0]?.src ?? JSON.stringify(player.model)).toContain('fallback.mp3');
    await vi.waitFor(() => expect(updates.length).toBe(1));
    expect(JSON.stringify(updates[0])).toContain('https://cdn/ann.mp3');
    player.destroy();
  });

  describe('a viewer changing their details on a personal link', () => {
    const setup = (voiceFor) => {
      const updates = [];
      const engine = { play() {}, pause() {}, seekToFrame() {}, update: (m) => updates.push(JSON.stringify(m)), destroy() {} };
      const clip = { id: 's1', type: 'audio', src: 'https://x/fallback.mp3', start: 0, end: 2, tts: { personalized: true, text: 'Hi {{firstname}}', variants: { 'c-ann': { url: 'https://x/ann-old.mp3' } } } };
      const project = {
        timelineSeconds: 10,
        listBuilder: { enabled: true, kind: 'personalizer', elements: [{ id: 'firstname', type: 'singleline', label: 'First name' }], caption: 'Your name' },
        tracks: [{ type: 'audio', name: 'Voiceover', items: [clip] }],
      };
      const frame = document.createElement('div');
      const player = createInteractivePlayer({ project, stage: document.createElement('div'), frame, createEngine: () => engine, profile: { id: 'c-ann', variables: { firstname: 'Ann' } }, voiceFor, onLead: async () => ({ stored: true }) });
      const submit = async (name) => {
        const form = frame.querySelector('form');
        form.querySelector('input').value = name;
        form.dispatchEvent(new Event('submit', { cancelable: true }));
        await new Promise((r) => setTimeout(r, 0));
      };
      return { player, updates, submit, frame };
    };

    it('regenerates the voice and stops playing the old contact’s audio', async () => {
      const voiceFor = vi.fn(async () => 'https://cdn/zoe.mp3');
      const { player, updates, submit } = setup(voiceFor);
      expect(voiceFor).not.toHaveBeenCalled(); // prevoiced for this contact
      expect(JSON.stringify(player.model)).toContain('ann-old.mp3');
      await submit('Zoe');
      await vi.waitFor(() => expect(voiceFor).toHaveBeenCalledTimes(1));
      await vi.waitFor(() => expect(updates.some((u) => u.includes('zoe.mp3'))).toBe(true));
      expect(JSON.stringify(player.model)).not.toContain('ann-old.mp3');
      player.destroy();
    });

    it('plays the fallback, not the old voice, while the new one is on its way', async () => {
      const { player, submit } = setup(() => new Promise(() => {}));
      await submit('Zoe');
      expect(JSON.stringify(player.model)).toContain('fallback.mp3');
      expect(JSON.stringify(player.model)).not.toContain('ann-old.mp3');
      player.destroy();
    });

    it('asks again when the viewer goes back to earlier details (Bob → Cy → Bob)', async () => {
      const voiceFor = vi.fn(async (clip, profile) => `https://cdn/${profile.variables.firstname}.mp3`);
      const updates = [];
      const engine = { play() {}, pause() {}, seekToFrame() {}, update: (m) => updates.push(JSON.stringify(m)), destroy() {} };
      const forms = [1, 2, 3].map((n) => ({ id: `lf${n}`, type: 'lead-form', trigger: 'pause', left: '5%', width: '1%', heading: 'Hi', fields: [{ id: 'firstname', type: 'text', label: 'First name' }], ctaText: 'Send' }));
      const voiceClip = { id: 's1', type: 'audio', src: 'https://x/fallback.mp3', start: 0, end: 2, tts: { personalized: true, text: 'Hi {{firstname}}' } };
      const project = { timelineSeconds: 10, tracks: [{ type: 'audio', name: 'Voiceover', items: [voiceClip, ...forms] }] };
      const frame = document.createElement('div');
      const player = createInteractivePlayer({ project, stage: document.createElement('div'), frame, createEngine: () => engine, profile: { id: 'c-ann', variables: { firstname: 'Ann' } }, voiceFor, onLead: async () => ({ stored: true }) });
      const answer = async (name) => {
        if (!player.playing) player.play();
        player.pause(); // the viewer pauses: the next Lead Generator appears
        const form = frame.querySelector('form');
        form.querySelector('input').value = name;
        form.dispatchEvent(new Event('submit', { cancelable: true }));
        await new Promise((r) => setTimeout(r, 0));
      };
      await answer('Bob');
      await vi.waitFor(() => expect(JSON.stringify(player.model)).toContain('cdn/Bob.mp3'));
      await answer('Cy');
      await vi.waitFor(() => expect(JSON.stringify(player.model)).toContain('cdn/Cy.mp3'));
      await answer('Bob');
      await vi.waitFor(() => expect(voiceFor).toHaveBeenCalledTimes(4)); // Ann on load, then Bob, Cy, Bob again
      await vi.waitFor(() => expect(JSON.stringify(player.model)).toContain('cdn/Bob.mp3'));
      player.destroy();
    });

    it('keeps the prevoiced voice when the details still say the same line', async () => {
      const voiceFor = vi.fn(async () => 'https://cdn/x.mp3');
      const { player, submit } = setup(voiceFor);
      await submit('Ann');
      expect(voiceFor).not.toHaveBeenCalled();
      expect(JSON.stringify(player.model)).toContain('ann-old.mp3');
      player.destroy();
    });
  });
});

describe('Smart Speech with a cloned voice', () => {
  it('keeps a valid cloned voice id for MiniMax, in the request and the clip metadata', () => {
    const d = { provider: 'minimax', voice: 'Wise_Woman', cloneVoiceId: 'voice_abc123', speed: 1, text: 'Hi {{firstname}}', fallback: 'Hi there' };
    expect(speechRequest(d, 'Hi Mike')).toMatchObject({ voice: 'voice_abc123', cloneVoiceId: 'voice_abc123', text: 'Hi Mike' });
    expect(ttsMeta(d)).toMatchObject({ voice: 'voice_abc123', cloneVoiceId: 'voice_abc123', personalized: true });
  });

  it('ignores a malformed clone id, and clone ids on OpenAI voices', () => {
    expect(speechRequest({ provider: 'minimax', voice: 'Calm_Woman', cloneVoiceId: '../x' }, 'Hi')).not.toHaveProperty('cloneVoiceId');
    expect(speechRequest({ provider: 'minimax', voice: 'Calm_Woman', cloneVoiceId: '../x' }, 'Hi').voice).toBe('Calm_Woman');
    expect(speechRequest({ provider: 'openai', voice: 'marin', cloneVoiceId: 'voice_abc123' }, 'Hi')).not.toHaveProperty('cloneVoiceId');
  });
});
