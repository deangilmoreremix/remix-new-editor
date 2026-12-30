// @vitest-environment jsdom
// VO-09 follow-up: an unknown opening pause (null while the scan runs) must never crash the screen; the mouth check's key follows what each
// prospect would hear (a rename drops the result, an unrelated edit keeps it). Synthetic data only.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { slotWarning, withClip } from '../../../lib/outreach/nameClips.js';
import { pauseWarning } from '../../../lib/outreach/lipsync.js';
import { createNameClipPanel } from '../NameClipPanel.js';
import { createMouthSection } from '../MouthCheckSection.js';
import { greetingsStamp } from '../../../lib/outreach/mouthGreetings.js';
import { defaultDraft } from '../../../lib/outreach/draft.js';
import { speechEnvelope } from '../../../lib/outreach/mouthCheck.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const $ = (s) => document.querySelector(s);
beforeEach(() => { document.body.replaceChildren(); });

describe('unknown opening pause', () => {
  it('slotWarning and pauseWarning treat null / undefined / NaN as unknown, never throw', () => {
    for (const v of [null, undefined, NaN, Infinity, '']) { expect(() => slotWarning(2.4, v)).not.toThrow(); expect(slotWarning(2.4, v)).toBeNull(); expect(pauseWarning(2.4, v)).toBeNull(); }
    expect(slotWarning(2.4, 0.5)).toMatch(/starts speaking at 0\.5 s/);
    expect(slotWarning(2.4, 0)).toMatch(/starts speaking at 0\.0 s/);
    expect(pauseWarning(2.4, 0.5)).toMatch(/opening pause is 0\.5s/);
  });

  it('the name-clip panel renders with an eligible clip while the pause is still being measured (null), and warns once it is known', () => {
    const draft = defaultDraft();
    draft.video = { url: 'https://f.test/v.mp4', duration: 20 };
    draft.contacts = [{ id: 'c1', firstName: 'Jane', email: 'j@a.test' }];
    draft.nameClips = withClip({}, draft.contacts[0], { url: 'https://f.test/c1.webm', duration: 2.4 });
    let pause = null;
    const panel = createNameClipPanel({ getDraft: () => draft, persist() {}, rerender() {}, ui: { el, button }, openRecorder() {}, upload: async () => '', openingPause: () => pause });
    expect(() => document.body.replaceChildren(panel.render())).not.toThrow();
    expect($('[data-name-clip-slot-warning]')).toBeNull();
    pause = 0.2;
    document.body.replaceChildren(panel.render());
    expect($('[data-name-clip-slot-warning]').textContent).toMatch(/starts speaking at 0\.2 s/);
  });
});

describe('mouth-check key follows what each prospect hears', () => {
  const SR = 8000;
  const audio = speechEnvelope(Float32Array.from({ length: 3 * SR }, (_, i) => (Math.floor((i / SR) * 8) % 2 === 0 ? 0.3 : 0.01)), SR);
  const frames = Array.from({ length: 30 }, (_, i) => ({ t: (i + 0.5) / 10, mouth: { jawOpen: 0.01, mouthClose: 0, mouthFunnel: 0, mouthPucker: 0 } }));
  const speak = (t) => JSON.stringify({ provider: 'local-kokoro', text: t, voice: 'af_heart', speed: 1 });

  function setup() {
    const draft = defaultDraft();
    draft.video = { url: 'blob:rec', duration: 20 };
    draft.greeting = 'Hi {{firstname}}!';
    draft.voice = { ...draft.voice, mode: 'local', localVoice: 'af_heart', speed: 1, fallbackUrl: 'https://f.test/fb.mp3', fallbackDuration: 2 };
    draft.contacts = [{ id: 'c1', firstName: 'Ann', email: 'a@x.test' }, { id: 'c2', firstName: 'Bob', email: 'b@x.test' }];
    draft.voiceCache = { [speak('Hi Ann!')]: { url: 'https://f.test/ann.mp3', duration: 1.5 }, [speak('Hi Bob!')]: { url: 'https://f.test/bob.mp3', duration: 1.5 }, [speak('Hi Anna!')]: { url: 'https://f.test/anna.mp3', duration: 1.7 } };
    let section; // eslint-disable-line prefer-const
    const redraw = () => document.body.replaceChildren(section.render());
    section = createMouthSection({
      el, button, getUrl: () => 'blob:rec', getGreeting: () => ({ url: draft.voice.fallbackUrl, seconds: 2 }), stamp: () => greetingsStamp(draft), getVideoSeconds: () => 20,
      getGreetings: async () => (await import('../../../lib/outreach/mouthGreetings.js')).draftGreetings(draft), hasGreetings: () => true,
      scan: vi.fn(async () => ({ frames, failed: 0 })), loadGreeting: async () => audio, ask: async () => true, rerender: redraw,
      storage: { getItem: () => '1', setItem() {} },
    });
    redraw();
    return { draft, section, redraw };
  }
  const check = async (section) => { $('[data-mouth-check-run]').click(); await vi.waitFor(() => expect(section.state()?.state).toBe('done')); };

  it('renaming a prospect after a completed check drops the result', async () => {
    const { draft, section, redraw } = setup();
    await check(section);
    redraw(); expect(section.state()?.state).toBe('done');
    draft.contacts[0] = { ...draft.contacts[0], firstName: 'Anna' };
    redraw();
    expect(section.state()).toBeNull();
    expect($('[data-mouth-check-run]').disabled).toBe(false);
  });

  it('an unrelated edit keeps the result', async () => {
    const { draft, section, redraw } = setup();
    await check(section);
    draft.name = 'A new campaign name'; draft.header = 'Another header'; draft.contacts[0] = { ...draft.contacts[0], company: 'Acme' };
    redraw();
    expect(section.state()?.state).toBe('done');
  });

  it('the stamp covers the greeting text, the chosen audio and an own clip', () => {
    const { draft } = setup();
    const a = greetingsStamp(draft);
    draft.greeting = 'Hello {{firstname}}!'; const b = greetingsStamp(draft);
    expect(b).not.toBe(a);
    draft.greeting = 'Hi {{firstname}}!';
    draft.nameClips = withClip({}, draft.contacts[0], { url: 'https://f.test/c.webm', duration: 2 });
    expect(greetingsStamp(draft)).not.toBe(a);
  });
});

describe('mouth check reads the video the campaign publishes', () => {
  const SR = 8000;
  const audio = speechEnvelope(Float32Array.from({ length: 3 * SR }, (_, i) => (Math.floor((i / SR) * 8) % 2 === 0 ? 0.3 : 0.01)), SR);
  const frames = Array.from({ length: 30 }, (_, i) => ({ t: (i + 0.5) / 10, mouth: { jawOpen: 0.01, mouthClose: 0, mouthFunnel: 0, mouthPucker: 0 } }));
  // the same wiring the studio uses: getUrl / getVideoSeconds / stamp from publishedVideo + greetingsStamp
  async function setup() {
    const { publishedVideo } = await import('../../../lib/outreach/mouthGreetings.js');
    const original = { url: 'https://f.test/original.mp4', duration: 30 };
    const draft = defaultDraft();
    draft.sourceVideo = original; draft.video = { ...original };
    draft.voice = { ...draft.voice, fallbackUrl: 'https://f.test/fb.mp3', fallbackDuration: 3 };
    draft.contacts = [{ id: 'c1', firstName: 'Ann', email: 'a@x.test' }];
    const scan = vi.fn(async () => ({ frames, failed: 0 }));
    let section; // eslint-disable-line prefer-const
    const redraw = () => document.body.replaceChildren(section.render());
    section = createMouthSection({
      el, button, getUrl: () => publishedVideo(draft, draft.sourceVideo)?.url, getVideoSeconds: () => publishedVideo(draft, draft.sourceVideo)?.duration,
      getGreeting: () => ({ url: draft.voice.fallbackUrl, seconds: 3 }), stamp: () => greetingsStamp(draft), scan, loadGreeting: async () => audio, ask: async () => true, rerender: redraw,
      storage: { getItem: () => '1', setItem() {} },
    });
    redraw();
    return { draft, section, scan, redraw };
  }
  const run = async (section) => { $('[data-mouth-check-run]').click(); await vi.waitFor(() => expect(section.state()?.state).toBe('done')); };

  it('with an applied edit it scans the edited url and uses the edited length for the window', async () => {
    const { draft, section, scan } = await setup();
    draft.video = { url: 'https://f.test/edited.mp4', duration: 2 };
    await run(section);
    expect(scan.mock.calls[0][0]).toBe('https://f.test/edited.mp4');
    expect(scan.mock.calls[0][1].seconds).toBe(2); // the 3 s greeting is cut to the 2 s edited video
    expect(section.state().url).toBe('https://f.test/edited.mp4');
  });

  it('an edit applied after a completed check drops the result (advisory: a new check can start)', async () => {
    const { draft, section, redraw } = await setup();
    await run(section);
    expect(section.state().url).toBe('https://f.test/original.mp4');
    draft.video = { url: 'https://f.test/edited.mp4', duration: 28 };
    redraw();
    expect(section.state()).toBeNull();
    expect($('[data-mouth-check-run]').disabled).toBe(false);
  });

  it('without an edit it reads the original, and unrelated edits keep the result', async () => {
    const { draft, section, scan, redraw } = await setup();
    await run(section);
    expect(scan.mock.calls[0][0]).toBe('https://f.test/original.mp4');
    expect(scan.mock.calls[0][1].seconds).toBe(3);
    draft.name = 'renamed campaign'; redraw();
    expect(section.state()?.state).toBe('done');
  });
});
