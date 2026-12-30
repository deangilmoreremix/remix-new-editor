// src/components/BrandDnaEditor.js
// Editable Brand DNA review — port of Open-Pomelli's DnaEditor (brand/[id]/editor.tsx), in this app's design system.
// Vanilla DOM + mountStudioChrome. Uses the shared button classes .btn-primary-modern / .btn-secondary-modern.
//
// NOTE: This is a pure brand-metadata editor — it has NO MuAPI integration.
// It only reads/writes brand fields via brandStore.js.

import { navigate } from '../lib/brandNavigation.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { getBrand, saveBrand, resolveBrandId, rememberBrandId, listCampaigns } from '../lib/brandStore.js';
import { createSafeImage } from '../lib/security.js';
import { goalLabel } from '../lib/campaignGenerator.js';
import { spaLink } from '../lib/brandLinks.js';
import { addChip, addMessage, addSwatch, normalizeHex } from '../lib/brandUiHelpers.js';

const INPUT_CLS = 'w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm placeholder:text-muted focus:outline-none focus:border-primary/50 transition-colors';
const SMALL_INPUT_CLS = 'flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-white text-xs placeholder:text-muted focus:outline-none focus:border-primary/50 transition-colors';
const LABEL_CLS = 'text-xs font-bold text-secondary uppercase tracking-wider block mb-1';
const EMPTY_TEXT = 'None yet — add below.';

export function BrandDnaEditor(params = {}) {
  const container = document.createElement('div');
  container.className = 'w-full h-full overflow-y-auto bg-app-bg custom-scrollbar';
  mountStudioChrome(container, { currentRoute: 'brand-dna', title: 'Brand DNA' });

  const brandId = resolveBrandId(params, { allowId: true });
  const brand = getBrand(brandId);
  if (brand) rememberBrandId(brand.id);

  if (!brand) {
    const empty = document.createElement('div');
    empty.className = 'flex flex-col items-center justify-center h-full text-center px-4';
    empty.innerHTML = `
      <h2 class="text-xl font-bold text-white mb-2">Brand not found</h2>
      <p class="text-secondary text-sm mb-4">The brand you are looking for does not exist.</p>
      <button class="btn-primary-modern" data-nav="brand">Back to Brand Studio</button>
    `;
    empty.querySelector('button[data-nav]').onclick = () => navigate('brand');
    container.appendChild(empty);
    return container;
  }

  // ---- State ----
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  const state = {
    brandName: brand.brandName || '',
    industry: brand.industry || '',
    tagline: brand.tagline || '',
    valueProposition: brand.valueProposition || '',
    targetAudience: brand.targetAudience || '',
    imageryStyle: brand.imageryStyle || '',
    layoutStyle: brand.layoutStyle || '',
    toneOfVoice: list(brand.toneOfVoice),
    brandPersonality: list(brand.brandPersonality),
    keyMessages: list(brand.keyMessages),
    fonts: list(brand.fonts),
    primaryColors: list(brand.primaryColors),
    secondaryColors: list(brand.secondaryColors),
    logoUrl: brand.logoUrl || '',
    screenshotUrl: brand.screenshotUrl,
  };
  const ui = { saving: false, saved: false, error: '' };

  const root = document.createElement('div');
  root.className = 'w-full max-w-3xl mx-auto px-4 pt-8 pb-4 animate-fade-in-up flex flex-col gap-8';

  // ---- Header ----
  const header = document.createElement('div');
  header.className = 'flex items-start gap-4';
  if (state.logoUrl) {
    const logo = createSafeImage(state.logoUrl, 'logo', 'w-12 h-12 rounded-lg bg-white object-contain');
    logo.dataset.brandLogo = '';
    header.appendChild(logo);
  }
  const titles = document.createElement('div');
  titles.className = 'flex-1 min-w-0';
  // Scraped / model-written text goes in as text, never as markup.
  const title = document.createElement('h1');
  title.dataset.brandTitle = '';
  title.className = 'text-2xl md:text-3xl font-black text-white tracking-tight mb-1 truncate';
  title.textContent = state.brandName || brand.url || 'Untitled Brand';
  const industryLine = document.createElement('p');
  industryLine.dataset.brandIndustry = '';
  industryLine.className = 'text-secondary text-sm';
  industryLine.textContent = state.industry || 'No industry set';
  titles.append(title, industryLine);
  if (brand.url) {
    const url = document.createElement('p');
    url.dataset.brandUrl = '';
    url.className = 'text-muted text-xs truncate';
    url.textContent = brand.url;
    titles.appendChild(url);
  }
  header.appendChild(titles);
  header.appendChild(spaLink('brand', {}, { className: 'text-xs text-secondary hover:text-white transition-colors whitespace-nowrap', text: '← New' }));
  root.appendChild(header);

  const section = (name) => {
    const el = document.createElement('section');
    el.className = 'flex flex-col gap-4';
    el.dataset.section = name.toLowerCase();
    const h = document.createElement('h2');
    h.className = 'text-lg font-bold text-white';
    h.textContent = name;
    el.appendChild(h);
    root.appendChild(el);
    return el;
  };
  const markDirty = () => { ui.saved = false; renderStatus(); };

  // ---- Identity ----
  const identity = section('Identity');
  const fields = [
    { key: 'brandName', label: 'Brand name', type: 'text' },
    { key: 'industry', label: 'Industry', type: 'text' },
    { key: 'tagline', label: 'Tagline', type: 'text' },
    { key: 'valueProposition', label: 'Value proposition', type: 'textarea' },
    { key: 'targetAudience', label: 'Target audience', type: 'textarea' },
    { key: 'imageryStyle', label: 'Imagery style', type: 'text' },
    { key: 'layoutStyle', label: 'Layout style', type: 'text' },
    { key: 'logoUrl', label: 'Logo URL', type: 'text' },
  ];
  fields.forEach(({ key, label, type }) => {
    const wrapper = document.createElement('div');
    const lbl = document.createElement('label');
    lbl.className = LABEL_CLS;
    lbl.textContent = label;
    wrapper.appendChild(lbl);
    let input;
    if (type === 'textarea') {
      input = document.createElement('textarea');
      input.rows = 2;
    } else {
      input = document.createElement('input');
      input.type = 'text';
    }
    input.dataset.field = key;
    input.value = state[key] || '';
    input.className = INPUT_CLS;
    input.oninput = () => { state[key] = input.value; markDirty(); };
    lbl.appendChild(document.createTextNode(''));
    wrapper.appendChild(input);
    identity.appendChild(wrapper);
  });

  // ---- Chip editors (tone, personality, fonts) ----
  const createChipEditor = (label, key) => {
    const wrapper = document.createElement('div');
    wrapper.dataset.chips = key;
    const lbl = document.createElement('label');
    lbl.className = LABEL_CLS;
    lbl.textContent = label;
    wrapper.appendChild(lbl);

    const chips = document.createElement('div');
    chips.className = 'flex flex-wrap gap-2 mb-2';
    const render = () => {
      chips.innerHTML = '';
      if (state[key].length === 0) {
        const none = document.createElement('span');
        none.className = 'text-xs text-muted';
        none.textContent = EMPTY_TEXT;
        chips.appendChild(none);
        return;
      }
      state[key].forEach((item) => {
        const chip = document.createElement('span');
        chip.dataset.chip = '';
        chip.className = 'inline-flex items-center gap-1 px-3 py-1 bg-white/5 border border-white/10 rounded-lg text-xs text-white';
        chip.appendChild(document.createTextNode(item));
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '×';
        remove.setAttribute('aria-label', `Remove ${item}`);
        remove.className = 'text-white/50 hover:text-white';
        remove.onclick = () => { state[key] = state[key].filter((x) => x !== item); render(); markDirty(); };
        chip.appendChild(remove);
        chips.appendChild(chip);
      });
    };
    render();
    wrapper.appendChild(chips);

    const addRow = document.createElement('div');
    addRow.className = 'flex gap-2';
    const addInput = document.createElement('input');
    addInput.type = 'text';
    addInput.placeholder = 'Add and press Enter';
    addInput.className = SMALL_INPUT_CLS;
    const commit = () => {
      state[key] = addChip(state[key], addInput.value);
      addInput.value = '';
      render();
      markDirty();
    };
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.textContent = 'Add';
    addBtn.className = 'btn-secondary-modern';
    addBtn.onclick = commit;
    addInput.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } };
    addRow.append(addInput, addBtn);
    wrapper.appendChild(addRow);
    return wrapper;
  };

  const voice = section('Voice');
  voice.appendChild(createChipEditor('Tone of voice', 'toneOfVoice'));
  voice.appendChild(createChipEditor('Brand personality', 'brandPersonality'));

  // ---- Key messages: one editable line each (duplicates allowed) ----
  const messages = section('Key messages');
  messages.dataset.chips = 'keyMessages';
  const lines = document.createElement('div');
  lines.className = 'flex flex-col gap-2';
  const renderLines = () => {
    lines.innerHTML = '';
    if (state.keyMessages.length === 0) {
      const none = document.createElement('span');
      none.className = 'text-xs text-muted';
      none.textContent = EMPTY_TEXT;
      lines.appendChild(none);
      return;
    }
    state.keyMessages.forEach((msg, idx) => {
      const row = document.createElement('div');
      row.className = 'flex gap-2';
      row.dataset.message = '';
      const input = document.createElement('input');
      input.type = 'text';
      input.value = msg;
      input.className = SMALL_INPUT_CLS;
      input.oninput = () => { state.keyMessages = state.keyMessages.map((m, i) => (i === idx ? input.value : m)); markDirty(); };
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.setAttribute('aria-label', 'Remove message');
      remove.className = 'text-white/50 hover:text-white px-2';
      remove.onclick = () => { state.keyMessages = state.keyMessages.filter((_, i) => i !== idx); renderLines(); markDirty(); };
      row.append(input, remove);
      lines.appendChild(row);
    });
  };
  renderLines();
  messages.appendChild(lines);
  const msgAdd = document.createElement('div');
  msgAdd.className = 'flex gap-2';
  const msgInput = document.createElement('input');
  msgInput.type = 'text';
  msgInput.placeholder = 'Add a key message';
  msgInput.className = SMALL_INPUT_CLS;
  const commitMessage = () => {
    state.keyMessages = addMessage(state.keyMessages, msgInput.value);
    msgInput.value = '';
    renderLines();
    markDirty();
  };
  const msgBtn = document.createElement('button');
  msgBtn.type = 'button';
  msgBtn.textContent = 'Add';
  msgBtn.className = 'btn-secondary-modern';
  msgBtn.onclick = commitMessage;
  msgInput.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); commitMessage(); } };
  msgAdd.append(msgInput, msgBtn);
  messages.appendChild(msgAdd);

  // ---- Palette ----
  const palette = section('Palette');
  const paletteRow = document.createElement('div');
  paletteRow.className = 'flex flex-wrap gap-6';
  const createSwatches = (label, key) => {
    const wrap = document.createElement('div');
    wrap.className = 'flex flex-col gap-2';
    wrap.dataset.palette = label.toLowerCase();
    const lbl = document.createElement('span');
    lbl.className = 'text-[10px] text-muted uppercase tracking-wider';
    lbl.textContent = label;
    wrap.appendChild(lbl);

    const row = document.createElement('div');
    row.className = 'flex flex-wrap items-center gap-3';
    const render = () => {
      row.innerHTML = '';
      if (state[key].length === 0) {
        const none = document.createElement('span');
        none.className = 'text-xs text-muted';
        none.textContent = EMPTY_TEXT;
        row.appendChild(none);
        return;
      }
      state[key].forEach((color, idx) => {
        const cell = document.createElement('div');
        cell.className = 'flex items-center gap-1.5';
        cell.dataset.swatch = '';
        const picker = document.createElement('input');
        picker.type = 'color';
        picker.value = normalizeHex(color) || '#000000';
        picker.setAttribute('aria-label', `Edit ${color}`);
        picker.className = 'w-9 h-9 rounded-lg border border-white/10 cursor-pointer bg-transparent';
        const hex = document.createElement('span');
        hex.className = 'font-mono text-xs text-secondary';
        hex.textContent = color;
        picker.oninput = () => {
          const next = picker.value.toLowerCase();
          state[key] = state[key].map((c, i) => (i === idx ? next : c));
          hex.textContent = next;
          picker.setAttribute('aria-label', `Edit ${next}`);
          remove.setAttribute('aria-label', `Remove ${next}`);
          markDirty();
        };
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '×';
        remove.setAttribute('aria-label', `Remove ${color}`);
        remove.className = 'text-white/50 hover:text-white';
        remove.onclick = () => { state[key] = state[key].filter((_, i) => i !== idx); render(); markDirty(); };
        cell.append(picker, hex, remove);
        row.appendChild(cell);
      });
    };
    render();
    wrap.appendChild(row);

    const addRow = document.createElement('div');
    addRow.className = 'flex items-center gap-2';
    const addPicker = document.createElement('input');
    addPicker.type = 'color';
    addPicker.value = '#3366ff';
    addPicker.setAttribute('aria-label', `Pick ${label.toLowerCase()} colour`);
    addPicker.className = 'w-9 h-9 rounded-lg border border-white/10 cursor-pointer bg-transparent';
    const addText = document.createElement('input');
    addText.type = 'text';
    addText.value = '#';
    addText.placeholder = '#3366ff';
    addText.dataset.addColor = label.toLowerCase();
    addText.className = `${SMALL_INPUT_CLS} font-mono max-w-[8rem]`;
    addPicker.oninput = () => { addText.value = addPicker.value; };
    const commit = () => {
      state[key] = addSwatch(state[key], addText.value);
      addText.value = '#';
      render();
      markDirty();
    };
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.textContent = 'Add';
    addBtn.dataset.addColorButton = label.toLowerCase();
    addBtn.className = 'btn-secondary-modern';
    addBtn.onclick = commit;
    addText.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } };
    addRow.append(addPicker, addText, addBtn);
    wrap.appendChild(addRow);
    return wrap;
  };
  paletteRow.appendChild(createSwatches('Primary', 'primaryColors'));
  paletteRow.appendChild(createSwatches('Secondary', 'secondaryColors'));
  palette.appendChild(paletteRow);

  // ---- Fonts ----
  const fontsSection = section('Fonts');
  fontsSection.appendChild(createChipEditor('Detected fonts', 'fonts'));

  // ---- Screenshot (read-only) ----
  if (state.screenshotUrl) {
    const shot = section('Screenshot');
    shot.appendChild(createSafeImage(state.screenshotUrl, 'site', 'w-full max-w-md rounded-2xl border border-white/10'));
    // Personalize (OpenHiggsBolt brand/[id] page): opens the shared personalization modal on the website screenshot
    // (16:9), with the tagline / value proposition as the prompt.
    const personalizeBtn = document.createElement('button');
    personalizeBtn.type = 'button';
    personalizeBtn.className = 'btn-secondary-modern self-start';
    personalizeBtn.textContent = 'Personalize';
    personalizeBtn.setAttribute('aria-haspopup', 'dialog');
    personalizeBtn.addEventListener('click', async () => {
      const { openPersonalization } = await import('../features/personalization/mount.jsx');
      openPersonalization({
        studioId: 'brand-studio',
        studioName: 'Brand Studio',
        mediaUrl: state.screenshotUrl,
        mediaType: 'image',
        aspectRatio: '16:9',
        prompt: state.tagline || state.valueProposition || '',
        title: state.brandName || 'Brand',
        trigger: personalizeBtn,
      });
    });
    shot.appendChild(personalizeBtn);
  }

  // ---- Past campaigns (the last 10, newest first) ----
  const campaigns = [...listCampaigns(brand.id)]
    .sort((a, b) => String(b.createdAt || b.updatedAt || '').localeCompare(String(a.createdAt || a.updatedAt || '')))
    .slice(0, 10);
  if (campaigns.length > 0) {
    const past = section('Past campaigns');
    past.dataset.pastCampaigns = '';
    const rows = document.createElement('div');
    rows.className = 'flex flex-col gap-2';
    campaigns.forEach((c) => {
      const direction = c.direction || c.prompt;
      const row = spaLink('campaign-page', { campaignId: c.id }, {
        className: 'flex items-center justify-between gap-3 bg-card-bg/90 border border-white/10 rounded-xl px-4 py-3 text-sm text-white hover:bg-white/[0.06] transition-all',
      });
      row.dataset.campaignId = c.id;
      const text = document.createElement('span');
      text.className = 'truncate';
      text.textContent = `${goalLabel(c.goal) || 'Campaign'}${direction ? ` — ${direction}` : ''}`;
      const date = document.createElement('span');
      date.className = 'text-xs text-muted whitespace-nowrap';
      const when = c.createdAt || c.updatedAt;
      date.textContent = when ? new Date(when).toLocaleDateString() : '';
      row.append(text, date);
      rows.appendChild(row);
    });
    past.appendChild(rows);
  }

  container.appendChild(root);

  // ---- Sticky bottom bar ----
  const bar = document.createElement('div');
  bar.className = 'sticky bottom-0 z-10 border-t border-white/10 bg-card-bg/90 backdrop-blur-xl';
  const barInner = document.createElement('div');
  barInner.className = 'w-full max-w-3xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3';
  const status = document.createElement('span');
  status.dataset.dnaStatus = '';
  const actions = document.createElement('div');
  actions.className = 'flex flex-wrap items-center gap-2';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.dataset.action = 'save';
  saveBtn.className = 'btn-primary-modern';
  actions.appendChild(saveBtn);
  actions.appendChild(spaLink('photo-studio', { brandId: brand.id }, { className: 'btn-secondary-modern', text: 'Photo Studio →' }));
  actions.appendChild(spaLink('animate', { brandId: brand.id }, { className: 'btn-secondary-modern', text: 'Animate →' }));
  actions.appendChild(spaLink('campaign', { brandId: brand.id }, { className: 'btn-secondary-modern', text: 'Generate campaign →' }));
  barInner.append(status, actions);
  bar.appendChild(barInner);
  container.appendChild(bar);

  function renderStatus() {
    // error (red), then "Saved" (after a successful save), then the hint.
    if (ui.error) {
      status.textContent = ui.error;
      status.className = 'text-xs text-red-400';
    } else if (ui.saved) {
      status.textContent = 'Saved';
      status.className = 'text-xs text-emerald-400';
    } else {
      status.textContent = 'Edit any field, then save.';
      status.className = 'text-xs text-secondary';
    }
    saveBtn.disabled = ui.saving;
    saveBtn.textContent = ui.saving ? 'Saving…' : 'Save DNA';
  }
  renderStatus();

  saveBtn.onclick = () => {
    if (ui.saving) return;
    ui.saving = true;
    ui.error = '';
    renderStatus();
    try {
      saveBrand({
        ...brand,
        brandName: state.brandName,
        industry: state.industry,
        tagline: state.tagline,
        valueProposition: state.valueProposition,
        targetAudience: state.targetAudience,
        imageryStyle: state.imageryStyle,
        layoutStyle: state.layoutStyle,
        toneOfVoice: state.toneOfVoice,
        brandPersonality: state.brandPersonality,
        keyMessages: state.keyMessages,
        primaryColors: state.primaryColors,
        secondaryColors: state.secondaryColors,
        fonts: state.fonts,
        logoUrl: state.logoUrl.trim() ? state.logoUrl.trim() : null, // empty is stored as null
        screenshotUrl: state.screenshotUrl, // read-only here
      });
      ui.saved = true;
      title.textContent = state.brandName || brand.url || 'Untitled Brand';
      industryLine.textContent = state.industry || 'No industry set';
    } catch (e) {
      ui.error = String(e?.message || e);
    } finally {
      ui.saving = false;
      renderStatus();
    }
  };

  return container;
}
