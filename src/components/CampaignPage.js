// src/components/CampaignPage.js
// Campaign page — concept cards, per-concept platform picker + asset generation, generated assets grouped under
// the concept that made them (port of Open-Pomelli's campaign/[id] page and concepts panel).

import { navigate } from '../lib/brandNavigation.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { getCampaign, listAssets, getBrand, saveAsset, rememberBrandId } from '../lib/brandStore.js';
import { createSafeImage } from '../lib/security.js';
import { goalLabel, generateAssetForConcept } from '../lib/campaignGenerator.js';
import { PLATFORMS, defaultPlatformSelection } from '../lib/platforms.js';
import { groupAssetsByConcept, runPool, shortError } from '../lib/brandUiHelpers.js';
import { spaLink } from '../lib/brandLinks.js';
import { saveGeneration } from '../lib/generationHistory.js';

export const CONCURRENCY = 3;

const platformLabel = (id) => PLATFORMS.find((p) => p.id === id)?.label;

const STATUS_STYLE = {
  queued: ['queued', 'text-muted'],
  running: ['rendering…', 'text-yellow-400'],
  done: ['done', 'text-emerald-400'],
};

export function CampaignPage(params = {}) {
  const container = document.createElement('div');
  container.className = 'w-full h-full overflow-y-auto bg-app-bg custom-scrollbar';
  mountStudioChrome(container, { currentRoute: 'campaign-page', title: 'Campaign Page' });

  const campaignId = params.campaignId || new URLSearchParams(window.location.search).get('campaignId');
  const campaign = getCampaign(campaignId);
  const brand = campaign ? getBrand(campaign.brandId) : null;

  if (!campaign) {
    const empty = document.createElement('div');
    empty.className = 'flex flex-col items-center justify-center h-full text-center px-4';
    empty.innerHTML = `
      <h2 class="text-xl font-bold text-white mb-2">Campaign not found</h2>
      <p class="text-secondary text-sm mb-4">The campaign you are looking for does not exist.</p>
      <button class="btn-primary-modern" data-nav="brand">Back to Brand Studio</button>
    `;
    empty.querySelector('button[data-nav]').onclick = () => navigate('brand');
    container.appendChild(empty);
    return container;
  }
  if (brand) rememberBrandId(brand.id);

  const root = document.createElement('div');
  root.className = 'w-full max-w-5xl mx-auto px-4 py-8 animate-fade-in-up';

  // ---- Header ----
  const header = document.createElement('div');
  header.className = 'flex items-start gap-3 mb-8';
  const titles = document.createElement('div');
  titles.className = 'flex-1 min-w-0';
  const eyebrow = document.createElement('p');
  eyebrow.className = 'text-[10px] font-bold text-secondary uppercase tracking-wider';
  eyebrow.textContent = 'Campaign';
  const h1 = document.createElement('h1');
  h1.className = 'text-2xl md:text-3xl font-black text-white tracking-tight';
  h1.textContent = goalLabel(campaign.goal) || 'Campaign';
  const forLine = document.createElement('p');
  forLine.className = 'text-secondary text-sm mt-1';
  forLine.dataset.campaignFor = '';
  forLine.appendChild(document.createTextNode('For '));
  if (brand) {
    forLine.appendChild(spaLink('brand-dna', { id: brand.id }, { className: 'text-white hover:underline', text: brand.brandName || brand.url || 'Untitled Brand' }));
  } else {
    forLine.appendChild(document.createTextNode('Unknown Brand'));
  }
  const direction = campaign.direction || campaign.prompt;
  if (direction) forLine.appendChild(document.createTextNode(` — “${direction}”`));
  titles.append(eyebrow, h1, forLine);
  header.appendChild(titles);
  header.appendChild(spaLink('campaign', { brandId: campaign.brandId }, { className: 'btn-secondary-modern whitespace-nowrap', text: 'New campaign' }));
  root.appendChild(header);

  // ---- Concepts ----
  const concepts = Array.isArray(campaign.concepts) ? campaign.concepts : [];
  const assetsByConcept = groupAssetsByConcept(listAssets(campaign.id));

  if (concepts.length === 0) {
    const none = document.createElement('p');
    none.dataset.noConcepts = '';
    none.className = 'text-sm text-secondary';
    none.textContent = 'No concepts were saved for this campaign. Try regenerating.';
    root.appendChild(none);
  } else {
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-1 md:grid-cols-2 gap-4';
    concepts.forEach((concept, idx) => grid.appendChild(conceptCard(concept, idx)));
    root.appendChild(grid);
  }
  container.appendChild(root);

  function conceptCard(concept, idx) {
    const state = {
      open: false,
      running: false,
      selected: new Set(defaultPlatformSelection(concept.recommended_platforms)),
      gens: {}, // platform id -> { status: 'queued'|'running'|'done'|'error', error? }
      assets: [...(assetsByConcept.get(idx) || [])],
    };

    const card = document.createElement('div');
    card.className = 'bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-xl p-5 flex flex-col gap-3';
    card.dataset.concept = String(idx);

    const head = document.createElement('div');
    const title = document.createElement('h2');
    title.className = 'text-sm font-bold text-white';
    title.textContent = concept.title || concept.headline || `Concept ${idx + 1}`;
    head.appendChild(title);
    if (concept.theme) {
      const theme = document.createElement('p');
      theme.className = 'text-xs text-secondary mt-1';
      theme.textContent = concept.theme;
      head.appendChild(theme);
    }
    card.appendChild(head);

    const rows = document.createElement('dl');
    rows.className = 'flex flex-col gap-2';
    [
      ['Hook', concept.hook, 'text-white italic'],
      ['Key message', concept.key_message || concept.body, 'text-secondary'],
      ['CTA', concept.cta, 'text-white'],
      ['Tone', concept.tone_notes || concept.rationale, 'text-secondary'],
      ['Visual', concept.visual_direction, 'text-secondary'],
    ].forEach(([label, value, cls]) => {
      if (!value) return; // a row with no value is hidden
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      dt.className = 'text-[10px] text-muted uppercase tracking-wider';
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.className = `text-xs ${cls}`;
      dd.textContent = value; // model-written: text, never markup
      row.append(dt, dd);
      rows.appendChild(row);
    });
    card.appendChild(rows);

    // Generated assets for THIS concept.
    const assetsHost = document.createElement('div');
    assetsHost.dataset.conceptAssets = '';
    card.appendChild(assetsHost);
    const renderAssets = () => {
      assetsHost.innerHTML = '';
      if (state.assets.length === 0) return;
      const label = document.createElement('p');
      label.className = 'text-[10px] font-bold text-secondary uppercase tracking-wider mb-2';
      label.textContent = `Generated assets (${state.assets.length})`;
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-2 gap-2';
      state.assets.forEach((asset) => grid.appendChild(assetThumb(asset)));
      assetsHost.append(label, grid);
    };
    renderAssets();

    // Toggle + platform picker (closed by default).
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.dataset.action = 'toggle-platforms';
    toggle.className = 'btn-secondary-modern self-start';
    card.appendChild(toggle);

    const panel = document.createElement('div');
    panel.dataset.platformPanel = '';
    panel.className = 'flex flex-col gap-2 border-t border-white/10 pt-3';
    card.appendChild(panel);

    const progress = document.createElement('div');
    progress.dataset.progress = '';
    progress.className = 'flex flex-col gap-1';
    card.appendChild(progress);

    const paintToggle = () => {
      toggle.textContent = state.open ? 'Hide platforms' : 'Generate assets →';
      panel.hidden = !state.open;
      panel.style.display = state.open ? '' : 'none';
    };

    const platformsLabel = document.createElement('p');
    platformsLabel.className = 'text-[10px] font-bold text-secondary uppercase tracking-wider';
    platformsLabel.textContent = 'Platforms';
    const list = document.createElement('div');
    list.className = 'flex flex-col gap-1';
    const checks = new Map();
    PLATFORMS.forEach((p) => {
      const label = document.createElement('label');
      label.className = 'flex items-center gap-2 text-xs cursor-pointer';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.className = 'accent-primary';
      box.dataset.platform = p.id;
      box.checked = state.selected.has(p.id);
      const text = document.createElement('span');
      text.textContent = p.label;
      const paint = () => { text.className = box.checked ? 'text-white' : 'text-muted'; };
      box.onchange = () => {
        if (box.checked) state.selected.add(p.id); else state.selected.delete(p.id);
        paint();
        paintControls();
      };
      paint();
      checks.set(p.id, box);
      label.append(box, text);
      list.appendChild(label);
    });
    const footer = document.createElement('div');
    footer.className = 'flex items-center justify-between gap-2 pt-1';
    const count = document.createElement('span');
    count.dataset.selectedCount = '';
    count.className = 'text-xs text-muted';
    const generate = document.createElement('button');
    generate.type = 'button';
    generate.dataset.action = 'generate-assets';
    generate.className = 'btn-primary-modern';
    footer.append(count, generate);
    panel.append(platformsLabel, list, footer);

    function paintControls() {
      count.textContent = `${state.selected.size} selected`;
      generate.textContent = state.running ? 'Generating…' : `Generate ${state.selected.size}`;
      generate.disabled = state.running || state.selected.size === 0;
      checks.forEach((box) => { box.disabled = state.running; });
    }

    function paintProgress() {
      progress.innerHTML = '';
      const entries = Object.entries(state.gens);
      // Rows appear only while something is queued, running or failed.
      if (!entries.some(([, g]) => g.status !== 'done')) return;
      entries.forEach(([id, g]) => {
        const row = document.createElement('div');
        row.className = 'flex items-center justify-between gap-3 text-xs';
        row.dataset.progressRow = id;
        const name = document.createElement('span');
        name.className = 'text-white';
        name.textContent = platformLabel(id) || id;
        const st = document.createElement('span');
        if (g.status === 'error') {
          st.className = 'text-red-400 truncate';
          st.textContent = `error — ${shortError(g.error, 80)}`;
        } else {
          const [text, cls] = STATUS_STYLE[g.status];
          st.className = cls;
          st.textContent = text;
        }
        row.append(name, st);
        progress.appendChild(row);
      });
    }

    toggle.onclick = () => { state.open = !state.open; paintToggle(); };

    generate.onclick = async () => {
      if (state.running || state.selected.size === 0) return;
      const ids = PLATFORMS.map((p) => p.id).filter((id) => state.selected.has(id));
      state.running = true;
      state.gens = Object.fromEntries(ids.map((id) => [id, { status: 'queued' }]));
      paintControls();
      paintProgress();
      const conceptWithIndex = { ...concept, index: idx };
      await runPool(ids, CONCURRENCY, async (platformId) => {
        state.gens[platformId] = { status: 'running' };
        paintProgress();
        try {
          const asset = await generateAssetForConcept(brand, conceptWithIndex, platformId);
          asset.campaignId = campaign.id;
          asset.variants = { ...asset.variants, conceptIndex: idx, platformId, aspect: PLATFORMS.find((p) => p.id === platformId)?.aspect };
          const saved = saveAsset(asset);
          state.assets.push(saved);
          state.gens[platformId] = { status: 'done' };
          renderAssets();
          if (saved.imageUrl) {
            saveGeneration({
              studio: 'campaign',
              type: 'image',
              url: saved.imageUrl,
              prompt: direction || saved.headline || '',
              model: 'brandApi/campaign-asset',
              parameters: { platform: platformId, campaignId: campaign.id, conceptIndex: idx },
            });
          }
        } catch (err) {
          // One platform failing never stops the others.
          state.gens[platformId] = { status: 'error', error: String(err?.message || err) };
        }
        paintProgress();
      });
      state.running = false;
      paintControls();
      paintProgress();
    };

    paintToggle();
    paintControls();
    return card;
  }

  function assetThumb(asset) {
    const link = spaLink('asset-edit', { id: asset.id, brandId: campaign.brandId }, {
      className: 'block bg-white/5 border border-white/10 rounded-lg overflow-hidden hover:bg-white/10 transition-colors',
    });
    link.dataset.assetId = asset.id;
    if (asset.imageUrl) {
      link.appendChild(createSafeImage(asset.imageUrl, platformLabel(asset.platform) || 'Asset', 'w-full aspect-square object-cover'));
    } else {
      const none = document.createElement('div');
      none.className = 'w-full aspect-square flex items-center justify-center text-[10px] text-muted bg-black/20';
      none.textContent = 'no image';
      link.appendChild(none);
    }
    const body = document.createElement('div');
    body.className = 'p-2 flex flex-col gap-0.5';
    const add = (text, cls) => {
      if (!text) return;
      const el = document.createElement('div');
      el.className = cls;
      el.textContent = text;
      body.appendChild(el);
    };
    add(platformLabel(asset.platform) || [asset.platform, asset.format].filter(Boolean).join(' / '), 'text-[10px] text-muted truncate');
    add(asset.headline, 'text-xs font-bold text-white');
    add(asset.cta, 'text-[10px] text-secondary');
    add('Edit →', 'text-[10px] font-bold text-primary');
    link.appendChild(body);
    return link;
  }

  return container;
}
