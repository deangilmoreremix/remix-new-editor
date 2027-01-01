// src/components/BrandStudio.js
// Brand Studio home — entry point for Open-Pomelli features.
// Can run standalone or embedded via iframe.

import { mountStudioChrome } from '../lib/studioChrome.js';
import { friendlyApiError } from '../lib/brandUiHelpers.js';
import { listBrands, saveBrand, resolveBrandId, listCampaigns, listAssets } from '../lib/brandStore.js';
import { createSafeImage } from '../lib/security.js';
import { analyzeBrand } from '../lib/brandAnalyzer.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';
import { AuthModal } from './AuthModal.js';
import { createStudioHeader } from '../lib/thumbnails.js';
import { createLoadingOverlay, showToast } from '../lib/loading.js';
import { navigate, isIframeMode } from '../lib/brandNavigation.js';
import { spaLink } from '../lib/brandLinks.js';
import { createStudioVideoPagesButton } from './studio/studioVideoPagesButton.js';

export function BrandStudio() {
  const container = document.createElement('div');
  container.className = 'w-full h-full overflow-y-auto bg-app-bg custom-scrollbar flex flex-col items-center';

  if (!isIframeMode()) {
    mountStudioChrome(container, { currentRoute: 'brand' });
  }

  const state = {
    url: '',
    loading: false,
    error: null,
    brands: listBrands(),
  };

  const hero = document.createElement('div');
  hero.className = 'w-full max-w-4xl px-4 pt-2 pb-6 animate-fade-in-up';
  hero.appendChild(createStudioHeader('brand', 'Brand Studio', 'Paste any website URL — get your Brand DNA, on-brand campaigns, product photos and videos'));
  container.appendChild(hero);

  // Brand tools stay in one Studio; the main application navigation exposes only Brand Studio.
  const tools = document.createElement('section');
  tools.className = 'w-full max-w-4xl px-4 mb-8';
  const toolsTitle = document.createElement('h2');
  toolsTitle.className = 'text-lg font-bold text-white mb-3';
  toolsTitle.textContent = 'Brand tools';
  tools.appendChild(toolsTitle);
  const toolsGrid = document.createElement('div');
  toolsGrid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3';
  toolsGrid.dataset.tour = 'brand-tools'; // guided tours (src/lib/tours)
  const brandTools = [
    { route: 'brand-dna', label: 'Brand DNA', description: 'Review and edit your brand identity' },
    { route: 'campaign', label: 'Campaigns', description: 'Create on-brand campaigns' },
    { route: 'asset-edit', label: 'Asset Editor', description: 'Edit campaign assets' },
    { route: 'photo-studio', label: 'Photo Studio', description: 'Create branded photos' },
    { route: 'animate', label: 'Animate', description: 'Animate branded creative assets' },
  ];
  // The Asset Editor needs an asset: open the current brand's most recent one, or send the
  // user to Campaign Studio to make some first.
  const openLatestAsset = () => {
    const brandId = resolveBrandId();
    const assets = brandId ? listCampaigns(brandId).flatMap((c) => listAssets(c.id)) : [];
    const latest = assets.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).at(0);
    if (latest) return navigate('asset-edit', { id: latest.id, brandId });
    if (!brandId) return showToast('Analyze a brand first, then create a campaign to edit its assets', 'info');
    showToast('Create a campaign first to edit its assets', 'info');
    return navigate('campaign', { brandId });
  };
  brandTools.forEach(({ route, label, description }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'text-left rounded-xl border border-white/10 bg-white/5 p-4 hover:bg-white/10 transition-colors';
    btn.dataset.help = `brand tool ${route}`;
    const title = document.createElement('div');
    title.className = 'text-sm font-bold text-white';
    title.textContent = label;
    const detail = document.createElement('div');
    detail.className = 'text-xs text-secondary mt-2';
    detail.textContent = description;
    btn.append(title, detail);
    btn.addEventListener('click', () => (route === 'asset-edit' ? openLatestAsset() : navigate(route)));
    toolsGrid.appendChild(btn);
  });
  tools.appendChild(toolsGrid);


  const form = document.createElement('form');
  form.className = 'w-full max-w-4xl px-4 mb-8 animate-fade-in-up';
  form.style.animationDelay = '0.1s';

  const inputRow = document.createElement('div');
  inputRow.className = 'flex gap-2';

  const input = document.createElement('input');
  input.type = 'url';
  input.required = true;
  input.placeholder = 'https://your-website.com';
  input.value = state.url;
  input.setAttribute('aria-label', 'Website URL');
  input.setAttribute('aria-describedby', 'url-error');
  input.className = 'min-w-0 flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-muted focus:outline-none focus:border-primary/50 transition-colors';
  input.oninput = () => { state.url = input.value; };

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.textContent = 'Analyze';
  submitBtn.setAttribute('aria-label', 'Analyze website');
  submitBtn.className = 'btn-primary-modern';
  submitBtn.disabled = true;

  inputRow.appendChild(input);
  inputRow.appendChild(submitBtn);
  inputRow.appendChild(createStudioVideoPagesButton({ studioId: 'brand' }));
  form.appendChild(inputRow);

  const errorEl = document.createElement('div');
  errorEl.className = 'mt-3 hidden';
  errorEl.setAttribute('role', 'alert');
  errorEl.dataset.brandError = '';
  form.appendChild(errorEl);

  // Upstream's two footer links: straight to the product and animation tools.
  const quickLinks = document.createElement('div');
  quickLinks.className = 'mt-3 flex gap-4 text-xs text-secondary';
  quickLinks.appendChild(spaLink('photo-studio', {}, { className: 'hover:text-white transition-colors', text: 'Photo Studio →' }));
  quickLinks.appendChild(spaLink('animate', {}, { className: 'hover:text-white transition-colors', text: 'Animate →' }));
  form.appendChild(quickLinks);

  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!state.url) return;

    let parsedUrl;
    try {
      parsedUrl = new URL(state.url);
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        throw new Error('URL must use http or https protocol');
      }
    } catch (err) {
      state.error = 'Please enter a valid website URL (e.g. https://example.com)';
      errorEl.textContent = state.error;
      errorEl.className = 'mt-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200';
      errorEl.id = 'url-error';
      return;
    }

    if (!apiKeyManager.getMuapiKey()) { AuthModal(() => form.requestSubmit()); return; }

    state.loading = true;
    state.error = null;
    input.disabled = true;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Extracting…';
    errorEl.classList.add('hidden');

    const overlay = createLoadingOverlay('Extracting brand DNA...');
    container.appendChild(overlay);

    try {
      // Open-Pomelli's brand-analyzer, run client-side through MuAPI.
      const dna = await analyzeBrand(state.url);
      const saved = saveBrand(dna);
      overlay.hide();
      navigate('brand-dna', { id: saved.id });
    } catch (err) {
      state.error = friendlyApiError(err);
      errorEl.textContent = state.error;
      errorEl.className = 'mt-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200';
      errorEl.id = 'url-error';
      overlay.hide();
      if (isIframeMode()) {
        postMessage({ type: 'error', error: String(err) });
      }
    } finally {
      state.loading = false;
      input.disabled = false;
      submitBtn.disabled = !state.url;
      submitBtn.textContent = 'Analyze';
    }
  };

  input.oninput = () => {
    state.url = input.value;
    submitBtn.disabled = !state.url;
  };

  container.appendChild(form);
  container.appendChild(tools);

  const recent = document.createElement('div');
  recent.className = 'w-full max-w-4xl px-4 mb-8';
  if (state.brands.length > 0) {
    const header = document.createElement('div');
    header.className = 'text-xs font-bold text-secondary uppercase tracking-wider mb-3';
    header.textContent = 'Recent Brands';
    recent.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 sm:grid-cols-3 gap-3';
    state.brands.slice(0, 6).forEach((brand) => {
      const card = document.createElement('div');
      card.className = 'bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-xl p-4 cursor-pointer hover:bg-white/[0.06] hover:border-white/10 transition-all';
      // Scraped / model-written text goes in as text, never as markup.
      const name = document.createElement('div');
      name.className = 'text-sm font-bold text-white truncate';
      name.textContent = brand.brandName || 'Untitled Brand';
      const industry = document.createElement('div');
      industry.className = 'text-xs text-secondary truncate';
      industry.textContent = brand.industry || 'No industry';
      card.appendChild(name);
      card.appendChild(industry);
      card.onclick = () => {
        navigate('brand-dna', { id: brand.id });
      };
      grid.appendChild(card);
    });
    recent.appendChild(grid);
  }
  container.appendChild(recent);

  if (isIframeMode()) {
    postMessage({ type: 'brand-studio-ready' });
  }

  return container;
}

function postMessage(data) {
  if (typeof window !== 'undefined' && window.parent !== window) {
    window.parent.postMessage({ source: 'brand-studio-iframe', ...data }, '*');
  }
}
