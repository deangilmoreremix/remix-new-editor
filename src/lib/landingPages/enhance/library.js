/**
 * Saved sections and reusable templates (VP-038, VP-039).
 *
 * Both are owner-private copies of the owner's own design, kept in a per-owner store (the browser's localStorage today;
 * the store takes any getItem/setItem, so a server table can replace it). Nothing here is fetched or evaluated.
 *
 * What is never kept: props whose names look like credentials or tracking identifiers, string values that carry a
 * secret in the address (?token=, ?key=...), the page's publish settings, imported website data, contacts and leads.
 * Text the owner typed (names, prices, email addresses in a footer) is kept, because it is the design itself; the
 * panel tells people to read it before they reuse it.
 */
import { sanitizePuck } from './sanitizePuck.js';

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export const LIBRARY_SCHEMA = 1;
export const LIBRARY_LIMITS = Object.freeze({ sections: 50, templates: 30, itemBytes: 60000, totalBytes: 450000, name: 60, depth: 6, nodes: 400 });

/** Prop names that must never be copied into a reusable block. */
const PRIVATE_KEY = /(business[_-]?profile|secret|password|passwd|api[_-]?key|authori[sz]ation|bearer|credential|webhook|pixel|tracking|analytics[_-]?id|access[_-]?token|private|signing)/i;
/** A value whose address carries a secret: ...?token=abc, &key=..., &sig=... */
const SECRET_IN_URL = /[?&#](token|key|secret|sig|signature|auth|password|apikey|api_key|access_token)=/i;

const isItem = (v) => v && typeof v === 'object' && !Array.isArray(v) && typeof v.type === 'string' && v.props && typeof v.props === 'object' && !Array.isArray(v.props);

/** The block types inside an item, including blocks nested in slots. */
export function typesIn(item) {
  const out = new Set();
  const walk = (it, depth) => {
    if (!isItem(it) || depth > LIBRARY_LIMITS.depth) return;
    out.add(it.type);
    Object.values(it.props).forEach((v) => { if (Array.isArray(v)) v.forEach((x) => walk(x, depth + 1)); });
  };
  walk(item, 0);
  return [...out];
}

/** A copy without credential-like props or secret-bearing addresses. `removed` counts what was left out. */
export function scrubPrivate(value) {
  let removed = 0;
  let nodes = 0;
  const walk = (v, depth) => {
    nodes += 1;
    if (nodes > LIBRARY_LIMITS.nodes * 40 || depth > 14) return null;
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
    if (v && typeof v === 'object') {
      const out = {};
      Object.entries(v).forEach(([k, x]) => {
        if (PRIVATE_KEY.test(k)) { removed += 1; return; }
        out[k] = walk(x, depth + 1);
      });
      return out;
    }
    if (typeof v === 'string' && SECRET_IN_URL.test(v)) { removed += 1; return ''; }
    return v;
  };
  return { value: walk(value, 0), removed };
}

/** Give every item (and every nested item) a new id, so an imported block never collides with one already on the page. */
function freshIds(item, idGen) {
  const walk = (it, depth) => {
    if (!isItem(it) || depth > LIBRARY_LIMITS.depth) return it;
    const props = {};
    Object.entries(it.props).forEach(([k, v]) => { props[k] = Array.isArray(v) ? v.map((x) => walk(x, depth + 1)) : v; });
    props.id = idGen(it.type);
    return { ...it, props };
  };
  return walk(item, 0);
}

const randomPart = () => Math.random().toString(36).slice(2, 10);
export const makeId = (prefix) => `${String(prefix || 'item').replace(/[^A-Za-z0-9]/g, '').slice(0, 24) || 'item'}-${randomPart()}`;

const cleanName = (v, fallback) => clip(v, LIBRARY_LIMITS.name) || fallback;

// ---------------------------------------------------------------------------------------------------------------
// sections (VP-038)

/** The top-level sections of a page, for the "which section do you want to save" list. */
/** @param {any} data @param {any} [labelFor] @returns {any[]} */
export function listPageSections(data, labelFor = (t) => t) {
  return (Array.isArray(data?.content) ? data.content : []).filter(isItem).map((it, index) => ({ index, type: it.type, label: labelFor(it.type) || it.type, types: typesIn(it) }));
}

/** One top-level section of the page as a saved, sanitized copy. */
/** @param {any} [arg] @returns {any} */
export function makeSavedSection({ data, index, name, now = Date.now(), idGen = () => `sec_${randomPart()}${randomPart()}` } = {}) {
  const content = Array.isArray(data?.content) ? data.content : [];
  const item = content[index];
  if (!isItem(item)) return { ok: false, error: 'Choose a section from the page' };
  const { value, removed } = scrubPrivate(item);
  const bounded = sanitizePuck({ content: [value], root: { props: {} }, zones: {} });
  if (!bounded || !bounded.content[0]) return { ok: false, error: 'That section is too large to save' };
  const copy = bounded.content[0];
  if (JSON.stringify(copy).length > LIBRARY_LIMITS.itemBytes) return { ok: false, error: 'That section is too large to save' };
  const { id: _ignored, ...restProps } = copy.props;
  void _ignored;
  return {
    ok: true,
    section: {
      id: idGen(), kind: 'section', schema: LIBRARY_SCHEMA, name: cleanName(name, `${item.type} section`), type: copy.type, version: 1,
      savedAt: new Date(now).toISOString(), types: typesIn(copy), removed, item: { ...copy, props: restProps },
    },
  };
}

/** Whether every block type in a saved section exists in this editor (a design from another app version may not). */
/** @param {any} section @param {any} knownTypes @returns {string[]} */
export function missingTypes(section, knownTypes) {
  const known = new Set(knownTypes || []);
  return typesIn(section?.item).filter((t) => !known.has(t));
}

/** The page data with the saved section added (new ids throughout). `at` is the position; the default is the end. */
/** @param {any} data @param {any} section @param {any} [opts] @returns {any} */
export function importSection(data, section, { at, knownTypes, idGen = makeId } = {}) {
  if (!section || !isItem(section.item)) return { ok: false, error: 'That saved section is damaged' };
  const missing = knownTypes ? missingTypes(section, knownTypes) : [];
  if (missing.length) return { ok: false, error: `This editor does not have: ${missing.join(', ')}`, missing };
  const content = Array.isArray(data?.content) ? data.content.slice() : [];
  if (content.length >= 60) return { ok: false, error: 'The page already has 60 sections' };
  const { value } = scrubPrivate(section.item);
  const item = freshIds(value, idGen);
  const pos = Number.isInteger(at) ? Math.max(0, Math.min(content.length, at)) : content.length;
  content.splice(pos, 0, item);
  const next = sanitizePuck({ ...obj(data), content, root: obj(data?.root), zones: obj(data?.zones) });
  return next ? { ok: true, data: next } : { ok: false, error: 'The page would be too large' };
}

// ---------------------------------------------------------------------------------------------------------------
// templates (VP-039)

/** What a template keeps from a page's config. Everything else (publish settings, imports, contacts, video) is left out. */
export const TEMPLATE_KEEPS = Object.freeze(['template', 'theme', 'puck', 'brandKit', 'qualification', 'packages', 'calculator', 'afterSubmit', 'interactive']);
export const TEMPLATE_LEAVES_OUT = Object.freeze(['publish', 'imports', 'businessProfile', 'experiments', 'video_url', 'poster_url', 'contacts', 'leads']);

/** @param {any} [arg] @returns {any} */
export function makeSavedTemplate({ config, name, now = Date.now(), idGen = () => `tpl_${randomPart()}${randomPart()}` } = {}) {
  const c = obj(config);
  const puck = sanitizePuck(c.puck);
  if (!puck) return { ok: false, error: 'This page has no design to save yet' };
  const kept = {};
  TEMPLATE_KEEPS.forEach((k) => { if (c[k] !== undefined && c[k] !== null) kept[k] = c[k]; });
  kept.puck = puck;
  const { value, removed } = scrubPrivate(kept);
  if (JSON.stringify(value).length > 140000) return { ok: false, error: 'This design is too large to save as a template' };
  return {
    ok: true,
    template: {
      id: idGen(), kind: 'template', schema: LIBRARY_SCHEMA, name: cleanName(name, 'My template'), version: 1,
      savedAt: new Date(now).toISOString(), removed, leftOut: TEMPLATE_LEAVES_OUT.filter((k) => c[k] !== undefined && c[k] !== null && !(Array.isArray(c[k]) && !c[k].length)), config: value,
    },
  };
}

/** The config for a new draft page built from a saved template: its design, with new ids and nothing from the source page's publishing. */
/** @param {any} template @param {any} [opts] @returns {any} */
export function templateToDraftConfig(template, { sanitize } = {}) {
  if (!template || !template.config || !Array.isArray(template.config.puck?.content)) return null;
  const { value } = scrubPrivate(template.config);
  const content = value.puck.content.map((it) => freshIds(it, makeId));
  const cfg = { ...value, puck: { ...value.puck, content } };
  return typeof sanitize === 'function' ? sanitize(cfg) : cfg;
}

// ---------------------------------------------------------------------------------------------------------------
// the owner's store

const keyFor = (ownerId) => `vp-library:${String(ownerId || 'anonymous').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 80) || 'anonymous'}`;

const emptyLibrary = () => ({ schema: LIBRARY_SCHEMA, sections: [], templates: [] });

/** One saved section, re-checked: null when it is not a usable section. Used for storage reads and for items that arrive from the server. */
/** @param {any} raw @returns {any} */
export function cleanSavedSection(raw) {
  const sec = obj(raw);
  if (!isItem(sec.item) || typeof sec.id !== 'string' || !sec.id || sec.id.length > 80) return null;
  const { value } = scrubPrivate(sec.item);
  if (JSON.stringify(value).length > LIBRARY_LIMITS.itemBytes) return null;
  return { ...sec, kind: 'section', name: cleanName(sec.name, 'Saved section'), type: value.type, version: Math.max(1, Math.round(Number(sec.version)) || 1), types: typesIn(value), item: value };
}

/** One saved template, re-checked: null when it is not a usable template. */
/** @param {any} raw @returns {any} */
export function cleanSavedTemplate(raw) {
  const tpl = obj(raw);
  if (typeof tpl.id !== 'string' || !tpl.id || tpl.id.length > 80 || !Array.isArray(tpl.config?.puck?.content)) return null;
  const { value } = scrubPrivate(tpl.config);
  if (JSON.stringify(value).length > 140000) return null;
  return { ...tpl, kind: 'template', name: cleanName(tpl.name, 'My template'), version: Math.max(1, Math.round(Number(tpl.version)) || 1), config: value };
}

/** Re-check everything read back from storage: it may have been edited by hand or by an older version. */
function revalidate(raw) {
  const r = obj(raw);
  const sections = (Array.isArray(r.sections) ? r.sections : []).map(cleanSavedSection).filter(Boolean).slice(0, LIBRARY_LIMITS.sections);
  const templates = (Array.isArray(r.templates) ? r.templates : []).map(cleanSavedTemplate).filter(Boolean).slice(0, LIBRARY_LIMITS.templates);
  return { schema: LIBRARY_SCHEMA, sections, templates };
}

/** `storage` is anything with getItem/setItem (window.localStorage, or a stub). Private to `ownerId`. */
/** @param {any} storage @param {any} ownerId @returns {any} */
export function createLibraryStore(storage, ownerId) {
  const key = keyFor(ownerId);
  const read = () => { try { return revalidate(JSON.parse(storage?.getItem(key) || 'null')); } catch { return emptyLibrary(); } };
  const write = (lib) => {
    const text = JSON.stringify(lib);
    if (text.length > LIBRARY_LIMITS.totalBytes) return { ok: false, error: 'Your library is full. Delete something you no longer use.' };
    try { storage.setItem(key, text); return { ok: true }; } catch { return { ok: false, error: 'This browser could not store it (storage is full or blocked)' }; }
  };
  /** Saving under a name that already exists replaces that item and raises its version. */
  const upsert = (list, item, limit) => {
    const i = list.findIndex((x) => x.name.toLowerCase() === item.name.toLowerCase());
    if (i >= 0) { const next = list.slice(); next[i] = { ...item, id: list[i].id, version: (list[i].version || 1) + 1 }; return { list: next, replaced: true }; }
    if (list.length >= limit) return { list, full: true };
    return { list: [item, ...list], replaced: false };
  };
  return {
    key,
    read,
    saveSection(section) {
      const lib = read();
      const r = upsert(lib.sections, section, LIBRARY_LIMITS.sections);
      if (r.full) return { ok: false, error: `You can keep up to ${LIBRARY_LIMITS.sections} saved sections. Delete one first.` };
      const w = write({ ...lib, sections: r.list });
      return w.ok ? { ok: true, replaced: r.replaced, library: read() } : w;
    },
    saveTemplate(template) {
      const lib = read();
      const r = upsert(lib.templates, template, LIBRARY_LIMITS.templates);
      if (r.full) return { ok: false, error: `You can keep up to ${LIBRARY_LIMITS.templates} templates. Delete one first.` };
      const w = write({ ...lib, templates: r.list });
      return w.ok ? { ok: true, replaced: r.replaced, library: read() } : w;
    },
    /** Replace the whole library (after a merge with the server's copy). Everything is re-checked and capped again. */
    importLibrary(next) { const w = write(revalidate(next)); return w.ok ? { ok: true, library: read() } : w; },
    removeSection(id) { const lib = read(); const w = write({ ...lib, sections: lib.sections.filter((s) => s.id !== id) }); return w.ok ? { ok: true, library: read() } : w; },
    removeTemplate(id) { const lib = read(); const w = write({ ...lib, templates: lib.templates.filter((t) => t.id !== id) }); return w.ok ? { ok: true, library: read() } : w; },
  };
}
