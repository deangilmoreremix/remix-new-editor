// src/components/modals/BrandKitModal.js
// A modal that is only the Brand Kit: paste a business website, review what was found (logo, colors, copy,
// images), optionally scan its other pages for fonts / tone / offers, save it, and start a
// video, Cinema, Storyboard or Video Agent project from it.
//
// It is NOT the personalization modal and shares no state with it. All logic lives in lib/brandKit.js; Look deeper uses the same shared discovery
// service as the research card (lib/brandKitDeep.js).

import { deepenBrandKit } from '../../lib/brandKitDeep.js';
import { putBrandKit } from '../../lib/brandKitStore.js';
import {
  BRAND_TARGETS, buildBrandKit, saveBrandKit, discoverBrand, scanAndSaveBrandKit, makeBrandProject, buildBrandBrief,
} from '../../lib/brandKit.js';

const FIELD = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-sm placeholder:text-muted focus:outline-none focus:border-primary/50';
const BTN = 'whitespace-nowrap rounded-xl border border-white/20 px-4 py-2 text-xs font-bold uppercase tracking-wide text-white disabled:opacity-50';
const BTN_PRIMARY = 'whitespace-nowrap shrink-0 rounded-xl border border-primary px-4 py-2 text-xs font-bold uppercase tracking-wide text-primary disabled:opacity-50';
const SELECT = 'rounded-xl border border-white/20 bg-transparent px-3 py-2 text-xs font-bold text-white';
const LABEL = 'text-[11px] font-bold uppercase tracking-wider text-muted';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const isHttp = (u) => { try { const p = new URL(u).protocol; return p === 'http:' || p === 'https:'; } catch { return false; } };

/**
 * Open the Brand Kit modal. `url` pre-fills the website field. Resolves nothing; close with Esc, the backdrop or ✕.
 * Returns a function that closes it.
 */
export function openBrandKitModal({ url = '', researchClient = null } = {}) {
  if (typeof document === 'undefined') return () => {};
  // One at a time: the Find My Brand page opens it on arrival, and its button must not stack a second copy.
  const already = document.querySelector('[data-testid="brand-kit-modal"]');
  if (already) return () => already.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  const opener = document.activeElement;

  const state = {
    url,
    input: null, // { research, assets } from discovery
    name: '', offer: '', cta: '',
    excluded: new Set(),
    filter: 'all', // image category chip
    logoUrl: '', // the logo picked among the found logos ('' = the site's own choice)
    lists: null, // editable tone / offers chips; null = whatever the site gave
    colors: null, // the person's own palette edits; null = whatever the site gave
    status: 'idle', // idle | finding
    error: '',
    saved: null,
    scan: { status: 'idle', message: '' },
    deep: { status: 'idle', message: '' }, logoPick: '',
    target: 'video', duration: 15, aspect: '9:16',
  };

  const overlay = el('div', 'fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 p-3 md:p-6');
  overlay.setAttribute('data-testid', 'brand-kit-modal');
  const dialog = el('div', 'relative w-full max-w-3xl max-h-full overflow-y-auto custom-scrollbar rounded-2xl border border-white/10 bg-[#0d0d10] p-5 md:p-7 text-white');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Find My Brand');
  overlay.appendChild(dialog);

  const close = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    try { opener?.focus?.(); } catch { /* ignore */ }
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });

  const currentKit = () => {
    if (!state.input) return null;
    const assets = state.input.assets.filter((a) => !state.excluded.has(a.id));
    const kit = buildBrandKit({
      research: state.input.research,
      client: { businessName: state.name, offer: state.offer, callToAction: state.cta, website: state.input.research.canonicalUrl },
      assets,
    });
    // A logo picked in the image list, or from the deeper read, stays picked when the kit is rebuilt and saved again.
    if (kit && (state.logoUrl || state.logoPick)) kit.logoUrl = state.logoUrl || state.logoPick;
    if (kit && state.lists) { kit.toneOfVoice = state.lists.toneOfVoice; kit.offerings = state.lists.offerings; }
    if (kit && state.colors) { kit.primaryColors = state.colors.slice(0, 2); kit.secondaryColors = state.colors.slice(2, 6); }
    return kit;
  };

  // saveBrandKit ignores empty lists when merging, so write the edited lists back explicitly (lets "remove all" stick).
  const persist = (kit) => {
    const saved = saveBrandKit(kit);
    return saved && state.lists ? putBrandKit({ ...saved, toneOfVoice: state.lists.toneOfVoice, offerings: state.lists.offerings }) : saved;
  };

  async function find() {
    state.error = '';
    state.status = 'finding';
    render();
    const prevSite = state.input?.research?.canonicalUrl;
    try {
      state.input = await discoverBrand(state.url);
      // A new brand replaces the old one: a logo picked for the old brand, and a deeper read still running for it, must not carry over.
      state.gen = (state.gen || 0) + 1;
      state.deep = { status: 'idle', message: '' }; // the old deeper read is ignored when it returns, so its "reading" state must not stay
      if (state.input?.research?.canonicalUrl !== prevSite) state.logoPick = '';
      state.excluded = new Set();
      state.saved = null;
      state.scan = { status: 'idle', message: '' };
      const probe = buildBrandKit({ research: state.input.research, client: {}, assets: state.input.assets });
      state.name = probe?.brandName || '';
      state.offer = ''; state.cta = ''; state.lists = null; state.filter = 'all'; state.logoUrl = '';
    } catch (e) {
      state.error = e?.message || 'Could not find that brand';
    }
    state.status = 'idle';
    render();
  }

  async function scan() {
    const kit = currentKit();
    if (!kit) return;
    state.scan = { status: 'scanning', message: '' };
    render();
    try {
      state.lists = null; // re-seed the editable lists from what the scan found
      state.saved = await scanAndSaveBrandKit(kit);
      const n = (state.saved.scannedPages || []).length;
      const thin = state.saved.jsRendered ? ' — this site draws its pages with JavaScript, so we could only read its shell. Add the details by hand.' : '';
      state.scan = { status: 'done', message: `Read ${n} page${n === 1 ? '' : 's'}${thin}` };
    } catch (e) {
      state.scan = { status: 'error', message: e?.message || 'Could not scan that website' };
    }
    render();
  }

  async function deeper() {
    const kit = currentKit();
    if (!kit) return;
    state.deep = { status: 'reading', message: '' };
    const gen = state.gen || 0; // a result for a brand that has since been replaced is not shown for the new one
    render();
    let saved = null;
    try { saved = saveBrandKit(kit); } catch (e) { state.deep = { status: 'error', message: e?.message || "Couldn't save your Brand Kit." }; render(); return; }
    const r = await deepenBrandKit(saved, { client: researchClient || undefined, onUpdate: (u) => { if (gen !== (state.gen || 0)) return; state.deep = { status: 'reading', message: u.pagesCrawled ? `Read ${u.pagesCrawled} pages so far` : '' }; render(); } });
    if (gen !== (state.gen || 0)) { if (r.ok) putBrandKit(r.brand); return; } // still saved for the brand it was read for
    if (!r.ok) state.deep = { status: 'error', message: r.error };
    else {
      state.saved = putBrandKit(r.brand);
      state.deep = { status: 'done', message: r.filled.length ? `Added: ${r.filled.join(', ')}` : 'Nothing new to add: what you have already covers it.' };
    }
    render();
  }

  function pickLogo(u) {
    state.logoPick = u; state.logoUrl = ''; // the latest pick wins
    if (state.saved) state.saved = putBrandKit({ ...state.saved, logoUrl: u });
    render();
  }

  function save() {
    const kit = currentKit();
    if (!kit) return;
    try {
      state.saved = persist(kit);
      state.error = '';
    } catch (e) {
      state.error = e?.message || "Couldn't save your Brand Kit.";
    }
    render();
  }

  function make() {
    const kit = currentKit();
    if (!kit) return;
    let brand;
    try {
      brand = persist(kit);
    } catch (e) {
      state.error = e?.message || "Couldn't save your Brand Kit.";
      render();
      return; // stay open: the studio would start without a saved kit
    }
    state.saved = brand;
    makeBrandProject(brand, state.target, { duration: state.duration, aspectRatio: state.aspect });
    close();
  }

  function field(label, value, onInput, placeholder) {
    const wrap = el('label', 'flex flex-col gap-1 min-w-0');
    wrap.appendChild(el('span', LABEL, label));
    const input = el('input', FIELD);
    input.type = 'text';
    input.value = value;
    if (placeholder) input.placeholder = placeholder;
    input.addEventListener('input', () => onInput(input.value));
    wrap.appendChild(input);
    return wrap;
  }

  function select(label, options, value, onChange) {
    const s = el('select', SELECT);
    s.setAttribute('aria-label', label);
    options.forEach(([v, text]) => {
      const o = el('option', '', text);
      o.value = String(v);
      o.style.color = '#000';
      if (String(v) === String(value)) o.selected = true;
      s.appendChild(o);
    });
    s.addEventListener('change', () => onChange(s.value));
    return s;
  }

  function render() {
    const keepScroll = dialog.scrollTop;
    dialog.replaceChildren();

    const head = el('div', 'flex items-start justify-between gap-3 mb-4');
    const titles = el('div');
    titles.appendChild(el('h2', 'text-xl font-black tracking-tight', 'Find My Brand'));
    titles.appendChild(el('p', 'text-xs text-secondary mt-1', 'Paste a business website to pull its logo, colors, copy and images — then make a video from it.'));
    head.appendChild(titles);
    const x = el('button', 'text-white/70 hover:text-white text-lg leading-none px-2', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', close);
    head.appendChild(x);
    dialog.appendChild(head);

    // 1. Find
    const form = el('form', 'flex flex-col sm:flex-row gap-2 mb-2');
    const input = el('input', FIELD);
    input.type = 'text';
    input.value = state.url;
    input.placeholder = 'https://yourbusiness.com';
    input.setAttribute('aria-label', 'Business website');
    input.addEventListener('input', () => { state.url = input.value; });
    const go = el('button', BTN_PRIMARY, state.status === 'finding' ? 'Finding…' : state.input ? 'Find again' : 'Find brand');
    go.type = 'submit';
    go.disabled = state.status === 'finding';
    form.append(input, go);
    form.addEventListener('submit', (e) => { e.preventDefault(); find(); });
    dialog.appendChild(form);
    if (state.error) {
      const err = el('p', 'text-xs text-red-300 mb-3', state.error);
      err.setAttribute('role', 'alert');
      dialog.appendChild(err);
    }

    const kit = currentKit();
    if (!kit) {
      dialog.appendChild(el('p', 'text-xs text-muted mt-4', 'We read only the public page. Nothing is generated or charged, and nothing is saved until you press Save.'));
      dialog.scrollTop = keepScroll;
      return;
    }
    const shown = state.saved || kit;

    // 2. What was found
    const found = el('div', 'mt-4 rounded-2xl border border-white/10 bg-white/5 p-4 flex flex-col gap-4');
    found.setAttribute('data-testid', 'brand-kit-found');
    const top = el('div', 'flex items-center gap-3 flex-wrap');
    if (isHttp(kit.logoUrl)) {
      const logo = el('img', 'h-12 max-w-[120px] object-contain rounded bg-white p-1');
      logo.src = kit.logoUrl; logo.alt = `${kit.brandName} logo`; logo.referrerPolicy = 'no-referrer';
      top.appendChild(logo);
    }
    const nameBox = el('div', 'min-w-0');
    nameBox.appendChild(el('div', 'text-base font-extrabold truncate', kit.brandName));
    nameBox.appendChild(el('div', 'text-xs text-secondary', [kit.industry, kit.url && new URL(kit.url).hostname.replace(/^www\./, '')].filter(Boolean).join(' · ')));
    top.appendChild(nameBox);
    // Colors: what the site gave, editable (remove one, add your own).
    if (!state.colors) state.colors = [...kit.primaryColors, ...kit.secondaryColors];
    const sw = el('div', 'flex flex-wrap items-center gap-1.5 ml-auto');
    sw.setAttribute('aria-label', 'Brand colors');
    state.colors.forEach((c, i) => {
      const dot = el('button', 'relative inline-flex w-6 h-6 rounded-full border border-white/25 text-[10px] leading-none items-center justify-center text-transparent hover:text-white');
      dot.type = 'button'; dot.style.background = c; dot.title = `${c} (click to remove)`; dot.textContent = '✕';
      dot.setAttribute('aria-label', `Remove color ${c}`);
      dot.addEventListener('click', () => { state.colors.splice(i, 1); render(); });
      sw.appendChild(dot);
    });
    if (state.colors.length < 6) {
      const add = el('input', 'w-20 bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-[11px] text-white placeholder:text-muted');
      add.type = 'text'; add.placeholder = '#rrggbb'; add.maxLength = 7; add.setAttribute('aria-label', 'Add a brand color');
      add.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const v = add.value.trim().toLowerCase();
        if (/^#[0-9a-f]{6}$/.test(v) && !state.colors.includes(v)) { state.colors.push(v); render(); } else add.style.borderColor = '#f87171';
      });
      sw.appendChild(add);
    }
    top.appendChild(sw);
    found.appendChild(top);
    if (kit.valueProposition) found.appendChild(el('p', 'text-xs text-secondary leading-relaxed', kit.valueProposition.slice(0, 260)));

    const edit = el('div', 'grid grid-cols-1 sm:grid-cols-3 gap-3');
    edit.append(
      field('Business name', state.name, (v) => { state.name = v; }),
      field('Offer (optional)', state.offer, (v) => { state.offer = v; }, 'e.g. 20% off your first order'),
      field('Call to action (optional)', state.cta, (v) => { state.cta = v; }, 'e.g. Book today'),
    );
    found.appendChild(edit);

    // Images: click to keep or drop
    const imgs = state.input.assets.filter((a) => isHttp(a.previewUrl));
    if (imgs.length) {
      const block = el('div', 'flex flex-col gap-2');
      block.appendChild(el('div', LABEL, `Images (${imgs.length - state.excluded.size} of ${imgs.length} kept — click to drop or keep)`));
      // Category chips (only worth showing when there is more than one kind of image).
      const counts = {};
      imgs.forEach((a) => { counts[a.category] = (counts[a.category] || 0) + 1; });
      const cats = Object.keys(counts);
      if (state.filter !== 'all' && !counts[state.filter]) state.filter = 'all';
      const shownImgs = state.filter === 'all' ? imgs : imgs.filter((a) => a.category === state.filter);
      if (cats.length > 1) {
        const chips = el('div', 'flex flex-wrap gap-1.5');
        chips.setAttribute('data-testid', 'brand-kit-image-filter');
        [['all', imgs.length], ...cats.map((c) => [c, counts[c]])].forEach(([c, n]) => {
          const chip = el('button', `rounded-full border px-2.5 py-1 text-[11px] ${state.filter === c ? 'border-primary text-white' : 'border-white/15 text-secondary'}`, `${c} ${n}`);
          chip.type = 'button'; chip.setAttribute('aria-pressed', String(state.filter === c));
          chip.addEventListener('click', () => { state.filter = c; render(); });
          chips.appendChild(chip);
        });
        block.appendChild(chips);
      }
      // Logo picker: when more than one logo was found, choose which one the brief uses.
      const logos = imgs.filter((a) => a.category === 'logo');
      if (logos.length > 1) {
        const lp = el('div', 'flex flex-wrap items-center gap-2');
        lp.setAttribute('data-testid', 'brand-kit-logo-picker');
        lp.appendChild(el('span', LABEL, 'Logo'));
        const current = state.logoUrl || kit.logoUrl;
        logos.forEach((a) => {
          const pick = el('button', `w-12 h-12 rounded-lg border bg-white/5 overflow-hidden ${a.previewUrl === current ? 'border-primary' : 'border-white/15'}`);
          pick.type = 'button'; pick.setAttribute('aria-pressed', String(a.previewUrl === current)); pick.setAttribute('aria-label', 'Use this logo');
          const im = el('img', 'w-full h-full object-contain'); im.src = a.previewUrl; im.alt = ''; im.referrerPolicy = 'no-referrer';
          pick.appendChild(im);
          pick.addEventListener('click', () => { state.logoUrl = a.previewUrl; state.logoPick = ''; render(); });
          lp.appendChild(pick);
        });
        block.appendChild(lp);
      }
      const bulk = el('div', 'flex gap-2');
      const keepAll = el('button', 'text-[11px] underline text-secondary', 'Keep all'); keepAll.type = 'button';
      keepAll.addEventListener('click', () => { shownImgs.forEach((a) => state.excluded.delete(a.id)); render(); });
      const dropAll = el('button', 'text-[11px] underline text-secondary', 'Drop all'); dropAll.type = 'button';
      dropAll.addEventListener('click', () => { shownImgs.forEach((a) => state.excluded.add(a.id)); render(); });
      bulk.append(keepAll, dropAll);
      block.appendChild(bulk);
      const grid = el('div', 'grid grid-cols-3 sm:grid-cols-5 gap-2');
      shownImgs.forEach((a) => {
        const dropped = state.excluded.has(a.id);
        const b = el('button', `relative aspect-square overflow-hidden rounded-lg border ${dropped ? 'border-white/10 opacity-40' : 'border-primary/60'}`);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(!dropped));
        b.setAttribute('aria-label', `${a.category} image, ${dropped ? 'dropped' : 'kept'}`);
        const im = el('img', 'absolute inset-0 w-full h-full object-cover');
        im.src = a.previewUrl; im.alt = ''; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer';
        im.onerror = () => { b.style.display = 'none'; };
        b.appendChild(im);
        b.appendChild(el('span', 'absolute bottom-0 inset-x-0 bg-black/60 text-[9px] uppercase tracking-wide py-0.5 text-center', a.category));
        b.addEventListener('click', () => { state.excluded.has(a.id) ? state.excluded.delete(a.id) : state.excluded.add(a.id); render(); });
        grid.appendChild(b);
      });
      block.appendChild(grid);
      found.appendChild(block);
    }

    // Deep-scan results: tone and offers are editable chips; the rest is read-only.
    if (!state.lists) state.lists = { toneOfVoice: [...(shown.toneOfVoice || [])], offerings: [...(shown.offerings || [])] };
    const chipEditor = (label, key, note, placeholder) => {
      const list = state.lists[key];
      const wrap = el('div', 'flex flex-col gap-1');
      wrap.setAttribute('data-testid', `brand-kit-${key}`);
      wrap.appendChild(el('span', LABEL, note ? `${label} ${note}` : label));
      const row = el('div', 'flex flex-wrap items-center gap-1.5');
      list.forEach((t, i) => {
        const chip = el('button', 'inline-flex items-center gap-1 rounded-full border border-white/20 px-2.5 py-1 text-xs text-white hover:border-red-400/60', t);
        chip.type = 'button'; chip.title = 'Click to remove'; chip.setAttribute('aria-label', `Remove ${t}`);
        chip.appendChild(el('span', 'text-muted', '✕'));
        chip.addEventListener('click', () => { list.splice(i, 1); render(); });
        row.appendChild(chip);
      });
      if (list.length < 8) {
        const add = el('input', 'w-40 bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-white placeholder:text-muted');
        add.type = 'text'; add.maxLength = 60; add.placeholder = placeholder; add.setAttribute('aria-label', `Add to ${label}`);
        add.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const v = add.value.trim();
          if (v && !list.some((x) => x.toLowerCase() === v.toLowerCase())) { list.push(v); render(); }
        });
        row.appendChild(add);
      }
      wrap.appendChild(row);
      return wrap;
    };
    found.appendChild(chipEditor('Tone', 'toneOfVoice', shown.inferredFields?.includes('toneOfVoice') ? '(inferred from the site’s wording)' : '', 'e.g. friendly'));
    found.appendChild(chipEditor('Offers', 'offerings', '', 'e.g. Drain cleaning'));

    const org = shown.org || {};
    const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
    const lines = [
      shown.fonts?.length && ['Fonts', shown.fonts.slice(0, 3).join(', ')],
      shown.testimonials?.length && ['Customer quote', `“${shown.testimonials[0].slice(0, 140)}”`],
      org.socials?.length && ['Found on site — social', org.socials.map(host).filter(Boolean).join(', ')],
      org.phone && ['Found on site — phone', org.phone],
      org.email && ['Found on site — email', org.email],
      org.address && ['Found on site — address', org.address],
      org.foundedYear && ['Found on site — founded', org.foundedYear],
    ].filter(Boolean);
    if (lines.length) {
      const prof = el('div', 'text-xs text-secondary leading-relaxed');
      prof.setAttribute('data-testid', 'brand-kit-profile');
      lines.forEach(([k, v]) => {
        const row = el('div');
        row.appendChild(el('strong', 'text-white', `${k}: `));
        row.appendChild(document.createTextNode(v));
        prof.appendChild(row);
      });
      found.appendChild(prof);
    }

    const scanRow = el('div', 'flex items-center gap-3 flex-wrap');
    const scanBtn = el('button', BTN, state.scan.status === 'scanning' ? 'Scanning pages…' : state.scan.status === 'done' ? '✓ Scanned — scan again' : 'Scan more pages');
    scanBtn.type = 'button';
    scanBtn.setAttribute('data-testid', 'brand-kit-scan');
    scanBtn.title = "Reads the site's About, Products/Services and Reviews pages for fonts, tone, offers and customer quotes";
    scanBtn.disabled = state.scan.status === 'scanning';
    scanBtn.addEventListener('click', scan);
    scanRow.appendChild(scanBtn);
    if (state.scan.message) {
      const m = el('span', `text-xs ${state.scan.status === 'error' ? 'text-red-300' : 'text-secondary'}`, state.scan.message);
      m.setAttribute('role', 'status');
      scanRow.appendChild(m);
    }
    found.appendChild(scanRow);
    // Look deeper: the same deep read the research card uses. Fills only what is empty and offers the other logos it found.
    const deepRow = el('div', 'mt-2 flex items-center gap-3 flex-wrap');
    const deepBtn = el('button', BTN, state.deep.status === 'reading' ? 'Reading deeper…' : state.deep.status === 'done' ? '✓ Read deeper — read again' : 'Look deeper');
    deepBtn.type = 'button'; deepBtn.setAttribute('data-testid', 'brand-kit-deep');
    deepBtn.title = 'A deeper read of the whole site for logos, colours, fonts and wording. It only fills what is empty.';
    deepBtn.disabled = state.deep.status === 'reading';
    deepBtn.addEventListener('click', deeper);
    deepRow.appendChild(deepBtn);
    if (state.deep.message) { const dm = el('span', `text-xs ${state.deep.status === 'error' ? 'text-red-300' : 'text-secondary'}`, state.deep.message); dm.setAttribute('data-testid', 'brand-kit-deep-message'); deepRow.appendChild(dm); }
    found.appendChild(deepRow);
    const logoOpts = (state.saved?.logoOptions || []).filter((l) => isHttp(l.url));
    if (logoOpts.length > 1) {
      const lw = el('div', 'mt-2 flex flex-wrap gap-3'); lw.setAttribute('data-testid', 'brand-kit-logo-options');
      for (const l of logoOpts) {
        const cell = el('div', 'flex flex-col items-center gap-1 text-[11px] text-secondary');
        const im = el('img', 'h-12 max-w-[120px] object-contain rounded bg-white p-1'); im.src = l.url; im.alt = 'Logo option'; im.referrerPolicy = 'no-referrer'; im.loading = 'lazy';
        const chosen = (state.logoPick || state.saved?.logoUrl) === l.url;
        const b = el('button', BTN, chosen ? 'Chosen' : 'Use this logo'); b.type = 'button'; b.setAttribute('data-testid', 'brand-kit-logo-use'); b.disabled = chosen; b.addEventListener('click', () => pickLogo(l.url));
        cell.append(im, el('span', '', l.note || ''), b); lw.appendChild(cell);
      }
      found.appendChild(lw);
    }
    dialog.appendChild(found);

    // 3. Save and make
    const act = el('div', 'mt-4 flex items-center gap-2 flex-wrap');
    const saveBtn = el('button', BTN, state.saved ? '✓ Saved' : 'Save Brand Kit');
    saveBtn.type = 'button';
    saveBtn.setAttribute('data-testid', 'brand-kit-save');
    saveBtn.addEventListener('click', save);
    act.appendChild(saveBtn);
    act.appendChild(select('Make with', Object.entries(BRAND_TARGETS).map(([id, t]) => [id, t.label]), state.target, (v) => { state.target = v; render(); }));
    act.appendChild(select('Length', [[8, '8s'], [15, '15s'], [30, '30s']], state.duration, (v) => { state.duration = Number(v); render(); }));
    act.appendChild(select('Shape', [['9:16', 'Vertical 9:16'], ['16:9', 'Widescreen 16:9']], state.aspect, (v) => { state.aspect = v; }));
    const makeBtn = el('button', BTN_PRIMARY, state.target === 'video' ? `Make a ${state.duration}s ad →` : `Open in ${BRAND_TARGETS[state.target].label} →`);
    makeBtn.type = 'button';
    makeBtn.setAttribute('data-testid', 'brand-kit-make');
    const plan = buildBrandBrief(shown, state.target, { duration: state.duration, aspectRatio: state.aspect });
    if (plan) makeBtn.title = plan.prompt;
    makeBtn.addEventListener('click', make);
    act.appendChild(makeBtn);
    dialog.appendChild(act);
    if (state.target === 'video-agent') {
      dialog.appendChild(el('p', 'text-[11px] text-muted mt-2', 'Animation Agent starts writing right away, using your own OpenAI key.'));
    }
    dialog.scrollTop = keepScroll;
  }

  render();
  document.body.appendChild(overlay);
  dialog.querySelector('input')?.focus();
  return close;
}

export default openBrandKitModal;
