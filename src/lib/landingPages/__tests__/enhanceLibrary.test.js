import { describe, it, expect } from 'vitest';
import { TEMPLATES } from './helpers/ohbShape.js';
import { editorConfig as puckConfig } from '../editor/config.jsx';
import { listPageSections, makeSavedSection, importSection, missingTypes, scrubPrivate, makeSavedTemplate, templateToDraftConfig, createLibraryStore, typesIn, LIBRARY_LIMITS } from '../enhance/library.js';

const stub = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, raw: m }; };
const known = Object.keys(puckConfig.components);
const base = () => JSON.parse(JSON.stringify(TEMPLATES[0].editorData));
const idsOf = (data) => { const out = []; const walk = (l) => (Array.isArray(l) ? l : []).forEach((c) => { if (c?.props?.id) out.push(c.props.id); Object.values(c?.props || {}).forEach((v) => Array.isArray(v) && walk(v)); }); walk(data.content); return out; };

describe('saved sections (VP-038)', () => {
  it('lists the page sections with readable labels', () => {
    const l = listPageSections(base(), (t) => puckConfig.components[t]?.label);
    expect(l.length).toBeGreaterThan(2);
    expect(l[0]).toMatchObject({ index: 0, type: expect.any(String), label: expect.any(String) });
  });

  it('saves one section without its id and with a version', () => {
    const r = makeSavedSection({ data: base(), index: 1, name: '  My hero  ' });
    expect(r.ok).toBe(true);
    expect(r.section).toMatchObject({ name: 'My hero', version: 1, kind: 'section' });
    expect(r.section.item.props.id).toBeUndefined();
    expect(missingTypes(r.section, known)).toEqual([]);
  });

  it('rejects an index that is not a section', () => {
    expect(makeSavedSection({ data: base(), index: 999 }).ok).toBe(false);
    expect(makeSavedSection({ data: null, index: 0 }).ok).toBe(false);
  });

  it('leaves out credentials, tracking ids and secret-bearing addresses', () => {
    const data = { content: [{ type: 'TextBlock', props: { id: 'a', title: 'Hi', apiKey: 'sk-1', webhookUrl: 'https://x.test/h', pixelId: '123', link: 'https://x.test/a?token=abc', ok: 'https://x.test/fine', nested: [{ type: 'Grid', props: { id: 'b', secretNote: 'no', text: 'keep' } }] } }] };
    const r = makeSavedSection({ data, index: 0 });
    const text = JSON.stringify(r.section);
    expect(text).not.toMatch(/sk-1|x\.test\/h|123|token=abc|secretNote|"no"/);
    expect(text).toContain('https://x.test/fine');
    expect(text).toContain('keep');
    expect(r.section.removed).toBe(5);
  });

  it('adds the section to another page with new ids, at the end or a position', () => {
    const src = base();
    const saved = makeSavedSection({ data: src, index: 2, name: 'S' }).section;
    const target = base();
    const before = target.content.length;
    const end = importSection(target, saved, { knownTypes: known });
    expect(end.ok).toBe(true);
    expect(end.data.content).toHaveLength(before + 1);
    expect(end.data.content[before].type).toBe(saved.type);
    const mid = importSection(target, saved, { at: 1, knownTypes: known });
    expect(mid.data.content[1].type).toBe(saved.type);
    const all = idsOf(mid.data);
    expect(new Set(all).size).toBe(all.length);
    expect(target.content).toHaveLength(before); // the input page is not changed
  });

  it('refuses a section whose blocks this editor does not have', () => {
    const saved = makeSavedSection({ data: { content: [{ type: 'FutureBlock', props: { id: 'x' } }] }, index: 0 }).section;
    const r = importSection(base(), saved, { knownTypes: known });
    expect(r.ok).toBe(false);
    expect(r.missing).toEqual(['FutureBlock']);
  });

  it('refuses to go past 60 sections and a damaged record', () => {
    const full = { content: Array.from({ length: 60 }, (_, i) => ({ type: 'TextBlock', props: { id: `t${i}` } })) };
    const saved = makeSavedSection({ data: full, index: 0 }).section;
    expect(importSection(full, saved).ok).toBe(false);
    expect(importSection(base(), { item: null }).ok).toBe(false);
  });

  it('collects nested block types', () => {
    expect(typesIn({ type: 'A', props: { rows: [{ type: 'B', props: { x: [{ type: 'C', props: {} }] } }] } }).sort()).toEqual(['A', 'B', 'C']);
  });
});

describe('reusable templates (VP-039)', () => {
  const config = () => ({
    template: 'clean', theme: { accent: '#2563eb' }, puck: base(), publish: { slug: 'mine', redirectUrl: 'https://a.test' }, imports: { profile: { name: 'X' } },
    experiments: [{ id: 'e' }], brandKit: { accent: '#111111' }, video_url: 'https://v.test/a.mp4', contacts: [{ email: 'a@b.co' }],
    interactive: { cues: [] }, trackingId: 'UA-1', afterSubmit: { kind: 'message', message: 'Thanks' },
  });

  it('keeps the design and leaves out publishing, imports, contacts and the video', () => {
    const r = makeSavedTemplate({ config: config(), name: 'Spring offer' });
    expect(r.ok).toBe(true);
    const c = r.template.config;
    expect(Object.keys(c).sort()).toEqual(['afterSubmit', 'brandKit', 'interactive', 'puck', 'template', 'theme']);
    expect(r.template.leftOut).toEqual(expect.arrayContaining(['publish', 'imports', 'experiments', 'video_url', 'contacts']));
    expect(JSON.stringify(r.template)).not.toMatch(/mine|a@b\.co|v\.test|UA-1/);
  });

  it('needs a design', () => {
    expect(makeSavedTemplate({ config: { template: 'clean' } }).ok).toBe(false);
    expect(makeSavedTemplate({ config: null }).ok).toBe(false);
  });

  it('builds a new draft config with fresh ids and runs the supplied sanitizer', () => {
    const tpl = makeSavedTemplate({ config: config(), name: 'T' }).template;
    const seen = [];
    const draft = templateToDraftConfig(tpl, { sanitize: (c) => { seen.push(1); return c; } });
    expect(seen).toHaveLength(1);
    expect(draft.publish).toBeUndefined();
    const a = idsOf(tpl.config.puck); const b = idsOf(draft.puck);
    expect(b.length).toBe(a.length);
    expect(b.some((id) => a.includes(id))).toBe(false);
    expect(templateToDraftConfig(null)).toBeNull();
    expect(templateToDraftConfig({ config: { puck: {} } })).toBeNull();
  });
});

describe('the owner store', () => {
  it('is private to one owner', () => {
    const s = stub();
    const mine = createLibraryStore(s, 'user_1');
    const theirs = createLibraryStore(s, 'user_2');
    mine.saveSection(makeSavedSection({ data: base(), index: 1, name: 'A' }).section);
    expect(mine.read().sections).toHaveLength(1);
    expect(theirs.read().sections).toHaveLength(0);
    expect(mine.key).not.toBe(theirs.key);
  });

  it('replaces a section with the same name and raises its version', () => {
    const store = createLibraryStore(stub(), 'u');
    const one = makeSavedSection({ data: base(), index: 1, name: 'Hero' }).section;
    const first = store.saveSection(one);
    expect(first.replaced).toBe(false);
    const second = store.saveSection(makeSavedSection({ data: base(), index: 2, name: 'hero' }).section);
    expect(second.replaced).toBe(true);
    const lib = second.library.sections;
    expect(lib).toHaveLength(1);
    expect(lib[0].version).toBe(2);
    expect(lib[0].id).toBe(first.library.sections[0].id);
  });

  it('stops at the limit and removes by id', () => {
    const store = createLibraryStore(stub(), 'u');
    for (let i = 0; i < LIBRARY_LIMITS.sections; i += 1) expect(store.saveSection(makeSavedSection({ data: base(), index: 1, name: `S${i}` }).section).ok).toBe(true);
    expect(store.saveSection(makeSavedSection({ data: base(), index: 1, name: 'one too many' }).section).ok).toBe(false);
    const id = store.read().sections[0].id;
    const r = store.removeSection(id);
    expect(r.library.sections).toHaveLength(LIBRARY_LIMITS.sections - 1);
  });

  it('stores templates the same way', () => {
    const store = createLibraryStore(stub(), 'u');
    const t = makeSavedTemplate({ config: { template: 'clean', puck: base() }, name: 'T1' }).template;
    expect(store.saveTemplate(t).ok).toBe(true);
    expect(store.read().templates[0].name).toBe('T1');
    expect(store.removeTemplate(t.id).library.templates).toHaveLength(0);
  });

  it('re-cleans what it reads, so edited storage cannot bring a secret back', () => {
    const s = stub();
    const store = createLibraryStore(s, 'u');
    s.setItem(store.key, JSON.stringify({ sections: [{ id: 'x', name: 'Bad', item: { type: 'TextBlock', props: { title: 'ok', apiKey: 'sk-9' } } }, { id: 'y', item: 'nope' }], templates: [{ id: 't', name: 'T', config: { puck: { content: [{ type: 'TextBlock', props: { webhook: 'h' } }] } } }, { id: 'z' }] }));
    const lib = store.read();
    expect(lib.sections).toHaveLength(1);
    expect(lib.templates).toHaveLength(1);
    expect(JSON.stringify(lib)).not.toMatch(/sk-9|"webhook"/);
  });

  it('survives broken or missing storage', () => {
    expect(createLibraryStore(null, 'u').read()).toEqual({ schema: 1, sections: [], templates: [] });
    const s = stub(); const store = createLibraryStore(s, 'u'); s.setItem(store.key, '{not json');
    expect(store.read().sections).toEqual([]);
    const full = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    expect(createLibraryStore(full, 'u').saveSection(makeSavedSection({ data: base(), index: 1 }).section).ok).toBe(false);
  });

  it('scrubPrivate keeps ordinary values', () => {
    expect(scrubPrivate({ a: 'x', n: 3, list: [{ b: 'y' }] })).toEqual({ value: { a: 'x', n: 3, list: [{ b: 'y' }] }, removed: 0 });
  });
});
