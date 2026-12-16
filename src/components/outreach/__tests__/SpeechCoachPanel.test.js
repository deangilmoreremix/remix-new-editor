// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSpeechCoachPanel } from '../SpeechCoachPanel.js';
import { buildCampaignProject, defaultDraft, loadDraft, saveDraft } from '../../../lib/outreach/draft.js';
import { compactWords } from '../../../lib/outreach/speechCoach.js';

// Cut and Undo wait for the edit tools to load, so let them settle.
const settle = () => new Promise((r) => setTimeout(r, 0));

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };

// "so um I wanted to talk about the plan" then a 3 s gap, then more talk: one filler, one long pause, one maybe-filler.
function transcript() {
  const text = 'so um I wanted to talk about like the plan then we go on to show you how it works for your team today';
  let t = 0;
  return text.split(' ').map((w, i) => { t += i === 11 ? 3000 : 100; const s = t; t += 300; return { text: ` ${w}`, startMs: s, endMs: t }; });
}

function mount(overrides = {}) {
  const words = compactWords(transcript());
  let cuts = [];
  const rerenderHost = el('div');
  const api = {
    words, getCuts: () => cuts,
    addCuts: vi.fn((c) => { cuts = [...cuts, ...c]; }),
    restoreCuts: vi.fn((c) => { cuts = c; }),
    seekMs: vi.fn(),
  };
  const draw = () => { rerenderHost.replaceChildren(panel.render({ captionsHaveWords: true })); };
  const panel = createSpeechCoachPanel({
    getWords: () => overrides.words ?? words, getCuts: api.getCuts, getDuration: () => 60,
    addCuts: api.addCuts, restoreCuts: api.restoreCuts, seekMs: api.seekMs, rerender: draw, ui: { el, button },
  });
  document.body.replaceChildren(rerenderHost);
  draw();
  const open = () => { rerenderHost.querySelector('[data-speech-coach-toggle]').click(); };
  return { host: rerenderHost, api, panel, open, draw };
}

describe('SpeechCoachPanel', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('starts closed and changes nothing until it is opened', () => {
    const { host, api } = mount();
    expect(host.querySelector('[data-speech-coach]')).toBeTruthy();
    expect(host.querySelector('[data-coach-pace]')).toBeNull();
    expect(host.querySelector('[data-speech-coach-toggle]').getAttribute('aria-expanded')).toBe('false');
    expect(api.addCuts).not.toHaveBeenCalled();
  });

  it('shows pace, speaking share and the counts once opened', () => {
    const { host, open } = mount();
    open();
    expect(host.querySelector('[data-coach-pace]').textContent).toMatch(/words\/min/);
    expect(host.querySelector('[data-coach-fillers]').textContent).toMatch(/1$/);
    expect(host.querySelector('[data-coach-pauses]').textContent).toMatch(/1 \(3\.0 s\)/);
    expect(host.querySelector('[data-coach-tips]').textContent).toMatch(/Whisper sometimes leaves/);
    expect(host.querySelectorAll('[data-coach-mark]').length).toBe(3);
  });

  it('lists every problem, ticks the cuttable ones and never lets a "maybe" word be ticked', () => {
    const { host, open } = mount();
    open();
    const rows = [...host.querySelectorAll('[data-coach-row]')];
    expect(rows).toHaveLength(3);
    const boxes = rows.map((r) => r.querySelector('input'));
    expect(boxes.filter((b) => b.checked)).toHaveLength(2);
    const maybe = rows.find((r) => /like/.test(r.textContent));
    expect(maybe.querySelector('input').disabled).toBe(true);
    expect(maybe.querySelector('input').checked).toBe(false);
    expect(maybe.textContent).toMatch(/not cut for you/);
    expect(host.querySelector('[data-coach-summary]').textContent).toMatch(/2 cuts/);
  });

  it('cuts only the ticked ones, then undoes them', async () => {
    const { host, api, open } = mount();
    open();
    // Untick the pause: only the "um" is cut.
    const pauseRow = [...host.querySelectorAll('[data-coach-row]')].find((r) => /silence/.test(r.textContent));
    const box = pauseRow.querySelector('input');
    box.checked = false; box.dispatchEvent(new Event('change'));
    expect(host.querySelector('[data-coach-summary]').textContent).toMatch(/^1 cut,/);
    host.querySelector('[data-coach-cut]').click(); await settle();
    expect(api.addCuts).toHaveBeenCalledTimes(1);
    const added = api.addCuts.mock.calls[0][0];
    expect(added).toHaveLength(1);
    expect(added[0][1] - added[0][0]).toBeGreaterThan(0.1);
    expect(host.querySelector('[data-coach-undo]').disabled).toBe(false);
    expect(host.querySelector('[role="status"]').textContent).toMatch(/Cut 1/);
    host.querySelector('[data-coach-undo]').click(); await settle();
    expect(api.restoreCuts).toHaveBeenCalledWith([]);
    expect(host.querySelector('[data-coach-undo]').disabled).toBe(true);
  });

  it('plays near a problem when a mark or Play is pressed', () => {
    const { host, api, open } = mount();
    open();
    const first = host.querySelector('[data-coach-row] button');
    first.click();
    expect(api.seekMs).toHaveBeenCalledTimes(1);
    expect(api.seekMs.mock.calls[0][0]).toBeGreaterThanOrEqual(0);
    host.querySelector('[data-coach-mark]').click();
    expect(api.seekMs).toHaveBeenCalledTimes(2);
  });

  it('asks for new captions when the old ones have no word times', () => {
    const { host, open } = mount({ words: [] });
    open();
    expect(host.textContent).toMatch(/Press “Make again”/);
    expect(host.querySelector('[data-coach-pace]')).toBeNull();
  });

  it('forgets its undo history and choices on reset', async () => {
    const { host, api, panel, open, draw } = mount();
    open();
    host.querySelector('[data-coach-cut]').click(); await settle();
    expect(host.querySelector('[data-coach-undo]').disabled).toBe(false);
    panel.reset(); draw();
    expect(host.querySelector('[data-coach-undo]').disabled).toBe(true);
    expect(api.addCuts).toHaveBeenCalledTimes(1);
  });

  it('keeps the words in the saved draft but never in the published campaign', () => {
    const draft = defaultDraft();
    Object.assign(draft, {
      video: { url: 'https://store/rec.webm', duration: 42, hasAudio: true, type: 'both' },
      voice: { ...draft.voice, mode: 'clone', cloneVoiceId: 'voice_abc123', consent: { at: '2026-11-15T00:00:00Z', userId: 'user_1' }, fallbackUrl: 'https://store/greeting.mp3', fallbackDuration: 1.8 },
      cta: { enabled: true, label: 'Book a call', url: 'https://cal.com/me/intro' },
      contacts: [{ id: 'c1', firstName: 'Mike', lastName: 'Markovic', email: 'mike@acme.com', company: 'Acme', website: 'https://acme.com' }],
      speechWords: compactWords(transcript()),
      captions: { lang: 'en', lines: [{ startMs: 0, endMs: 900, text: 'so um I wanted' }], translations: {} },
    });
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    saveDraft(draft, storage);
    expect(loadDraft(storage).speechWords).toHaveLength(draft.speechWords.length);
    store.set('outreach-draft-v1', JSON.stringify({ ...JSON.parse(store.get('outreach-draft-v1')), speechWords: [{ s: 1, e: 2, t: 'ok' }, 'junk', { s: 'x' }] }));
    expect(loadDraft(storage).speechWords).toEqual([{ s: 1, e: 2, t: 'ok' }]);
    const project = JSON.stringify(buildCampaignProject(draft, { now: 1000 }));
    expect(project).toMatch(/so um I wanted/); // the captions (transcript lines) are published, as before
    expect(project).not.toMatch(/speechWords/);
    expect(project).not.toMatch(/"s":\d+,"e":\d+,"t"/);
  });
});
