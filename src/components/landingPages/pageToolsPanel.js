// Brand kits, saved sections and my templates (VP-030, VP-031, VP-038, VP-039) in the studio's Design tab.
// The working copy is kept in THIS browser for the signed-in owner (localStorage, key per owner id). When the owner is signed in and the
// server has the library table (migration 20261226000000_landing_page_library.sql), each item is also saved to the account through the
// `library` action of netlify/functions/landing-pages-server.js and merged back on open, so it follows the owner to another device.
// When that is not possible (signed out, function unreachable, table missing) nothing changes: it simply stays in this browser. The library helpers use the OHB naming (config.puck);
// this editor calls the same thing config.editor, so the two are bridged at the edge (toLibraryShape / fromLibraryShape).
import { createTip } from '../../lib/landingPages/tip.js';
import { createKitStore, makeSavedKit, applySavedKit, kitForPage, KIT_LIMITS } from '../../lib/landingPages/enhance/brandKits.js';
import { createLibraryStore, listPageSections, makeSavedSection, importSection, makeSavedTemplate, templateToDraftConfig, missingTypes, LIBRARY_LIMITS } from '../../lib/landingPages/enhance/library.js';
import { recommendTheme, applyBrandKitToRoot } from '../../lib/landingPages/enhance/brand.js';
import { createLibrarySync } from '../../lib/landingPages/enhance/librarySync.js';

const INPUT = 'w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs text-white placeholder:text-muted focus:outline-none focus:border-primary/50';
const BTN = 'inline-flex min-h-[44px] items-center justify-center rounded-lg border border-white/15 px-3 py-2 text-xs font-bold text-white hover:border-primary/60 hover:text-primary disabled:opacity-50';
const HEX6 = /^#[0-9a-f]{6}$/i;
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

// ---------------------------------------------------------------- pure helpers (unit-tested)

/** This editor's config in the shape the library helpers expect (their `puck` is our `editor`). */
export const toLibraryShape = (config) => ({ ...(config || {}), puck: config?.editor });
/** A library draft config back in this editor's shape. */
export function fromLibraryShape(cfg) {
  if (!cfg) return null;
  const { puck, ...rest } = cfg;
  return { ...rest, editor: puck };
}

const findLogo = (data) => {
  let found = '';
  const walk = (v, depth) => {
    if (found || depth > 8 || v == null) return;
    if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1)); return; }
    if (typeof v !== 'object') return;
    if (typeof v.logo === 'string' && /^https:\/\//i.test(v.logo)) { found = v.logo; return; }
    Object.values(v).forEach((x) => walk(x, depth + 1));
  };
  walk(data?.content, 0);
  return found;
};

/** The brand of the page as it is now: its accent, background and text colours, its fonts, its logo and its saved tagline. */
export function kitFromConfig(config) {
  const root = config?.editor?.root?.props || {};
  const saved = config?.brandKit || {};
  const colors = [...new Set([...(saved.colors || []), root.accent, root.background, root.text].filter((c) => typeof c === 'string' && HEX6.test(c)).map((c) => c.toLowerCase()))];
  const fonts = [root.headingFont, root.bodyFont].filter((f) => typeof f === 'string' && f);
  return { colors, fonts: fonts.length ? fonts : (saved.fonts || []), logoUrl: saved.logoUrl || findLogo(config?.editor), tagline: saved.tagline || '', tone: saved.tone || '' };
}

/** The config with a saved kit applied: accent and fonts on the page (contrast-checked), and the kit kept as the page's brand kit. */
export function applyKitToConfig(config, savedKit) {
  const editor = config?.editor;
  const rootProps = applySavedKit(editor?.root?.props, savedKit);
  const next = { ...config, brandKit: { ...(config?.brandKit || {}), ...kitForPage(savedKit) } };
  if (editor) next.editor = { ...editor, root: { ...(editor.root || {}), props: rootProps } };
  return next;
}

/** A design look suggested from the saved business profile, as a kit. null when there is no profile to read. */
export function suggestLook(config, templates) {
  const profile = config?.businessProfile;
  if (!profile || typeof profile !== 'object') return null;
  const rec = recommendTheme(profile, templates);
  return { ...rec, kit: { colors: [rec.palette.accent], fonts: rec.font ? [rec.font] : [] } };
}
export function applySuggestion(config, suggestion) {
  const editor = config?.editor;
  if (!editor || !suggestion) return config;
  const props = applyBrandKitToRoot(editor.root?.props, suggestion.kit);
  if (suggestion.palette?.background) props.background = suggestion.palette.background;
  if (suggestion.palette?.text) props.text = suggestion.palette.text;
  return { ...config, editor: { ...editor, root: { ...(editor.root || {}), props } } };
}

/** Where to keep the library: this browser, for this owner. Returns null stores when there is no storage or no owner. */
export function openStores(storage, ownerId) {
  return { kits: createKitStore(storage, ownerId), library: createLibraryStore(storage, ownerId) };
}

/** The one-line note under the panel title: where the saved items live right now. */
export const syncNote = (s) => (s === 'synced' ? 'Saved to your account too, so it follows you to another computer.'
  : s === 'checking' ? 'Checking your account copy...'
    : s === 'idle' ? 'Kept in this browser for your account only.'
      : 'Kept in this browser for now. It will be saved to your account once that is available.');

// ---------------------------------------------------------------- the panel

/**
 * @param {{
 *   getConfig: () => object, setConfig: (config: object, opts?: { remount?: boolean }) => void,
 *   ownerId: () => string, storage?: Storage, knownTypes: () => string[], labelFor?: (t: string) => string,
 *   templates: object[], newPageFromTemplate?: (config: object, name: string) => Promise<void>,
 *   confirm?: (msg: string) => boolean, say?: (msg: string) => void,
 *   sync?: false | { fetchImpl?: typeof fetch, serverUrl?: string, getToken?: () => Promise<string|null> },
 * }} io
 */
export function pageToolsPanel(io) {
  const storage = io.storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  const confirmFn = io.confirm || ((m) => globalThis.confirm(m));
  const root = el('details', 'rounded-xl border border-white/10 bg-white/5 text-xs text-secondary');
  root.dataset.libraryPanel = '';
  const sum = el('summary', 'cursor-pointer px-3 py-2 font-bold flex items-center gap-1', 'Brand kits, saved sections and my templates');
  sum.appendChild(createTip('libraryPanel'));
  const body = el('div', 'flex flex-col gap-4 p-3 border-t border-white/10');
  root.append(sum, body);
  const status = el('p', 'text-white', ''); status.setAttribute('role', 'status'); status.dataset.libraryStatus = '';
  const say = (m) => { status.textContent = m; io.say?.(m); };
  const stores = () => openStores(storage, io.ownerId());
  // Account sync (VP-031/038/039). Best effort and never throws into the panel; `syncState` only drives the one-line note.
  const owner = io.ownerId();
  const sync = io.sync !== false && storage && owner && owner !== 'anonymous'
    ? createLibrarySync({ ownerId: owner, storage, stores: stores(), ...(io.sync || {}) }) : null;
  let syncState = sync ? 'checking' : 'idle';
  const noteEl = el('p', ''); noteEl.dataset.librarySyncNote = '';
  const drawNote = () => { noteEl.textContent = syncNote(syncState); noteEl.dataset.librarySyncState = syncState; };
  const track = (p) => { p?.then((r) => { syncState = r.state; drawNote(); }).catch(() => { syncState = 'offline'; drawNote(); }); };
  const pushKind = (kind, id, getItem) => { if (sync) { const item = getItem(); if (item) track(sync.push(kind, item)); } };
  const removeKind = (kind, id) => { if (sync) track(sync.remove(kind, id)); };
  const isTyping = () => { const a = root.ownerDocument.activeElement; return !!a && root.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
  let pulled = false;
  const pullNow = () => {
    if (!sync || pulled) return; pulled = true;
    sync.pull().then((r) => {
      syncState = r.state;
      // Never redraw under someone who is typing in a field of this panel: the pulled items show on the next redraw.
      const typing = isTyping();
      if (r.changed && !typing) draw(); else drawNote();
    }).catch(() => { syncState = 'offline'; drawNote(); });
  };
  const section = (title, tipId, note) => {
    const s = el('div', 'flex flex-col gap-2'); s.dataset.librarySection = tipId;
    const h = el('div', 'font-bold text-white flex items-center gap-1', title); h.appendChild(createTip(tipId));
    s.append(h, el('p', '', note));
    return s;
  };
  const nameInput = (label, value) => { const i = el('input', INPUT); i.setAttribute('aria-label', label); i.placeholder = label; i.value = value || ''; i.maxLength = 60; return i; };
  const row = (text, ...buttons) => { const r = el('div', 'flex flex-wrap items-center gap-2 rounded-lg border border-white/10 p-2'); r.append(el('span', 'flex-1 min-w-[8rem] text-white', text), ...buttons); return r; };
  const btn = (label, onClick, extra = {}) => { const b = el('button', BTN, label); b.type = 'button'; Object.entries(extra).forEach(([k, v]) => b.setAttribute(k, v)); b.addEventListener('click', onClick); return b; };

  function draw() {
    body.replaceChildren();
    const { kits, library } = stores();
    const savedKits = kits.read();
    const lib = library.read();
    const config = io.getConfig() || {};
    drawNote();
    body.appendChild(noteEl);

    // ---- brand kits (VP-030, VP-031)
    const kitSec = section('Brand kits', 'brandKit', 'The colours, fonts, logo and tagline of this page, saved under a name and applied to any other page.');
    const kitName = nameInput('Kit name', config.brandKit?.name || '');
    kitSec.append(kitName, btn('Save this page\'s brand as a kit', () => {
      const made = makeSavedKit({ kit: kitFromConfig(io.getConfig()), name: kitName.value });
      if (!made.ok) { say(made.error); return; }
      const r = kits.save(made.kit);
      if (r.ok) pushKind('brand_kit', made.kit.id, () => kits.read().find((k) => k.id === made.kit.id));
      say(r.ok ? (r.replaced ? `Updated the kit "${made.kit.name}".` : `Saved the kit "${made.kit.name}".`) : r.error); draw();
    }, { 'data-save-kit': '' }));
    savedKits.forEach((k) => {
      const swatches = el('span', 'inline-flex gap-1'); k.kit.colors.slice(0, 4).forEach((c) => { const s = el('span', 'inline-block w-4 h-4 rounded border border-white/30'); s.style.background = c; s.title = c; swatches.appendChild(s); });
      kitSec.appendChild(row(`${k.name} (v${k.version})`, swatches,
        btn('Use on this page', () => { io.setConfig(applyKitToConfig(io.getConfig(), k), { remount: true }); say(`Applied "${k.name}": colours and fonts that read well on this page were used.`); }, { 'data-use-kit': k.id }),
        btn('Delete', () => { if (!confirmFn(`Delete the brand kit "${k.name}"?`)) return; kits.remove(k.id); removeKind('brand_kit', k.id); say('Deleted.'); draw(); }, { 'data-delete-kit': k.id })));
    });
    if (!savedKits.length) kitSec.appendChild(el('p', '', `No brand kits yet (up to ${KIT_LIMITS.kits}).`));
    // suggest a look
    const suggestOut = el('p', 'text-white'); suggestOut.dataset.suggestOut = '';
    kitSec.append(btn('Suggest a look from the business profile', () => {
      const s = suggestLook(io.getConfig(), io.templates);
      if (!s) { suggestOut.textContent = 'There is no business profile on this page yet. Create the page from a website to get one.'; return; }
      suggestOut.textContent = `Suggested: ${s.template?.name ? `the "${s.template.name}" design, ` : ''}accent ${s.palette.accent}${s.font ? `, font ${s.font}` : ''}. ${s.accessible ? 'These colours read well together.' : 'Check the contrast before using it.'}`;
      const apply = btn('Apply the suggested colours and font', () => { io.setConfig(applySuggestion(io.getConfig(), s), { remount: true }); say('Applied the suggested colours and font.'); }, { 'data-apply-suggestion': '' });
      suggestOut.appendChild(document.createElement('br')); suggestOut.appendChild(apply);
    }, { 'data-suggest-look': '' }), suggestOut);
    body.appendChild(kitSec);

    // ---- saved sections (VP-038)
    const secSec = section('Saved sections', 'savedSections', 'Save one section of this page and add it to any other page. Read the text before you reuse it: names, prices and addresses you typed are kept.');
    const sections = listPageSections(config.editor, io.labelFor);
    const pick = el('select', INPUT); pick.setAttribute('aria-label', 'Section to save');
    sections.forEach((s) => { const o = el('option', '', `${s.index + 1}. ${s.label}`); o.value = String(s.index); pick.appendChild(o); });
    const secName = nameInput('Name for the saved section', '');
    secSec.append(pick, secName, btn('Save this section', () => {
      if (!sections.length) { say('This page has no section to save yet.'); return; }
      const made = makeSavedSection({ data: io.getConfig().editor, index: Number(pick.value), name: secName.value });
      if (!made.ok) { say(made.error); return; }
      const r = library.saveSection(made.section);
      if (r.ok) pushKind('section', made.section.id, () => library.read().sections.find((s) => s.id === made.section.id));
      say(r.ok ? `Saved "${made.section.name}"${made.section.removed ? ` (${made.section.removed} private value${made.section.removed === 1 ? '' : 's'} left out)` : ''}.` : r.error); draw();
    }, { 'data-save-section': '' }));
    lib.sections.forEach((s) => {
      const missing = missingTypes(s, io.knownTypes());
      secSec.appendChild(row(`${s.name} (${s.type}, v${s.version})${missing.length ? ` needs: ${missing.join(', ')}` : ''}`,
        btn('Add to this page', () => {
          const r = importSection(io.getConfig().editor, s, { knownTypes: io.knownTypes() });
          if (!r.ok) { say(r.error); return; }
          io.setConfig({ ...io.getConfig(), editor: r.data }, { remount: true }); say(`Added "${s.name}" at the end of the page.`);
        }, { 'data-add-section': s.id }),
        btn('Delete', () => { if (!confirmFn(`Delete the saved section "${s.name}"?`)) return; library.removeSection(s.id); removeKind('section', s.id); say('Deleted.'); draw(); }, { 'data-delete-section': s.id })));
    });
    if (!lib.sections.length) secSec.appendChild(el('p', '', `No saved sections yet (up to ${LIBRARY_LIMITS.sections}).`));
    body.appendChild(secSec);

    // ---- my templates (VP-039)
    const tplSec = section('My templates', 'myTemplates', 'Save this page\'s whole design (not its video, contacts, leads or publishing settings) and start from it later.');
    const tplName = nameInput('Template name', '');
    tplSec.append(tplName, btn('Save this page as a template', () => {
      const made = makeSavedTemplate({ config: toLibraryShape(io.getConfig()), name: tplName.value });
      if (!made.ok) { say(made.error); return; }
      const r = library.saveTemplate(made.template);
      if (r.ok) pushKind('template', made.template.id, () => library.read().templates.find((x) => x.id === made.template.id));
      say(r.ok ? `Saved the template "${made.template.name}". Left out: ${made.template.leftOut.length ? made.template.leftOut.join(', ') : 'nothing to leave out'}.` : r.error); draw();
    }, { 'data-save-template': '' }));
    lib.templates.forEach((t) => {
      const draft = () => fromLibraryShape(templateToDraftConfig(t));
      const buttons = [btn('Use on this page', () => {
        const d = draft(); if (!d) { say('That template is damaged.'); return; }
        if (!confirmFn(`Replace this page's design with "${t.name}"? Your headline, form and video stay; the design and brand are replaced.`)) return;
        io.setConfig({ ...io.getConfig(), ...d, headline: io.getConfig().headline, form: io.getConfig().form }, { remount: true }); say(`Applied "${t.name}".`);
      }, { 'data-use-template': t.id })];
      if (io.newPageFromTemplate) buttons.push(btn('New page from it', async () => {
        const d = draft(); if (!d) { say('That template is damaged.'); return; }
        try { await io.newPageFromTemplate(d, t.name); say(`Created a draft page from "${t.name}", with this page's video.`); } catch (err) { say(err?.message || 'Could not create the page'); }
      }, { 'data-new-from-template': t.id }));
      buttons.push(btn('Delete', () => { if (!confirmFn(`Delete the template "${t.name}"?`)) return; library.removeTemplate(t.id); removeKind('template', t.id); say('Deleted.'); draw(); }, { 'data-delete-template': t.id }));
      tplSec.appendChild(row(`${t.name} (v${t.version})`, ...buttons));
    });
    if (!lib.templates.length) tplSec.appendChild(el('p', '', `No templates yet (up to ${LIBRARY_LIMITS.templates}).`));
    body.appendChild(tplSec);
    body.appendChild(status);
  }
  draw();
  pullNow();
  root.refresh = draw;
  root.addEventListener('toggle', () => { if (root.open && !isTyping()) draw(); });
  return root;
}
