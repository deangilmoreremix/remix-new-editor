// @vitest-environment jsdom
// VP-030 theme suggestion, VP-031 brand kits, VP-038 saved sections, VP-039 my templates: the studio panel (the first caller of brandKits.js / library.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { pageToolsPanel, kitFromConfig, applyKitToConfig, toLibraryShape, fromLibraryShape, suggestLook, applySuggestion } from '../../../components/landingPages/pageToolsPanel.js';
import { createKitStore } from '../enhance/brandKits.js';
import { createLibraryStore } from '../enhance/library.js';
import { sanitizeConfig, TEMPLATES } from '../templates.js';
import { editorConfig } from '../editor/config.jsx';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m }; };
const click = (n) => n.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const known = Object.keys(editorConfig.components);

let storage; let config; let setConfig; let say;
const mount = (extra = {}) => {
  const p = pageToolsPanel({ getConfig: () => config, setConfig, ownerId: () => 'user_A', storage, sync: false, knownTypes: () => known, templates: TEMPLATES.filter((t) => t.editable), confirm: () => true, say, ...extra });
  document.body.replaceChildren(p); p.open = true; return p;
};
beforeEach(() => {
  storage = mem();
  config = sanitizeConfig({ template: 'editable-leadiq', headline: 'Hi', form: { enabled: true, fields: [{ key: 'email', label: 'Email', type: 'email', required: true }] } });
  config.editor.root.props = { ...config.editor.root.props, accent: '#b02a37', background: '#ffffff', text: '#111111', headingFont: 'playfair', secretApiKey: 'x' };
  setConfig = vi.fn((c) => { config = c; }); say = vi.fn();
});

describe('brand kit (VP-031)', () => {
  it('reads the brand from the page and refuses an empty one', () => {
    expect(kitFromConfig(config).colors).toEqual(expect.arrayContaining(['#b02a37', '#ffffff', '#111111']));
    const p = mount();
    config = sanitizeConfig({ template: 'clean' }); config.editor = null;
    click(p.querySelector('[data-save-kit]'));
    expect(p.querySelector('[data-library-status]').textContent).toMatch(/no brand colours|colours, fonts or logo/i);
  });
  it('saves a kit locally under the owner, lists it, applies it to another page and deletes it', () => {
    const p = mount();
    p.querySelector('[aria-label="Kit name"]').value = 'Luna';
    click(p.querySelector('[data-save-kit]'));
    expect(createKitStore(storage, 'user_A').read().map((k) => k.name)).toEqual(['Luna']);
    expect(createKitStore(storage, 'user_B').read()).toEqual([]);   // private to the owner
    const other = sanitizeConfig({ template: 'editable-leadiq' });
    config = other;
    click(p.querySelector('[data-use-kit]'));
    expect(setConfig).toHaveBeenCalledTimes(1);
    const [applied, opts] = setConfig.mock.calls[0];
    expect(opts).toEqual({ remount: true });
    expect(applied.editor.root.props.accent).toMatch(/^#[0-9a-f]{6}$/);   // #b02a37, lightened just enough to read as text (4.5:1) on this design
    expect(applied.editor.root.props.accent).not.toBe('#2563eb');
    expect(applied.brandKit.name).toBe('Luna');
    click(p.querySelector('[data-delete-kit]'));
    expect(createKitStore(storage, 'user_A').read()).toEqual([]);
  });
  it('applyKitToConfig keeps the page text and never touches other props', () => {
    const saved = { kit: { colors: ['#0a7d33'], fonts: [], logoUrl: '', tagline: '', tone: '', images: [] }, name: 'G' };
    const next = applyKitToConfig(config, saved);
    expect(next.headline).toBe('Hi');
    expect(next.editor.root.props.text).toBe('#111111');
  });
});

describe('theme suggestion (VP-030)', () => {
  it('says so when there is no business profile', () => {
    expect(suggestLook(config, TEMPLATES.filter((t) => t.editable))).toBeNull();
    const p = mount(); click(p.querySelector('[data-suggest-look]'));
    expect(p.querySelector('[data-suggest-out]').textContent).toMatch(/no business profile/i);
  });
  it('suggests colours from the profile and applies only after the owner clicks', () => {
    config.businessProfile = { brand: { colors: ['#0a7d33'], fonts: [] }, business: { name: { value: 'Luna' } }, assets: [] };
    const s = suggestLook(config, TEMPLATES.filter((t) => t.editable));
    expect(s.palette.accent).toBe('#0a7d33');
    const p = mount(); click(p.querySelector('[data-suggest-look]'));
    expect(setConfig).not.toHaveBeenCalled();
    click(p.querySelector('[data-apply-suggestion]'));
    expect(setConfig).toHaveBeenCalledTimes(1);
    expect(applySuggestion(config, s).editor.root.props.accent).toBe('#0a7d33');
  });
});

describe('saved sections (VP-038)', () => {
  it('saves one section without private props, adds it back with new ids, and deletes it', () => {
    const hero = config.editor.content.find((c) => c.type === 'Hero'); hero.props.webhookUrl = 'https://hooks.example.com/x'; hero.props.headline = 'Keep this text';
    const idx = config.editor.content.indexOf(hero);
    const p = mount();
    p.querySelector('[aria-label="Section to save"]').value = String(idx);
    p.querySelector('[aria-label="Name for the saved section"]').value = 'My hero';
    click(p.querySelector('[data-save-section]'));
    const lib = createLibraryStore(storage, 'user_A').read();
    expect(lib.sections).toHaveLength(1);
    expect(JSON.stringify(lib.sections[0])).not.toContain('webhookUrl');
    expect(JSON.stringify(lib.sections[0])).toContain('Keep this text');
    const before = config.editor.content.length;
    click(p.querySelector('[data-add-section]'));
    const [next, opts] = setConfig.mock.calls[0];
    expect(opts).toEqual({ remount: true });
    expect(next.editor.content).toHaveLength(before + 1);
    const ids = next.editor.content.map((c) => c.props.id); expect(new Set(ids).size).toBe(ids.length);
    click(p.querySelector('[data-delete-section]'));
    expect(createLibraryStore(storage, 'user_A').read().sections).toEqual([]);
  });
  it('refuses a section whose block does not exist in this editor', () => {
    const lib = createLibraryStore(storage, 'user_A');
    lib.saveSection({ id: 'sec_x', kind: 'section', name: 'Odd', type: 'NoSuchBlock', version: 1, item: { type: 'NoSuchBlock', props: {} } });
    const p = mount();
    expect(p.textContent).toContain('needs: NoSuchBlock');
    click(p.querySelector('[data-add-section]'));
    expect(setConfig).not.toHaveBeenCalled();
    expect(p.querySelector('[data-library-status]').textContent).toContain('NoSuchBlock');
  });
});

describe('my templates (VP-039)', () => {
  it('saves the design without the video, contacts or publish settings, then applies it and starts a new page from it', async () => {
    config.publish = { seoTitle: 'Secret SEO' };
    const newPageFromTemplate = vi.fn().mockResolvedValue(undefined);
    const p = mount({ newPageFromTemplate });
    p.querySelector('[aria-label="Template name"]').value = 'Luna look';
    click(p.querySelector('[data-save-template]'));
    const lib = createLibraryStore(storage, 'user_A').read();
    expect(lib.templates).toHaveLength(1);
    expect(JSON.stringify(lib.templates[0])).not.toContain('Secret SEO');
    expect(lib.templates[0].leftOut).toContain('publish');
    expect(toLibraryShape(config).puck).toBe(config.editor);
    expect(fromLibraryShape({ puck: 1, a: 2 })).toEqual({ editor: 1, a: 2 });
    click(p.querySelector('[data-use-template]'));
    const [applied] = setConfig.mock.calls[0];
    expect(applied.editor.content.length).toBe(config.editor.content.length);
    expect(applied.headline).toBe('Hi');
    expect(applied.publish).toEqual({ seoTitle: 'Secret SEO' });   // the page keeps its own publish settings; the template never carried them
    click(p.querySelector('[data-new-from-template]'));
    await Promise.resolve();
    expect(newPageFromTemplate).toHaveBeenCalledTimes(1);
    expect(newPageFromTemplate.mock.calls[0][0].editor).toBeTruthy();
    expect(newPageFromTemplate.mock.calls[0][1]).toBe('Luna look');
  });
  it('says it is kept in this browser when there is no account sync, with a help button on each part', () => {
    const p = mount({ sync: false });
    expect(p.textContent).toMatch(/kept in this browser/i);
    ['libraryPanel', 'brandKit', 'savedSections', 'myTemplates'].forEach((id) => expect(p.querySelector(`[data-vp-tip="${id}"]`), id).toBeTruthy());
  });
});

describe('account sync of the library (VP-031/038/039)', () => {
  const reply = (status, body) => ({ status, json: async () => body });
  /** The `library` action of the server function, in memory. */
  const server = (mode = {}) => {
    const db = { section: [], template: [], brand_kit: [], calls: [] };
    const fetchImpl = async (url, init) => {
      const b = JSON.parse(init.body); db.calls.push(`${b.op}:${b.kind || ''}`);
      if (mode.down) return reply(503, { ok: false });
      if (b.op === 'list') return reply(200, { ok: true, sections: db.section, templates: db.template, kits: db.brand_kit });
      if (b.op === 'save') { db[b.kind] = [...db[b.kind].filter((x) => x.id !== b.item.id), b.item]; return reply(200, { ok: true }); }
      db[b.kind] = db[b.kind].filter((x) => x.id !== b.id); return reply(200, { ok: true });
    };
    return { db, fetchImpl };
  };
  const flush = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0)); };
  const click2 = (n) => n.dispatchEvent(new MouseEvent('click', { bubbles: true }));

  it('saving a brand kit sends it to the account and says so', async () => {
    const s = server();
    const p = mount({ sync: { fetchImpl: s.fetchImpl, getToken: async () => 'tok' } });
    await flush();
    p.querySelector('[aria-label="Kit name"]').value = 'Joe brand';
    click2(p.querySelector('[data-save-kit]'));
    await flush();
    expect(s.db.brand_kit.map((k) => k.name)).toEqual(['Joe brand']);
    expect(p.querySelector('[data-library-sync-note]').textContent).toMatch(/saved to your account too/i);
    expect(p.querySelector('[data-library-sync-note]').dataset.librarySyncState).toBe('synced');
  });
  it('items saved on another computer appear after the first pass', async () => {
    const s = server();
    const a = mount({ sync: { fetchImpl: s.fetchImpl, getToken: async () => 'tok' } });
    await flush();
    a.querySelector('[aria-label="Kit name"]').value = 'Shared kit';
    click2(a.querySelector('[data-save-kit]')); await flush();
    storage = mem(); // another computer: empty browser storage
    const b = mount({ sync: { fetchImpl: s.fetchImpl, getToken: async () => 'tok' } });
    await flush();
    expect(b.textContent).toContain('Shared kit');
  });
  it('deleting removes it from the account too', async () => {
    const s = server();
    const p = mount({ sync: { fetchImpl: s.fetchImpl, getToken: async () => 'tok' } });
    await flush();
    p.querySelector('[aria-label="Kit name"]').value = 'Gone soon';
    click2(p.querySelector('[data-save-kit]')); await flush();
    click2(p.querySelector('[data-delete-kit]')); await flush();
    expect(s.db.brand_kit).toEqual([]);
  });
  it('with the server down (or the table missing) everything still works in this browser and the note says so', async () => {
    const s = server({ down: true });
    const p = mount({ sync: { fetchImpl: s.fetchImpl, getToken: async () => 'tok' } });
    await flush();
    p.querySelector('[aria-label="Kit name"]').value = 'Local only';
    click2(p.querySelector('[data-save-kit]')); await flush();
    expect(p.textContent).toContain('Local only');
    expect(p.querySelector('[data-library-sync-note]').textContent).toMatch(/kept in this browser for now/i);
  });
  it('signed out (no owner id) never contacts the server', async () => {
    const s = server();
    const p = pageToolsPanel({ getConfig: () => config, setConfig, ownerId: () => 'anonymous', storage, knownTypes: () => known, templates: [], confirm: () => true, say, sync: { fetchImpl: s.fetchImpl, getToken: async () => 'tok' } });
    document.body.replaceChildren(p); await flush();
    expect(s.db.calls).toEqual([]);
    expect(p.querySelector('[data-library-sync-note]').dataset.librarySyncState).toBe('idle');
  });
});
