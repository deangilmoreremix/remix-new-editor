/**
 * MODEL SELECTOR UI
 * Shared vanilla-JavaScript model picker used by Template Studio,
 * Cinema Template Studio, and Cinema Studio.
 *
 * Implements the upstream split-pane dropdown design:
 *   - Provider-logo sidebar
 *   - All Providers control
 *   - Provider filtering
 *   - Search across family name, model name, and model ID
 *   - T2V / I2V / V2V categories where applicable
 *   - Model-family grouping
 *   - Selected item scrolled into view
 *   - Escape-to-close and outside-click close
 *   - Correct ARIA state
 *   - Responsive positioning with viewport flipping
 *   - Maximum viewport height
 *   - Loading, empty, and fallback states
 *   - Provider-logo fallbacks without unsafe inline error handlers
 */

import {
  imageModelPickerEntries,
  imageModelPickerEntryByVariantId,
  imageModelCatalog,
  videoModelPickerEntries,
  videoModelPickerEntryByVariantId,
  videoModelCatalog,
  getFamilyVariant,
} from "./modelFamilies.js";
import { getModelMediaCapabilities } from "./modelCapabilities.js";

const PROVIDER_LOGOS = {
  openai: "https://cdn.muapi.ai/models/openai.png",
  google: "https://cdn.muapi.ai/models/gemini.png",
  kling: "https://cdn.muapi.ai/models/kling.png",
  alibaba: "https://cdn.muapi.ai/models/alibaba.png",
  bytedance: "https://cdn.muapi.ai/models/bytedance.png",
  blackforest: "https://cdn.muapi.ai/models/bfl.png",
  minimax: "https://cdn.muapi.ai/models/minimax.png",
  suno: "https://cdn.muapi.ai/models/suno.png",
  anthropic: "https://cdn.muapi.ai/models/claude.png",
  meshy: "https://cdn.muapi.ai/models/meshy-3.png",
  tripo3d: "https://cdn.muapi.ai/models/tripo3d.png",
  grok: "https://cdn.muapi.ai/models/xai.png",
  muapi: "https://cdn.muapi.ai/models/muapi.png",
  midjourney: "https://cdn.muapi.ai/models/midjourney.png",
  vidu: "https://cdn.muapi.ai/models/vidu.png",
  runway: "https://cdn.muapi.ai/models/runway.png",
  luma: "https://cdn.muapi.ai/models/luma.png",
  ideogram: "https://cdn.muapi.ai/models/ideogram.png",
  leonardoai: "https://cdn.muapi.ai/models/leonardoai.png",
  hunyuan: "https://cdn.muapi.ai/models/hunyuan.png",
  hidream: "https://cdn.muapi.ai/models/hidream.png",
  lightricks: "https://cdn.muapi.ai/models/lightricks.png",
  pixverse: "https://cdn.muapi.ai/models/pixverse.png",
  reve: "https://cdn.muapi.ai/models/reve.png",
  stability: "https://cdn.muapi.ai/models/stability.png",
};

const invertLogos = ["openai", "blackforest", "runway", "ideogram", "lightricks", "grok"];

function getProviderStyle(provider) {
  switch (provider) {
    case "grok":
      return { text: "xI", bg: "bg-orange-500/10 text-orange-400 border-orange-500/25" };
    case "openai":
      return { text: "O", bg: "bg-emerald-500/10 text-emerald-400 border-emerald-500/25" };
    case "google":
      return { text: "G", bg: "bg-blue-500/10 text-blue-400 border-blue-500/25" };
    case "blackforest":
      return { text: "BF", bg: "bg-amber-500/10 text-amber-400 border-amber-500/25" };
    case "bytedance":
      return { text: "BD", bg: "bg-purple-500/10 text-purple-400 border-purple-500/25" };
    case "midjourney":
      return { text: "MJ", bg: "bg-indigo-500/10 text-indigo-400 border-indigo-500/25" };
    case "kling":
      return { text: "KL", bg: "bg-rose-500/10 text-rose-400 border-rose-500/25" };
    case "vidu":
      return { text: "VD", bg: "bg-cyan-500/10 text-cyan-400 border-cyan-500/25" };
    case "elevenlabs":
      return { text: "11", bg: "bg-zinc-500/10 text-zinc-200 border-zinc-500/25" };
    case "fishaudio":
      return { text: "FA", bg: "bg-cyan-500/10 text-cyan-400 border-cyan-500/25" };
    case "mmaudio":
      return { text: "MM", bg: "bg-lime-500/10 text-lime-400 border-lime-500/25" };
    case "minimax":
      return { text: "MX", bg: "bg-pink-500/10 text-pink-400 border-pink-500/25" };
    case "ideogram":
      return { text: "ID", bg: "bg-yellow-500/10 text-yellow-400 border-yellow-500/25" };
    case "luma":
      return { text: "LM", bg: "bg-teal-500/10 text-teal-400 border-teal-500/25" };
    case "alibaba":
      return { text: "AL", bg: "bg-sky-500/10 text-sky-400 border-sky-500/25" };
    case "leonardoai":
      return { text: "LE", bg: "bg-violet-500/10 text-violet-400 border-violet-500/25" };
    case "stability":
      return { text: "SD", bg: "bg-fuchsia-500/10 text-fuchsia-400 border-fuchsia-500/25" };
    default:
      const name = provider ? provider.toUpperCase() : "AI";
      return { text: name.substring(0, 2), bg: "bg-primary/10 text-primary border-primary/25" };
  }
}

function renderProviderLogo(family) {
  const provider = family.provider || "muapi";
  const logoUrl = PROVIDER_LOGOS[provider];
  if (logoUrl) {
    return `<div class="w-8 h-8 rounded-full border border-white/5 overflow-hidden shrink-0 flex items-center justify-center bg-white/[0.02]">
      <img src="${logoUrl}" alt="${family.provider_name}" class="w-full h-full object-contain p-1 ${invertLogos.includes(provider) ? "invert" : ""}" loading="lazy" />
    </div>`;
  }
  const style = getProviderStyle(provider);
  return `<div class="w-8 h-8 ${style.bg} border rounded-full flex items-center justify-center font-black text-[10px] shadow-inner uppercase">${style.text}</div>`;
}

function renderProviderLogoImg(provider, _id, className, invertClass) {
  const logoUrl = PROVIDER_LOGOS[provider];
  if (logoUrl) {
    return `<img src="${logoUrl}" alt="${provider}" class="${className} ${invertClass}" loading="lazy" />`;
  }
  const style = getProviderStyle(provider);
  return `<span class="font-black text-[10px] uppercase">${style.text}</span>`;
}

function createProviderButton(provider, selectedProvider, availableProviders, copy) {
  const style = getProviderStyle(provider.id);
  const isSelected = selectedProvider === provider.id;
  return `<button type="button" data-provider="${provider.id}" aria-pressed="${isSelected}" class="w-8 h-8 flex-shrink-0 rounded-full flex items-center justify-center overflow-hidden font-black text-[10px] border transition-all cursor-pointer ${isSelected ? `${style.bg} scale-105 shadow-md shadow-black/10` : "bg-white/[0.02] text-white/40 border-white/[0.02] hover:bg-white/5 hover:text-white/80"}" title="${provider.name}">
    ${PROVIDER_LOGOS[provider.id] ? `<img src="${PROVIDER_LOGOS[provider.id]}" alt="${provider.name}" class="w-full h-full rounded-full object-contain ${invertLogos.includes(provider.id) ? "invert" : ""}" loading="lazy" />` : style.text}
  </button>`;
}

function createModelItem(entry, isSelected, { isVideo = false, showProvider = false } = {}) {
  const { family } = entry;
  const logo = PROVIDER_LOGOS[family.provider];
  const invert = invertLogos.includes(family.provider) ? "invert" : "";
  // Upstream image rows: compact, round logos. Video rows: roomier, rounded-square logos.
  const rowClass = isVideo
    ? "flex w-full text-left items-center justify-between p-3.5 hover:bg-white/5 rounded-2xl cursor-pointer transition-all border border-transparent hover:border-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
    : "flex w-full text-left items-center justify-between p-3 hover:bg-white/5 rounded-lg cursor-pointer transition-all border border-transparent hover:border-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";
  const logoHtml = logo
    ? `<div class="w-8 h-8 ${isVideo ? "rounded-xl" : "rounded-full"} border border-white/5 overflow-hidden shrink-0 flex items-center justify-center bg-white/[0.02]"><img src="${logo}" alt="${family.provider_name || ""}" class="w-full h-full object-contain p-1 ${invert}" loading="lazy" /></div>`
    : `<div class="${isVideo ? "w-9 h-9 rounded-xl font-black" : "w-8 h-8 rounded-full font-bold"} ${getProviderStyle(family.provider).bg} border flex items-center justify-center text-xs shadow-inner uppercase">${entry.type !== undefined ? getProviderStyle(family.provider).text : entry.name.charAt(0)}</div>`;
  const checkSize = isVideo ? 16 : 14;
  return `<button type="button" data-entry-id="${entry.id}" data-variant-ids="${[...entry.variantIds].join(",")}" aria-pressed="${isSelected}" class="${rowClass} ${isSelected ? "bg-white/5 border-white/5" : ""}">
    <div class="flex items-center ${isVideo ? "gap-3.5" : "gap-3"} min-w-0">
      ${logoHtml}
      <div class="flex flex-col gap-0.5 min-w-0">
        <span class="text-xs font-bold text-white tracking-tight truncate">${entry.name}</span>
        <div class="flex items-center gap-1.5">${showProvider && family.provider_name ? `<span class="text-[9px] text-white/40">${family.provider_name}</span>` : ""}</div>
      </div>
    </div>
    ${isSelected ? `<svg width="${checkSize}" height="${checkSize}" viewBox="0 0 24 24" fill="none" stroke="#22d3ee" stroke-width="4" class="shrink-0"><polyline points="20 6 9 17 4 12" /></svg>` : ""}
  </button>`;
}

/**
 * Mount a model selector dropdown.
 *
 * @param {Object} options
 * @param {HTMLElement} options.anchor - Element to anchor the dropdown to
 * @param {string} options.selectedModelId - Currently selected model variant ID
 * @param {string[]} options.allowedModelTypes - Allowed workflow modes (e.g. ['t2i','i2i'])
 * @param {Function} options.onSelectModel - Called with (pickerEntry, categoryId)
 * @param {Function} options.onClose - Called when dropdown closes
 * @param {Function} [options.onSelectCategory] - Called with the mode id when a mode tab (not "All") is clicked
 * @param {string} [options.placeholder='Select model'] - Placeholder text
 * @param {boolean} [options.loading=false] - Show loading state
 * @param {string} [copy.searchPlaceholder='Search models...']
 * @param {string} [copy.noModelsFound='No models found']
 * @param {string} [copy.categoryAll='All']
 * @param {string} [copy.allProviders='All Providers']
 * @param {string} [copy.categories] - Object with t2v, i2v, v2v, t2i, i2i labels
 */
export function mountTemplateModelSelector({
  anchor,
  selectedModelId,
  allowedModelTypes = [],
  onSelectModel,
  onSelectCategory,
  onClose,
  placeholder = "Select model",
  loading = false,
  copy = {},
  entries,
  tabs = [],
}) {
  const {
    searchPlaceholder = "Search models...",
    noModelsFound = "No models found",
    categoryAll = "All",
    allProviders = "All Providers",
    categories = {},
    headerTitle = "Model",
  } = copy;

  // Custom `entries` (e.g. Audio Studio) replace the image/video catalogs.
  const findEntry = (id) => {
    if (!id) return null;
    if (entries) return entries.find((e) => e.variantIds.has(id)) || null;
    return imageModelPickerEntryByVariantId.get(id) || videoModelPickerEntryByVariantId.get(id) || null;
  };
  // Mutable so refresh() can re-sync after category switch.
  let selectedEntry = findEntry(selectedModelId);

  // Determine which catalog to use based on allowed types
  const usesVideoCatalog = allowedModelTypes.some((t) => ["t2v", "i2v", "v2v"].includes(t));
  const allEntries = entries || (usesVideoCatalog ? videoModelPickerEntries : imageModelPickerEntries);

  // Tabs mirror upstream: "All" first, then each allowed mode in order.
  const modeOrder = usesVideoCatalog ? ["t2v", "i2v", "v2v"] : ["t2i", "i2i"];
  const defaultModeLabels = {
    t2i: "Text to Image", i2i: "Image to Image",
    t2v: "Text to Video", i2v: "Image to Video", v2v: "Video to Video",
  };
  // With allowedModelTypes set, "All" only lists entries the caller can run
  // (e.g. Cinema passes ['t2v','i2v'], so V2V-only tools are left out).
  const allowedEntries = allowedModelTypes.length
    ? allEntries.filter((entry) => allowedModelTypes.some((mode) => entry.variantsByMode[mode]))
    : allEntries;
  const modelCategories = [{ id: "all", label: categoryAll, entries: allowedEntries }];
  if (entries) {
    for (const { id, label } of tabs) {
      modelCategories.push({ id, label, entries: allEntries.filter((entry) => entry.type === id) });
    }
  }
  for (const mode of entries ? [] : modeOrder) {
    if (allowedModelTypes.length && !allowedModelTypes.includes(mode)) continue;
    modelCategories.push({
      id: mode,
      label: categories[mode] || defaultModeLabels[mode],
      entries: allEntries.filter((entry) => entry.variantsByMode[mode]),
    });
  }

  // Upstream starts the image rail on "all" and the video rail on the
  // selected model's provider.
  const initialProvider = () =>
    usesVideoCatalog && selectedEntry ? (selectedEntry.family.provider || "muapi") : "all";

  // State
  let search = "";
  let selectedCategory = "all";
  let selectedProvider = initialProvider();
  const activeItemRef = null;

  // Build provider list from current category entries
  function getAvailableProviders(entries) {
    const providers = [];
    const seen = new Set();
    for (const { family } of entries) {
      const pId = family.provider || "muapi";
      const pName = family.provider_name || "Muapi";
      if (!seen.has(pId)) {
        seen.add(pId);
        providers.push({ id: pId, name: pName });
      }
    }
    return providers;
  }

  function getFilteredEntries() {
    const activeCategory = modelCategories.find((c) => c.id === selectedCategory) || modelCategories[0];
    if (!activeCategory) return [];
    const lf = search.toLowerCase();
    return activeCategory.entries.filter((entry) => {
      const { family } = entry;
      if (selectedProvider !== "all") {
        const pId = family.provider || "muapi";
        if (pId !== selectedProvider) return false;
      }
      return entry.searchText.includes(lf);
    });
  }

  function render() {
    const filtered = getFilteredEntries();
    const activeCategory = modelCategories.find((c) => c.id === selectedCategory) || modelCategories[0];
    const availableProviders = getAvailableProviders(activeCategory?.entries || []);
    const selectedProviderData = availableProviders.find((p) => p.id === selectedProvider);

    const categoryButtons = modelCategories
      .map(
        (cat) => `<button type="button" data-category="${cat.id}" class="shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-bold transition-colors border ${selectedCategory === cat.id ? "bg-primary/15 text-primary border-primary/30" : "bg-white/[0.02] text-white/50 border-white/[0.04] hover:bg-white/5 hover:text-white"}">${cat.label}</button>`,
      )
      .join("");

    const providerButtons = [
      `<button type="button" data-provider="all" aria-pressed="${selectedProvider === "all"}" class="w-8 h-8 rounded-full flex items-center justify-center border transition-all flex-shrink-0 cursor-pointer ${selectedProvider === "all" ? "bg-white/10 text-yellow-400 border-yellow-500/30 shadow-md scale-105" : "bg-white/[0.02] text-white/50 border-white/[0.03] hover:bg-white/5 hover:text-white"}" title="${allProviders}"><svg width="15" height="15" viewBox="0 0 24 24" fill="${selectedProvider === "all" ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg></button>`,
      ...availableProviders.map((p) => createProviderButton(p, selectedProvider, availableProviders, copy)),
    ].join("");

    const items = filtered.length === 0
      ? `<div class="text-xs text-white/30 text-center py-6">${noModelsFound}</div>`
      : filtered
          .map((entry) => createModelItem(entry, selectedEntry === entry, { isVideo: usesVideoCatalog, showProvider: selectedProvider === "all" }))
          .join("");

    return `
      <div class="model-picker-header text-[11px] font-semibold text-white/30 uppercase tracking-wider pb-2 border-b border-white/[0.05] mb-2 px-1">${headerTitle}</div>
      <div class="model-picker-dropdown flex gap-4 h-full ${usesVideoCatalog ? "max-h-[70vh]" : "max-h-[60vh] overflow-x-hidden"} min-h-[350px]" role="listbox" aria-label="Model selector">
        <div class="flex flex-col gap-2.5 items-center pr-2 border-r border-white/5 shrink-0 select-none overflow-y-auto custom-scrollbar w-14 pt-0.5">
          ${providerButtons}
        </div>
        <div class="flex-1 flex flex-col gap-2 min-w-0">
          <div class="${usesVideoCatalog ? "px-1 " : ""}pb-2 border-b border-white/5 shrink-0 space-y-2">
            <div class="flex gap-1.5 overflow-x-auto custom-scrollbar pb-0.5">
              ${categoryButtons}
            </div>
            <div class="flex items-center gap-3 bg-white/5 rounded-xl px-4 py-2 border border-white/5 focus-within:border-primary/50 transition-colors">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" class="text-muted"><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" /></svg>
              <input type="text" placeholder="${searchPlaceholder}" value="${search.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}" class="bg-transparent border-none text-xs text-white focus:ring-0 w-full p-0 outline-none" />
            </div>
          </div>
          <div class="text-xs ${usesVideoCatalog ? "font-bold px-2" : "font-semibold"} text-secondary py-1 shrink-0 flex items-center justify-between">
            <span>${activeCategory ? activeCategory.label : ""} models</span>
            ${selectedProvider !== "all" && selectedProviderData ? `<span class="text-[10px] bg-white/5 px-2 py-0.5 rounded text-white/60">${selectedProviderData.name}</span>` : ""}
          </div>
          <div class="flex flex-col gap-1.5 overflow-y-auto custom-scrollbar pr-1 pb-2 flex-1">
            ${items}
          </div>
        </div>
      </div>
    `;
  }

  // Create dropdown panel
  const panel = document.createElement("div");
  panel.className = "model-picker-panel fixed z-50 rounded-xl p-3.5 shadow-[0_10px_40px_rgba(0,0,0,0.8)] border border-white/[0.08] backdrop-blur-2xl bg-[#0c0c0f]/95 w-[calc(100vw-2rem)] md:w-[480px] max-w-md md:max-w-none max-h-[70vh] transform scale-95 opacity-0 pointer-events-none transition-all duration-200";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Select model");
  panel.innerHTML = render();

  // Position dropdown relative to anchor. The trigger usually lives in the
  // bottom prompt bar, so prefer opening upward (like upstream
  // Open-Generative-AI) and cap the height to the space that is actually free
  // so the panel never runs off-screen.
  function positionPanel() {
    if (!anchor || !panel.parentNode) return;
    // The trigger was removed (e.g. route change) — close instead of jumping
    // to the top-left corner.
    if (!anchor.isConnected) { cleanup(); onClose?.(); return; }
    const rect = anchor.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;
    const margin = 16;
    const gap = 8;

    panel.style.top = "";
    panel.style.bottom = "";
    panel.style.left = "";
    panel.style.right = "";
    panel.style.maxHeight = "";
    const innerEl = panel.querySelector(".model-picker-dropdown");
    if (innerEl) {
      innerEl.style.maxHeight = "";
      innerEl.style.minHeight = "";
    }

    const naturalHeight = panel.scrollHeight || panel.getBoundingClientRect().height;
    const spaceAbove = rect.top - gap - getPickerTopLimit();
    const spaceBelow = viewportHeight - rect.bottom - gap - margin;
    const openAbove = spaceAbove >= naturalHeight || spaceAbove >= 240 || spaceAbove >= spaceBelow;
    // Floor of 280px (not 160) so the model list keeps a usable height on short screens,
    // but never taller than the room between the header and the bottom edge.
    const room = Math.max(120, viewportHeight - getPickerTopLimit() - margin);
    const available = Math.min(
      room,
      Math.max(Math.min(280, room), Math.min(viewportHeight * 0.7, openAbove ? spaceAbove : spaceBelow)),
    );

    panel.style.maxHeight = `${available}px`;
    panel.style.overflow = "hidden";
    const inner = panel.querySelector(".model-picker-dropdown");
    if (inner) {
      // Panel has p-3.5 (14px each side) padding plus the "Model" header.
      const header = panel.querySelector(".model-picker-header");
      const headerHeight = header ? header.offsetHeight + 8 : 0;
      const innerMax = Math.max(80, available - 28 - headerHeight);
      inner.style.maxHeight = `${innerMax}px`;
      inner.style.minHeight = `${Math.min(350, innerMax)}px`;
    }

    if (openAbove) {
      panel.style.bottom = `${viewportHeight - rect.top + gap}px`;
      panel.classList.remove("origin-top-left");
      panel.classList.add("origin-bottom-left");
    } else {
      panel.style.top = `${rect.bottom + gap}px`;
      panel.classList.remove("origin-bottom-left");
      panel.classList.add("origin-top-left");
    }
    // The trigger can itself be near/over an edge: keep the whole panel on screen.
    {
      const h = panel.offsetHeight;
      const limit = getPickerTopLimit();
      const topEdge = openAbove ? rect.top - gap - h : rect.bottom + gap;
      if (topEdge < limit || topEdge + h > viewportHeight - margin) {
        panel.style.bottom = "";
        panel.style.top = `${Math.max(limit, Math.min(topEdge, viewportHeight - margin - h))}px`;
      }
    }

    // Horizontal positioning
    // offsetWidth ignores the open animation's scale transform.
    const panelWidth = panel.offsetWidth || panel.getBoundingClientRect().width;
    let left = rect.left;
    if (left + panelWidth > viewportWidth - margin) {
      left = viewportWidth - panelWidth - margin;
    }
    if (left < margin) left = margin;

    panel.style.left = `${left}px`;
    panel.dataset.flipped = openAbove ? "1" : "0";
  }

  function addListeners() {
    document.addEventListener("keydown", escapeHandler);
    document.addEventListener("click", outsideClickHandler);
    window.addEventListener("resize", positionPanel);
    window.addEventListener("scroll", positionPanel, { capture: true, passive: true });
  }

  function removeListeners() {
    document.removeEventListener("keydown", escapeHandler);
    document.removeEventListener("click", outsideClickHandler);
    window.removeEventListener("resize", positionPanel);
    window.removeEventListener("scroll", positionPanel, { capture: true });
  }

  function open() {
    document.body.appendChild(panel);
    addListeners();
    // Reset state
    search = "";
    selectedCategory = "all";
    selectedProvider = initialProvider();
    panel.innerHTML = render();
    positionPanel();
    // Animate in
    requestAnimationFrame(() => {
      panel.classList.remove("scale-95", "opacity-0", "pointer-events-none");
      panel.classList.add("scale-100", "opacity-100");
    });
    // Scroll active item into view
    requestAnimationFrame(() => {
      const active = panel.querySelector('[aria-pressed="true"]');
      if (active && typeof active.scrollIntoView === 'function') {
        active.scrollIntoView({ block: "nearest" });
      }
    });
  }

  function close() {
    removeListeners();
    panel.classList.add("scale-95", "opacity-0", "pointer-events-none");
    panel.classList.remove("scale-100", "opacity-100");
    setTimeout(() => {
      if (panel.parentNode) panel.parentNode.removeChild(panel);
      onClose?.();
    }, 200);
  }

  // Re-rendering destroys the pressed button; put keyboard focus on its replacement.
  const rerenderKeepingFocus = (selector) => {
    const hadFocus = panel.contains(document.activeElement);
    panel.innerHTML = render();
    if (hadFocus) panel.querySelector(selector)?.focus({ preventScroll: true });
  };

  // Event delegation
  panel.addEventListener("click", (e) => {
    const categoryBtn = e.target.closest('[data-category]');
    if (categoryBtn) {
      // Tabs filter the list (as upstream). Callers that pass onSelectCategory
      // (e.g. Cinema) also switch their model when a mode tab is chosen.
      selectedCategory = categoryBtn.dataset.category;
      if (selectedCategory !== "all") onSelectCategory?.(selectedCategory);
      selectedProvider = "all";
      rerenderKeepingFocus(`[data-category="${selectedCategory}"]`);
      positionPanel();
      requestAnimationFrame(() => {
        const active = panel.querySelector('[aria-pressed="true"]');
        if (active && typeof active.scrollIntoView === 'function') {
          active.scrollIntoView({ block: "nearest" });
        }
      });
      return;
    }

    const providerBtn = e.target.closest('[data-provider]');
    if (providerBtn) {
      selectedProvider = providerBtn.dataset.provider;
      rerenderKeepingFocus(`[data-provider="${selectedProvider}"]`);
      positionPanel();
      requestAnimationFrame(() => {
        const active = panel.querySelector('[aria-pressed="true"]');
        if (active && typeof active.scrollIntoView === 'function') {
          active.scrollIntoView({ block: "nearest" });
        }
      });
      return;
    }

    const entryBtn = e.target.closest('[data-entry-id]');
    if (entryBtn) {
      const entryId = entryBtn.dataset.entryId;
      const variantIds = entryBtn.dataset.variantIds.split(",");
      // Find entry by id
      const entry = allEntries.find((e) => e.id === entryId);
      if (entry) {
        onSelectModel?.(entry, selectedCategory);
        close();
      }
      return;
    }

    const searchInput = e.target.closest('input[type="text"]');
    if (searchInput) {
      searchInput.focus();
      return;
    }
  });

  panel.addEventListener("input", (e) => {
    if (e.target.matches('input[type="text"]')) {
      search = e.target.value;
      const caret = e.target.selectionStart;
      if (search.trim()) selectedProvider = "all";
      panel.innerHTML = render();
      // Re-rendering replaces the input; keep typing uninterrupted.
      const nextInput = panel.querySelector('input[type="text"]');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(caret, caret);
      }
      positionPanel();
      requestAnimationFrame(() => {
        const active = panel.querySelector('[aria-pressed="true"]');
        if (active && typeof active.scrollIntoView === 'function') {
          active.scrollIntoView({ block: "nearest" });
        }
      });
    }
  });

  // Escape to close
  function escapeHandler(e) {
    if (e.key === "Escape" && panel.parentNode) {
      close();
    }
  }

  // Outside click to close
  function outsideClickHandler(e) {
    // Use the event path: clicks on tabs/providers re-render the panel, which
    // detaches e.target before this runs, so panel.contains() would be false.
    const path = typeof e.composedPath === "function" ? e.composedPath() : [];
    if (path.includes(panel)) return;
    if (!panel.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) {
      close();
    }
  }
  // Document/window listeners are added in open() and removed in close().

  // Cleanup
  const cleanup = () => {
    removeListeners();
    if (panel.parentNode) panel.parentNode.removeChild(panel);
  };

  // Re-sync the highlighted model after an external state change (e.g. category
  // switch that resets the selected model) without remounting the whole picker.
  const refresh = (newSelectedModelId) => {
    selectedEntry = findEntry(newSelectedModelId);
    if (panel.parentNode) {
      panel.innerHTML = render();
      positionPanel();
      requestAnimationFrame(() => {
        const active = panel.querySelector('[aria-pressed="true"]');
        if (active && typeof active.scrollIntoView === "function") {
          active.scrollIntoView({ block: "nearest" });
        }
      });
    }
  };

  return {
    open,
    close,
    refresh,
    panel,
    cleanup,
  };
}

/**
 * Convenience mount for image workflow picker (T2I / I2I).
 */
export function mountImageModelSelector(options) {
  return mountTemplateModelSelector({
    ...options,
    allowedModelTypes: options.allowedModelTypes || ["t2i", "i2i"],
    copy: {
      ...options.copy,
      categories: {
        t2i: options.copy?.categories?.t2i || "T2I",
        i2i: options.copy?.categories?.i2i || "I2I",
        ...options.copy?.categories,
      },
    },
  });
}

/**
 * Convenience mount for video workflow picker (T2V / I2V / V2V).
 */
export function mountVideoModelSelector(options) {
  return mountTemplateModelSelector({
    ...options,
    allowedModelTypes: options.allowedModelTypes || ["t2v", "i2v", "v2v"],
    copy: {
      ...options.copy,
      categories: {
        t2v: options.copy?.categories?.t2v || "T2V",
        i2v: options.copy?.categories?.i2v || "I2V",
        v2v: options.copy?.categories?.v2v || "V2V",
        ...options.copy?.categories,
      },
    },
  });
}

// Re-export model-family indexes for TemplateStudio compatibility
export {
  imageModelPickerEntryByVariantId,
  videoModelPickerEntryByVariantId,
} from "./modelFamilies.js";

// Top edge pickers may extend to: just below the app header when it is
// visible, otherwise a 16px viewport margin.
function getPickerTopLimit() {
  const header = typeof document !== 'undefined' ? document.querySelector('header') : null;
  const headerBottom = header ? header.getBoundingClientRect().bottom : 0;
  return Math.max(16, headerBottom > 0 ? headerBottom + 8 : 0);
}

export function positionModelSelectorDropdown(dropdown, trigger, offset, container) {
  if (!dropdown || !trigger) return;
  const rect = trigger.getBoundingClientRect();
  const viewportHeight = window.innerHeight;
  const viewportWidth = window.innerWidth;
  const gap = offset || 8;
  const margin = 16;

  dropdown.style.top = '';
  dropdown.style.bottom = '';
  dropdown.style.left = '';
  dropdown.style.right = '';
  dropdown.style.maxHeight = '';

  // Pickers open upward (like upstream Open-Generative-AI), shrinking to fit.
  // Only open downward when there's less than ~240px above the trigger.
  const panelRect = dropdown.getBoundingClientRect();
  const height = Math.max(panelRect.height, dropdown.scrollHeight || 0);
  const spaceAbove = rect.top - gap - getPickerTopLimit();
  const spaceBelow = viewportHeight - rect.bottom - gap - margin;
  const openAbove = spaceAbove >= height || spaceAbove >= 240 || spaceAbove >= spaceBelow;

  // The dropdown's containing block is not always the viewport: a `fixed`
  // element inside a transformed/animated ancestor (or an `absolute` one) is
  // positioned relative to that ancestor. Probe its real edges so the
  // viewport coordinates below land where intended.
  dropdown.style.top = '0px';
  dropdown.style.bottom = 'auto';
  dropdown.style.left = '0px';
  const originRect = dropdown.getBoundingClientRect();
  const originTop = originRect.top;
  const originLeft = originRect.left;
  dropdown.style.top = 'auto';
  dropdown.style.bottom = '0px';
  const blockBottom = dropdown.getBoundingClientRect().bottom;

  if (openAbove) {
    // Anchor by bottom so the panel grows upward even if it is populated or
    // resized after positioning.
    dropdown.style.top = 'auto';
    dropdown.style.bottom = `${blockBottom - rect.top + gap}px`;
  } else {
    dropdown.style.top = `${rect.bottom + gap - originTop}px`;
    dropdown.style.bottom = 'auto';
  }
  const maxHeight = Math.max(160, openAbove ? spaceAbove : spaceBelow);
  dropdown.style.maxHeight = `${maxHeight}px`;
  dropdown.style.overflowY = 'auto';
  // Some studios set an inline min-height (e.g. 350px) that would override
  // the cap; shrink it when space is short and restore it next time.
  if (dropdown.dataset.origMinHeight === undefined) {
    dropdown.dataset.origMinHeight = dropdown.style.minHeight || '';
  }
  const origMin = parseFloat(dropdown.dataset.origMinHeight) || 0;
  dropdown.style.minHeight = origMin > maxHeight ? `${maxHeight}px` : dropdown.dataset.origMinHeight;

  // Horizontal positioning
  let left = rect.left;
  if (left + panelRect.width > viewportWidth - margin) {
    left = viewportWidth - panelRect.width - margin;
  }
  if (left < margin) left = margin;
  dropdown.style.left = `${left - originLeft}px`;

  dropdown.classList.toggle('flipped', openAbove);
}

export function getAvailableProviders(entries) {
  const providers = [];
  const seen = new Set();
  for (const { family } of entries) {
    const pId = family.provider || "muapi";
    const pName = family.provider_name || "Muapi";
    if (!seen.has(pId)) {
      seen.add(pId);
      providers.push({ id: pId, name: pName });
    }
  }
  return providers;
}

export { PROVIDER_LOGOS, invertLogos, getProviderStyle, renderProviderLogoImg };

export function mountModelSelector(container, options = {}) {
  if (!container) return;

  const {
    models = [],
    categories = null,
    selectedModelId = null,
    selectedCategory = null,
    showProviderName = false,
    onSelectModel = () => {},
    onSelectCategory = () => {},
    headerLabel = '',
    autoFocus = false,
  } = options;

  container.innerHTML = '';

  const wrapper = document.createElement('div');
  wrapper.style.cssText = 'padding: 8px; font-family: system-ui, sans-serif; color: #e5e7eb;';

  // Header
  if (headerLabel) {
    const header = document.createElement('div');
    header.textContent = headerLabel;
    header.style.cssText = 'font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #9ca3af; margin-bottom: 8px; padding: 0 8px;';
    wrapper.appendChild(header);
  }

  // Categories
  if (categories && categories.length > 0) {
    const catContainer = document.createElement('div');
    catContainer.style.cssText = 'display: flex; gap: 4px; margin-bottom: 8px; padding: 0 4px;';

    categories.forEach((cat) => {
      const catBtn = document.createElement('button');
      catBtn.textContent = cat.label;
      const isActive = cat.id === selectedCategory;
      catBtn.style.cssText = `
        flex: 1;
        padding: 6px 8px;
        border: 1px solid ${isActive ? '#3b82f6' : 'rgba(255,255,255,0.1)'};
        border-radius: 6px;
        background: ${isActive ? '#1d4ed8' : 'transparent'};
        color: ${isActive ? '#fff' : '#9ca3af'};
        font-size: 12px;
        cursor: pointer;
        transition: all 0.15s;
      `;
      catBtn.addEventListener('click', () => {
        onSelectCategory(cat.id);
      });
      catContainer.appendChild(catBtn);
    });

    wrapper.appendChild(catContainer);
  }

  // Models list
  const listContainer = document.createElement('div');
  listContainer.style.cssText = 'max-height: 300px; overflow-y: auto;';

  const modelsToRender = categories && selectedCategory
    ? categories.find(c => c.id === selectedCategory)?.models || models
    : models;

  modelsToRender.forEach((model) => {
    const modelBtn = document.createElement('button');
    const isSelected = model.id === selectedModelId || model.name === selectedModelId;
    modelBtn.style.cssText = `
      width: 100%;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border: 1px solid ${isSelected ? '#3b82f6' : 'transparent'};
      border-radius: 8px;
      background: transparent;
      color: #e5e7eb;
      font-size: 13px;
      cursor: pointer;
      text-align: left;
      transition: background 0.15s;
    `;

    const modelName = document.createElement('span');
    modelName.textContent = model.name || model.id;
    modelBtn.appendChild(modelName);

    if (showProviderName && model.provider_name) {
      const providerBadge = document.createElement('span');
      providerBadge.textContent = model.provider_name;
      providerBadge.style.cssText = 'margin-left: auto; font-size: 11px; color: #6b7280;';
      modelBtn.appendChild(providerBadge);
    }

    modelBtn.addEventListener('click', () => {
      onSelectModel(model, selectedCategory);
    });

    modelBtn.addEventListener('mouseenter', () => {
      if (!isSelected) modelBtn.style.background = 'rgba(255,255,255,0.05)';
    });
    modelBtn.addEventListener('mouseleave', () => {
      if (!isSelected) modelBtn.style.background = 'transparent';
    });

    listContainer.appendChild(modelBtn);
  });

  wrapper.appendChild(listContainer);
  container.appendChild(wrapper);
}

/**
 * Render a simple search bar HTML string.
 *
 * @param {Object} options
 * @param {string} [options.placeholder='Search models...']
 * @param {string} [options.value='']
 * @param {Function} [options.onInput]
 * @returns {string} HTML string
 */
export function renderSearchBar({ placeholder = 'Search models...', value = '', onInput = () => {} } = {}) {
  return `<input type="text" placeholder="${placeholder}" value="${value}" style="width: 100%; padding: 8px 12px; border: 1px solid rgba(255,255,255,0.1); border-radius: 6px; background: rgba(0,0,0,0.3); color: #e5e7eb; font-size: 13px; box-sizing: border-box;" oninput="this.dispatchEvent(new Event('input'))" />`;
}

/**
 * Render a provider sidebar HTML string.
 *
 * @param {Array} providers - Array of provider objects { id, name }
 * @param {string} selectedProvider - Currently selected provider ID
 * @param {Function} onSelect - Called when a provider is selected
 * @returns {string} HTML string
 */
export function renderProviderSidebar(providers = [], selectedProvider = 'all', onSelect = () => {}) {
  const items = providers.map(p => {
    const isActive = p.id === selectedProvider;
    return `<button data-provider="${p.id}" style="display: block; width: 100%; text-align: left; padding: 6px 8px; border: none; border-radius: 4px; background: ${isActive ? '#1d4ed8' : 'transparent'}; color: ${isActive ? '#fff' : '#9ca3af'}; font-size: 12px; cursor: pointer;">${p.name}</button>`;
  }).join('');
  return `<div style="display: flex; flex-direction: column; gap: 2px;">${items}</div>`;
}

/**
 * Render a model list HTML string.
 *
 * @param {Array} models - Array of model objects
 * @param {string} selectedModelId - Currently selected model ID
 * @param {boolean} showProviderName - Show provider name
 * @param {Function} onSelect - Called when a model is selected
 * @returns {string} HTML string
 */
export function renderModelList(models = [], selectedModelId = null, showProviderName = false, onSelect = () => {}) {
  const items = models.map(m => {
    const isSelected = m.id === selectedModelId || m.name === selectedModelId;
    const providerBadge = showProviderName && m.provider_name ? `<span style="margin-left: auto; font-size: 11px; color: #6b7280;">${m.provider_name}</span>` : '';
    return `<button data-model-id="${m.id}" data-model-name="${m.name}" style="display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 12px; border: 1px solid ${isSelected ? '#3b82f6' : 'transparent'}; border-radius: 8px; background: transparent; color: #e5e7eb; font-size: 13px; cursor: pointer; text-align: left;">${m.name || m.id}${providerBadge}</button>`;
  }).join('');
  return `<div style="display: flex; flex-direction: column; gap: 4px;">${items}</div>`;
}

/**
 * Filter models by search query and provider.
 *
 * @param {Array} models - Array of model objects
 * @param {string} query - Search query string
 * @param {string} provider - Provider ID or 'all'
 * @returns {Array} Filtered models
 */
export function filterModels(models = [], query = '', provider = 'all') {
  let result = models;
  if (provider && provider !== 'all') {
    result = result.filter(m => m.provider === provider);
  }
  if (query) {
    const q = query.toLowerCase();
    result = result.filter(m => (m.name || m.id || '').toLowerCase().includes(q));
  }
  return result;
}
