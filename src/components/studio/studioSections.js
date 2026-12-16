// Section markup shared by Template Studio and Cinema Template Studio.
//
// Only the markup lives here. Each studio keeps its own state and wiring
// (toggle handler, advanced-field sync, tile sync), so behavior is unchanged.
// DOM hooks the studios and tests rely on are preserved:
//   #enhancerToggle, #enhancerToggleKnob, #advancedControls,
//   [data-advanced-field], .enhancer-btn[data-field], textarea[data-tile].

const INPUT_CLASS = 'h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 text-sm text-white outline-none transition focus:border-primary/50';
const SELECT_CLASS = `${INPUT_CLASS} appearance-none cursor-pointer`;
const LABEL_CLASS = 'text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-400';
const ENHANCE_BTN_CLASS = 'enhancer-btn rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] transition border-white/10 bg-white/[0.03] text-zinc-400 hover:bg-white/[0.06] hover:text-white';

export const ENHANCER_FIELDS = [
  { name: 'templateType', label: 'Template Type', type: 'select', options: ['cinematic-short-film', 'dramatic-trailer', 'founder-story-film', 'testimonial-film', 'case-study-film', 'promo-film', 'cinematic-commercial', 'documentary-style-film'] },
  { name: 'niche', label: 'Niche', type: 'select', options: ['auto-detect', 'restaurant', 'med-spa', 'salon', 'barbershop', 'fitness', 'real-estate', 'dental', 'chiropractic', 'legal', 'automotive', 'fashion', 'event', 'luxury-brand', 'local-business', 'saas', 'agency', 'general-business'] },
  { name: 'businessType', label: 'Business Type', type: 'text', placeholder: 'optional' },
  { name: 'audience', label: 'Audience', type: 'text', placeholder: 'optional' },
  { name: 'subject', label: 'Subject', type: 'text', placeholder: 'optional' },
  { name: 'setting', label: 'Setting', type: 'text', placeholder: 'optional' },
  { name: 'visualStyle', label: 'Visual Style', type: 'select', options: ['luxury', 'dramatic', 'documentary', 'commercial'] },
  { name: 'cta', label: 'CTA', type: 'text', placeholder: 'optional' },
];

const el = (tag, className, html) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html != null) node.innerHTML = html;
  return node;
};

/**
 * AI Enhancer card: on/off toggle plus the collapsed Advanced Controls grid.
 * @param {{enabled:boolean,isImage?:boolean}} opts
 * @returns {{element:HTMLElement, advancedControls:HTMLElement}}
 */
export function buildAiEnhancerSection({ enabled, isImage = false }) {
  const element = el('div', 'rounded-2xl border border-primary/15 bg-[linear-gradient(180deg,rgba(217,255,0,0.06),rgba(255,255,255,0.02))] p-4', `
    <div class="flex items-center justify-between gap-4">
      <div>
        <div class="text-sm font-semibold text-white">AI Enhancer</div>
        <div class="mt-1 text-xs leading-6 text-zinc-400">
          Keeps the simple template flow, but auto-detects niche, applies cinematic prompt expansion, scene logic, and cleanup in the background.
        </div>
      </div>
      <button id="enhancerToggle" type="button" class="relative h-7 w-12 shrink-0 rounded-full transition ${enabled ? 'bg-primary' : 'bg-white/10'}">
        <span class="absolute top-1 h-5 w-5 rounded-full bg-black transition ${enabled ? 'left-6' : 'left-1'}" id="enhancerToggleKnob"></span>
      </button>
    </div>
    <div id="advancedControls" class="mt-5 grid gap-4 md:grid-cols-2 hidden"></div>
  `);
  const advancedControls = element.querySelector('#advancedControls');

  ENHANCER_FIELDS.forEach((field) => {
    // Film formats only apply to video templates.
    if (isImage && field.name === 'templateType') return;
    const wrapper = el('div');
    if (field.type === 'select') {
      wrapper.innerHTML = `
        <div class="mb-2 flex items-center justify-between gap-3"><div class="${LABEL_CLASS}">${field.label}</div></div>
        <select class="${SELECT_CLASS}" data-advanced-field="${field.name}">
          ${field.options.map((opt) => `<option value="${opt}" class="bg-zinc-950 text-white">${opt}</option>`).join('')}
        </select>`;
    } else {
      wrapper.innerHTML = `
        <div class="mb-2 flex items-center justify-between gap-3">
          <div class="${LABEL_CLASS}">${field.label}</div>
          <button type="button" class="${ENHANCE_BTN_CLASS}" data-field="${field.name}">Enhance</button>
        </div>
        <input type="text" class="${INPUT_CLASS}" placeholder="${field.placeholder || ''}" data-advanced-field="${field.name}" />`;
    }
    advancedControls.appendChild(wrapper);
  });

  const extra = el('div', 'md:col-span-2', `
    <div class="mb-2 flex items-center justify-between gap-3">
      <div class="${LABEL_CLASS}">Extra Instructions</div>
      <button type="button" class="${ENHANCE_BTN_CLASS}" data-field="extraInstructions">Enhance</button>
    </div>
    <textarea class="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white outline-none transition focus:border-primary/50 resize-none" rows="4" placeholder="${isImage ? 'optional instructions (text overlay, colors, layout…)' : 'optional cinematic instructions'}" data-advanced-field="extraInstructions"></textarea>`);
  advancedControls.appendChild(extra);

  return { element, advancedControls };
}

const TILE_DEFS = [
  { key: 'niche', emoji: '🏷️', title: 'Auto-Detected Niche', rows: 3 },
  { key: 'scene', emoji: '🎬', title: 'Scene Structure', rows: 3 },
  { key: 'cinematic', emoji: '🎥', title: 'Cinematic Enrichment', rows: 3 },
  { key: 'style', emoji: '⚙️', title: 'Visual Style', rows: 3 },
  { key: 'keywords', emoji: '✨', title: 'Enhancer Keywords', rows: 4 },
];

const oneLine = (text) => String(text || '').replace(/\s+/g, ' ').trim();

/**
 * Creative Intelligence: five editable tiles shown as collapsible chips (title
 * plus a one-line preview; click to expand the textarea). The textareas stay
 * in the DOM when collapsed, so `[data-tile]` reads/writes keep working.
 * @param {{intro:string, values:Record<string,string>}} opts
 * @returns {{element:HTMLElement, refreshPreviews:()=>void}}
 */
export function buildCreativeIntelligenceSection({ intro, values }) {
  const element = el('div', 'rounded-2xl border border-white/10 bg-white/[0.02] p-4');
  element.dataset.refreshOnShow = '';
  element.innerHTML = `
    <h2 class="text-base font-semibold text-white">Creative Intelligence</h2>
    <p class="mt-1 mb-4 text-xs leading-5 text-zinc-400"></p>
    <div class="space-y-2" data-tile-list></div>`;
  element.querySelector('p').textContent = intro;
  const list = element.querySelector('[data-tile-list]');

  TILE_DEFS.forEach((def) => {
    const card = el('div', 'rounded-xl border border-white/10 bg-white/[0.03] transition hover:border-primary/30', `
      <button type="button" class="flex w-full items-center gap-3 px-3 py-2.5 text-left" aria-expanded="false" data-tile-toggle="${def.key}">
        <span class="text-lg" aria-hidden="true">${def.emoji}</span>
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-semibold text-white">${def.title}</span>
          <span class="block truncate text-xs text-zinc-400" data-tile-preview></span>
        </span>
        <span class="shrink-0 text-zinc-500 transition-transform" data-tile-chevron aria-hidden="true">▾</span>
      </button>
      <div class="hidden px-3 pb-3" data-tile-body>
        <textarea class="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm leading-relaxed text-zinc-200 outline-none transition focus:border-primary/50 resize-none" rows="${def.rows}" data-tile="${def.key}"></textarea>
      </div>`);
    const textarea = card.querySelector('textarea');
    textarea.value = values[def.key] || '';
    const preview = card.querySelector('[data-tile-preview]');
    const toggle = card.querySelector('[data-tile-toggle]');
    const body = card.querySelector('[data-tile-body]');
    const chevron = card.querySelector('[data-tile-chevron]');
    const refresh = () => { preview.textContent = oneLine(textarea.value) || 'Empty — click to add'; };
    refresh();
    textarea.addEventListener('input', refresh);
    toggle.onclick = () => {
      const open = body.classList.toggle('hidden') === false;
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      chevron.style.transform = open ? 'rotate(180deg)' : '';
      preview.classList.toggle('hidden', open);
      if (open) textarea.focus();
      else refresh();
    };
    list.appendChild(card);
  });

  const refreshPreviews = () => {
    list.querySelectorAll('textarea[data-tile]').forEach((ta) => {
      const preview = ta.closest('[data-tile-body]')?.previousElementSibling?.querySelector('[data-tile-preview]');
      if (preview) preview.textContent = oneLine(ta.value) || 'Empty — click to add';
    });
  };
  // Previews also refresh whenever the tab holding this section is shown.
  element.addEventListener('ws:refresh', refreshPreviews);
  return { element, refreshPreviews };
}

/**
 * "Saved to your Library" confirmation shown under a finished result. Every generation is saved by
 * saveGeneration() (lib/generationHistory.js); this tells the user, and links to where it lives.
 * @param {{ onOpen: () => void }} opts
 */
export function buildSavedToLibraryNote({ onOpen }) {
  const note = document.createElement('div');
  note.dataset.savedNote = '';
  note.className = 'flex flex-wrap items-center justify-center gap-2 text-xs text-white/60';
  note.innerHTML = '<span aria-hidden="true">✓</span><span>Saved to your Library</span>';
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'rounded-full border border-primary/40 px-2.5 py-0.5 font-semibold text-primary transition hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';
  link.textContent = 'View in Library';
  link.dataset.helpText = 'Opens your Library, where every generation from every studio is saved.';
  link.dataset.helpName = 'Library';
  link.onclick = () => onOpen?.();
  note.appendChild(link);
  return note;
}
