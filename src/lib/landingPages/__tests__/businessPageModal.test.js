// The "Create from a website" dialog: pure planning helpers and the dialog's behaviour with injected services.
import { describe, it, expect, vi } from 'vitest';
import { websiteKey, approvalOptions, planFromChoices, openBusinessPageModal } from '../businessPageModal.js';
import { BEAM_CONTRACT, BEAM_TODAY } from '../../outreach/__tests__/research/fixtures.ts';
import { normalizeBeam } from '../../outreach/research/profile.js';

const profile = () => normalizeBeam(JSON.parse(JSON.stringify(BEAM_CONTRACT)), { website: 'https://acme.example.com', now: BEAM_TODAY });

describe('businessPageModal helpers', () => {
  it('keys a website by its host without www', () => {
    expect(websiteKey('https://www.Acme.com/about')).toBe('acme.com');
    expect(websiteKey('acme.com')).toBe('acme.com');
    expect(websiteKey('not a url')).toBe('');
  });

  it('offers only pictures with a safe link', () => {
    const o = approvalOptions({ assets: [{ url: 'https://a.example/x.jpg', role: 'logo' }, { url: 'javascript:alert(1)' }, { url: 'http://a.example/y.jpg' }], testimonials: [] });
    expect(o.pictures.map((p) => p.url)).not.toContain('javascript:alert(1)');
    expect(o.pictures.every((p) => /^https:/.test(p.url))).toBe(true);
  });

  it('plans a page, a ranked design and checks, and never uses an unapproved picture', () => {
    const p = profile();
    const plan = planFromChoices({ profile: p, videoUrl: 'https://cdn.example/v.mp4', approvedUrls: [], now: BEAM_TODAY });
    expect(plan.editorData.content.length).toBeGreaterThan(0);
    expect(plan.matches.length).toBeGreaterThan(0);
    expect(plan.chosen).toBe(plan.matches[0].id);
    expect(plan.checks).toHaveProperty('ok');
    const imgs = JSON.stringify(plan.editorData).match(/https:\/\/[^"]+\.(jpg|png|webp)/g) || [];
    expect(imgs).toEqual([]);
  });

  it('keeps a chosen design only when it was recommended', () => {
    const p = profile();
    const first = planFromChoices({ profile: p, videoUrl: 'https://cdn.example/v.mp4' });
    expect(planFromChoices({ profile: p, videoUrl: 'https://cdn.example/v.mp4', designId: first.matches[1]?.id }).chosen).toBe(first.matches[1]?.id || first.chosen);
    expect(planFromChoices({ profile: p, videoUrl: 'https://cdn.example/v.mp4', designId: 'nope' }).chosen).toBe(first.chosen);
  });
});

describe('openBusinessPageModal', () => {
  const setup = (over = {}) => {
    const client = { start: vi.fn(async () => ({ ok: true, jobId: 'j1', immediate: { status: 'complete', result: JSON.parse(JSON.stringify(BEAM_CONTRACT)) } })), follow: vi.fn() };
    const cache = new Map();
    const store = { get: (k) => cache.get(k) || null, set: (k, v) => cache.set(k, v) };
    const created = [];
    const sb = { from: () => ({ insert: (row) => ({ select: () => ({ single: async () => { created.push(row); return { data: { id: 'p1', ...row }, error: null }; } }) }) }) };
    const onCreated = vi.fn();
    const m = openBusinessPageModal({ client, store, getSupabase: async () => sb, onCreated, ...over });
    return { m, client, store, created, onCreated };
  };
  const q = (txt) => [...document.querySelectorAll('button')].find((b) => b.textContent === txt);

  it('reads the site once, reuses the saved result, and creates a DRAFT only with an https video', async () => {
    document.body.innerHTML = '';
    const { m, client, created, onCreated } = setup();
    document.querySelector('input[type=url]').value = 'https://acme.example.com';
    q('Read the website').click();
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/Recommended look/));
    expect(client.start).toHaveBeenCalledTimes(1);
    // no video link yet: refuses
    q('Create draft page').click();
    await Promise.resolve();
    expect(created).toHaveLength(0);
    document.querySelectorAll('input[type=url]')[1].value = 'https://cdn.example/v.mp4';
    q('Create draft page').click();
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(created[0].published).toBe(false);
    expect(created[0].video_url).toBe('https://cdn.example/v.mp4');
    expect(created[0].config.editor.content.length).toBeGreaterThan(0);
    m.close();
  });

  it('uses saved research instead of scanning again', async () => {
    document.body.innerHTML = '';
    const { m, client, store } = setup();
    store.set('acme.example.com', { profile: profile(), fetchedAt: '2026-01-01' });
    document.querySelector('input[type=url]').value = 'https://acme.example.com';
    q('Read the website').click();
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/saved research/));
    expect(client.start).not.toHaveBeenCalled();
    m.close();
  });

  it('shows a plain message when the site cannot be read, and closes on Escape', async () => {
    document.body.innerHTML = '';
    const { m } = setup({ client: { start: async () => ({ ok: false, error: 'the research service is busy' }), follow: vi.fn() } });
    document.querySelector('input[type=url]').value = 'https://acme.example.com';
    q('Read the website').click();
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/busy/));
    document.querySelector('[role=dialog]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('[role=dialog]')).toBeNull();
    m.close();
  });
});

describe('approval wording', () => {
  it('shows the normalized testimonial quote, not [object Object]', () => {
    const o = approvalOptions({ assets: [], testimonials: [{ value: { quote: 'Fast and tidy work.', permission: 'granted' } }, { value: 'Plain string quote' }] });
    expect(o.quotes.map((q) => q.text)).toEqual(['Fast and tidy work.', 'Plain string quote']);
    expect(o.quotes[0].permission).toBe('granted');
  });
});

describe('the chosen look', () => {
  it('sets the page design and keeps the business colour', () => {
    const profile = { businessName: { value: 'Pipe Pros' }, industry: { value: 'plumbing' }, brandColors: [{ value: '#0a7d4b' }] };
    const clean = planFromChoices({ profile, videoUrl: 'https://v.example/a.mp4' });
    const other = clean.matches.find((m) => m.designClass && m.designClass !== 'clean');
    expect(other).toBeTruthy();
    const chosen = planFromChoices({ profile, videoUrl: 'https://v.example/a.mp4', designId: other.id });
    expect(chosen.chosen).toBe(other.id);
    expect(chosen.editorData.root.props.design).toBe(other.designClass);
    expect(chosen.editorData.content.length).toBe(clean.editorData.content.length);
  });
});

