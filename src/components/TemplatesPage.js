import { allTemplates, getAllCategories } from '../lib/templates.js';
import { FAVORITE_STAR_CLASS, paintFavoriteStar, cssEscape, getFavoriteTemplateIds, getRecentTemplateIds, isFavoriteTemplate, toggleFavoriteTemplate } from '../lib/templateUx.js';
import { NICHE_LABELS_MAP } from '../lib/nicheTemplatesIndex.js';
import { navigate, getQueryParam } from '../lib/router.js';
import { syncFavorites } from '../lib/templateCloud.js';
import { nicheLabel as nicheName } from '../lib/templateCategories.js';
import { getTemplateThumbnail, createThumbnailImg, createStudioHeader } from '../lib/thumbnails.js';
import { CURATED_PROMPTS } from '../data/curatedPrompts.js';
import { createInlineInstructions } from './InlineInstructions.js';
import { TemplateThumbnailModal, mountThumbnailModal } from './modals/TemplateThumbnailModal.jsx';
import { createStudioVideoPagesButton } from './studio/studioVideoPagesButton.js';

const FAVORITES_FILTER = '★ Favorites';
const RECENT_FILTER = '🕒 Recent';
const PROMPTS_FILTER = '✨ Prompts';

export function TemplatesPage() {
  const container = document.createElement('div');
  container.className = 'w-full h-full overflow-y-auto bg-app-bg';

  const inner = document.createElement('div');
  inner.className = 'w-full px-4 md:px-8 py-6';

  const heroSection = document.createElement('div');
  heroSection.className = 'mb-6 animate-fade-in-up w-full';
  heroSection.appendChild(createStudioHeader('templates', 'Templates', 'Ready-to-use templates. Pick one, add your media, and generate.'));
  inner.appendChild(heroSection);

  const controlsRow = document.createElement('div');
  controlsRow.className = 'mb-8 flex flex-col sm:flex-row gap-3 animate-fade-in-up';
  controlsRow.style.animationDelay = '0.1s';

  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.placeholder = 'Search templates...';
  searchInput.setAttribute('aria-label', 'Search templates');
  searchInput.className = 'w-full max-w-md bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-muted focus:outline-none focus:border-primary/50 transition-colors';
  controlsRow.appendChild(searchInput);

  const filterRow = document.createElement('div');
  filterRow.className = 'flex gap-2 overflow-x-auto no-scrollbar';
  filterRow.dataset.help = 'category filter';

  // Get all categories and niches for filtering
  const categories = (() => {
    try {
      return getAllCategories().filter(Boolean);
    } catch (e) {
      console.warn('[TemplatesPage] getAllCategories failed:', e);
      return [];
    }
  })();
  const niches = Object.values(NICHE_LABELS_MAP || {});
  const allFilters = ['All', FAVORITES_FILTER, RECENT_FILTER, PROMPTS_FILTER, 'Standard', ...categories.filter(c => !niches.includes(c)), '--- Niches ---', ...niches];
  
  // Opened from an Explore category card: #/templates with ?category=<chip name>.
  const requested = getQueryParam('category');
  let activeFilter = requested && requested !== 'All' && allFilters.includes(requested) ? requested : null;

  allFilters.forEach(filter => {
    if (filter === '--- Niches ---') {
      const divider = document.createElement('span');
      divider.className = 'text-xs text-muted self-center px-2';
      divider.textContent = '|';
      filterRow.appendChild(divider);
      return;
    }
    
    const isActive = filter === (activeFilter ?? 'All');
    const btn = createFilterChip(filter, isActive);
    btn.onclick = () => {
      activeFilter = filter === 'All' ? null : filter;
      updateFilters();
      renderCategories();
    };
    filterRow.appendChild(btn);
  });

  controlsRow.appendChild(filterRow);
  const videoPagesBtn = createStudioVideoPagesButton({ studioId: 'templates' });
  videoPagesBtn.classList.add('shrink-0', 'self-start', 'sm:self-center');
  controlsRow.appendChild(videoPagesBtn);
  inner.appendChild(controlsRow);
  const inlineInstructions = createInlineInstructions('templates');
   inlineInstructions.classList.add('mb-8');
  inner.appendChild(inlineInstructions);

  const sectionsContainer = document.createElement('div');
  inner.appendChild(sectionsContainer);

  const emptyState = document.createElement('div');
  emptyState.className = 'hidden py-16 text-center text-sm text-muted';
  emptyState.setAttribute('role', 'status');
  inner.appendChild(emptyState);

  let searchTimer = null;
  function applySearch() {
    const q = searchInput.value.trim().toLowerCase();
    let visible = 0;
    container.querySelectorAll('[data-searchable]').forEach(el => {
      const match = el.dataset.searchable.toLowerCase().includes(q);
      el.style.display = match ? '' : 'none';
      if (match) visible++;
    });
    const none = q !== '' && visible === 0;
    emptyState.classList.toggle('hidden', !none);
    if (none) {
      emptyState.textContent = '';
      emptyState.append(`No templates match "${searchInput.value.trim()}". `);
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.textContent = 'Clear search';
      clear.className = 'underline text-primary';
      clear.onclick = () => { searchInput.value = ''; applySearch(); searchInput.focus(); };
      emptyState.appendChild(clear);
    }
  }

  function updateFilters() {
    filterRow.querySelectorAll('button').forEach(btn => {
      const isActive = (activeFilter === null && btn.dataset.filter === 'all') ||
                       btn.dataset.filter === activeFilter;
      if (isActive) {
        btn.classList.add('bg-primary/20', 'text-primary', 'border-primary/30');
        btn.classList.remove('bg-white/5', 'text-secondary', 'border-white/10');
      } else {
        btn.classList.remove('bg-primary/20', 'text-primary', 'border-primary/30');
        btn.classList.add('bg-white/5', 'text-secondary', 'border-white/10');
      }
    });
  }

  // Draws the sections for the active chip, then re-applies the search box so
  // the cards and the "no matches" message always agree with the query.
  function renderCategories() {
    renderSections();
    applySearch();
  }

  function renderSections() {
    sectionsContainer.innerHTML = '';

    const safeTemplates = (Array.isArray(allTemplates) ? allTemplates : []).filter(Boolean);
    if (safeTemplates.length === 0) {
      sectionsContainer.innerHTML = '<div class="text-center text-zinc-500 py-12">No templates available</div>';
      return;
    }

    const standardTemplates = safeTemplates.filter(t => !t.niche);
    const nicheTemplates = safeTemplates.filter(t => t.niche);
    
    // Group niche templates by their niche
    const nicheGroups = {};
    nicheTemplates.forEach(t => {
      const label = nicheName(t.niche);
      if (!nicheGroups[label]) {
        nicheGroups[label] = [];
      }
      nicheGroups[label].push(t);
    });

    if (activeFilter === PROMPTS_FILTER) {
      sectionsContainer.appendChild(createPromptsSection());
      return;
    }

    if (activeFilter === FAVORITES_FILTER || activeFilter === RECENT_FILTER) {
      const ids = activeFilter === FAVORITES_FILTER ? getFavoriteTemplateIds() : getRecentTemplateIds();
      const byId = new Map(safeTemplates.map(t => [t.id, t]));
      const picked = ids.map(id => byId.get(id)).filter(Boolean);
      if (picked.length > 0) {
        sectionsContainer.appendChild(createTemplateSection(activeFilter, picked, false));
      } else {
        const empty = document.createElement('div');
        empty.className = 'text-center text-sm text-muted py-12';
        empty.textContent = activeFilter === FAVORITES_FILTER
          ? 'No favorites yet. Tap the ☆ on a template to save it here.'
          : 'Nothing here yet. Templates you open will show up here.';
        sectionsContainer.appendChild(empty);
      }
      return;
    }

    if (activeFilter === null) {
      const standardCategories = [...new Set(standardTemplates.map(t => t?.category).filter(Boolean))];
      let sectionIndex = 0;

      standardCategories.forEach((cat) => {
        const catTemplates = standardTemplates.filter(t => t.category === cat);
        if (catTemplates.length > 0) {
          const section = createTemplateSection(cat, catTemplates, false);
          section.style.animationDelay = `${0.15 + sectionIndex * 0.05}s`;
          sectionsContainer.appendChild(section);
          sectionIndex++;
        }
      });

      Object.keys(nicheGroups).sort().forEach((niche) => {
        const section = createTemplateSection(niche, nicheGroups[niche], true);
        section.style.animationDelay = `${0.15 + sectionIndex * 0.05}s`;
        sectionsContainer.appendChild(section);
        sectionIndex++;
      });
    } else if (activeFilter === 'Standard') {
      const standardCategories = [...new Set(standardTemplates.map(t => t?.category).filter(Boolean))];
      let sectionIndex = 0;

      standardCategories.forEach((cat) => {
        const catTemplates = standardTemplates.filter(t => t.category === cat);
        if (catTemplates.length > 0) {
          const section = createTemplateSection(cat, catTemplates, false);
          section.style.animationDelay = `${0.15 + sectionIndex * 0.05}s`;
          sectionsContainer.appendChild(section);
          sectionIndex++;
        }
      });
    } else if (niches.includes(activeFilter)) {
      const nicheTemplatesFiltered = nicheTemplates.filter(t => nicheName(t.niche) === activeFilter);
      if (nicheTemplatesFiltered.length > 0) {
        const section = createTemplateSection(activeFilter, nicheTemplatesFiltered, true);
        sectionsContainer.appendChild(section);
      }
    } else {
      const catTemplates = safeTemplates.filter(t => t.category === activeFilter && !t.niche);
      if (catTemplates.length > 0) {
        const section = createTemplateSection(activeFilter, catTemplates, false);
        sectionsContainer.appendChild(section);
      }
    }
  }

  // Un-starring inside the Favorites view redraws it (fresh count and the
  // "No favorites yet" message), keeping the current search.
  container.addEventListener('template-favorite-changed', (e) => {
    if (activeFilter !== FAVORITES_FILTER) return;
    const visibleHearts = () => Array.from(sectionsContainer.querySelectorAll('[data-favorite]'))
      .filter((h) => h.closest('[data-searchable]')?.style.display !== 'none');
    // The event is dispatched on the card; also accept the star itself, so the position is found either way.
    const heart = e.target.closest?.('[data-favorite]') || e.target.querySelector?.('[data-favorite]') || null;
    const index = visibleHearts().indexOf(heart);
    renderCategories();
    // The redraw removes the focused star; keep keyboard users in the list.
    const remaining = visibleHearts();
    const next = remaining[Math.min(Math.max(index, 0), remaining.length - 1)];
    (next || filterRow.querySelector(`[data-filter="${FAVORITES_FILTER}"]`))?.focus();
  });

  renderCategories();
  container.appendChild(inner);
  if (activeFilter) setTimeout(() => filterRow.querySelector(`[data-filter="${cssEscape(activeFilter)}"]`)?.scrollIntoView?.({ block: 'nearest', inline: 'center' }), 0);

  // Favorites saved to the account on another device show up here too.
  const favoritesBefore = JSON.stringify(getFavoriteTemplateIds());
  syncFavorites().then((ids) => { if (JSON.stringify(ids) !== favoritesBefore) renderCategories(); });

  // Debounced: filtering hundreds of cards on every keystroke is wasteful.
  searchInput.oninput = () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applySearch, 150);
  };

  return container;
}

function createFilterChip(label, isActive) {
  const btn = document.createElement('button');
  btn.textContent = label;
  btn.dataset.filter = label === 'All' ? 'all' : label;
  btn.className = `px-3 py-1.5 rounded-lg text-xs font-bold border whitespace-nowrap transition-all ${
    isActive
      ? 'bg-primary/20 text-primary border-primary/30'
      : 'bg-white/5 text-secondary border-white/10 hover:bg-white/10'
  }`;
  return btn;
}

function createTemplateSection(category, catTemplates, isNiche) {
  const section = document.createElement('div');
  section.className = 'mb-10 animate-fade-in-up';

  const heading = document.createElement('h2');
  heading.className = `text-lg font-bold mb-4 flex items-center gap-2 ${isNiche ? 'text-cyan-400' : 'text-white'}`;
  
  const nicheLabel = isNiche ? '<span class="text-[10px] font-medium text-cyan-500/70 uppercase tracking-wider">Industry</span>' : '';
  heading.innerHTML = `${category} ${nicheLabel}<span class="text-xs font-medium text-muted">${catTemplates.length}</span>`;
  section.appendChild(heading);

  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3';

  catTemplates.forEach(t => {
    const card = document.createElement('div');
    card.className = `backdrop-blur-xl border rounded-xl cursor-pointer transition-all group overflow-hidden ${
      isNiche 
        ? 'bg-[#0a1628]/80 border-cyan-500/20 hover:bg-cyan-900/20 hover:border-cyan-400/40' 
        : 'bg-card-bg/90 border-white/10 hover:bg-white/[0.06] hover:border-white/10'
    }`;
    card.dataset.searchable = `${t.name} ${t.description || ''} ${category} ${t.outputType} ${nicheName(t.niche)}`;
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');

    const thumbnail = (() => {
      try {
        const cached = sessionStorage.getItem(`templatesThumbCache:${t.id}`);
        if (cached) return cached;
      } catch { /* ignore */ }
      return getTemplateThumbnail(t.id);
    })();
    if (thumbnail) {
      const heroWrapper = document.createElement('div');
      heroWrapper.className = 'thumb-hero h-32 relative';

      const skeleton = document.createElement('div');
      skeleton.className = 'thumb-skeleton absolute inset-0';
      heroWrapper.appendChild(skeleton);

      const img = createThumbnailImg(thumbnail, t.name, 'absolute inset-0', t);
      heroWrapper.appendChild(img);

      // Thumbnail studio button (shown on hover)
      const thumbsBtn = document.createElement('button');
      thumbsBtn.className = 'absolute bottom-2 right-2 z-10 hidden group-hover:flex items-center gap-1 rounded-full border border-white/10 bg-black/80 px-2 py-1 text-[10px] font-semibold text-zinc-300 hover:text-white hover:border-emerald-400/40 transition';
      thumbsBtn.textContent = '🖼';
      thumbsBtn.title = 'Custom thumbnail';
      thumbsBtn.onclick = (e) => {
        e.stopPropagation();
        e.preventDefault();
        const modal = new TemplateThumbnailModal({
          appTheme: 'template-studio',
          template: t,
          layout: 'panel',
          onApply: ({ imageUrl }) => {
            // Update the cached thumbnail in the background
            const key = `templatesThumbCache:${t.id}`;
            try { sessionStorage.setItem(key, imageUrl); } catch { /* ignore */ }
          },
        });
        mountThumbnailModal(modal);
        modal.open();
      };
      heroWrapper.appendChild(thumbsBtn);

      card.appendChild(heroWrapper);
    }

    const color = t.outputType === 'video'
      ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
      : 'bg-primary/10 text-primary border-primary/20';

    const content = document.createElement('div');
    content.className = 'p-3';
    content.innerHTML = `
      <div class="flex items-start gap-3 mb-1">
        <div class="w-8 h-8 rounded-lg ${color} border flex items-center justify-center shrink-0">
          <span class="text-lg">${t.icon}</span>
        </div>
        <div class="min-w-0">
          <div class="text-sm font-bold text-white group-hover:${isNiche ? 'text-cyan-400' : 'text-primary'} transition-colors truncate">${t.name}</div>
          ${t.description ? `<div class="text-[11px] text-muted mt-0.5 line-clamp-2">${t.description}</div>` : ''}
        </div>
      </div>
      <div class="text-[10px] font-bold text-muted mt-1 ml-11">${t.outputType === 'video' ? 'Video' : 'Image'}</div>
    `;
    card.appendChild(content);

    card.classList.add('relative');
    const heart = document.createElement('button');
    heart.type = 'button';
    heart.dataset.favorite = t.id;
    heart.className = FAVORITE_STAR_CLASS;
    heart.setAttribute('data-keep-fill', ''); // outline-buttons.css would otherwise make the dark disc transparent
    const paintHeart = () => {
      const on = isFavoriteTemplate(t.id);
      heart.textContent = on ? '★' : '☆';
      heart.setAttribute('aria-pressed', String(on));
      heart.setAttribute('aria-label', on ? `Remove ${t.name} from favorites` : `Add ${t.name} to favorites`);
      paintFavoriteStar(heart, on);
    };
    paintHeart();
    heart.onclick = (e) => {
      e.stopPropagation();
      e.preventDefault();
      toggleFavoriteTemplate(t.id);
      paintHeart();
      card.dispatchEvent(new CustomEvent('template-favorite-changed', { bubbles: true }));
    };
    heart.onkeydown = (e) => e.stopPropagation();
    card.appendChild(heart);

    const onClick = () => navigate(`template/${t.id}`);
    card.onclick = onClick;
    card.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onClick();
      }
    };
    grid.appendChild(card);
  });

  section.appendChild(grid);
  return section;
}

// Curated prompts (formerly the Explore page): "Try this prompt" opens Image Studio prefilled.
function createPromptsSection() {
  const section = document.createElement('div');
  section.className = 'mb-10 animate-fade-in-up';
  section.innerHTML = `<h2 class="text-lg font-bold text-white mb-4 flex items-center gap-2">Prompt Library <span class="text-xs font-medium text-muted">${CURATED_PROMPTS.length}</span></h2>`;
  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3';
  CURATED_PROMPTS.forEach((p) => {
    const card = document.createElement('div');
    card.className = 'bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-xl p-4 hover:bg-white/[0.06] transition-all';
    card.dataset.searchable = `${p.prompt} ${p.category} ${p.model}`;
    const meta = document.createElement('div');
    meta.className = 'text-xs text-muted mb-2';
    meta.textContent = `${p.category} / ${p.model}`;
    const text = document.createElement('div');
    text.className = 'text-sm text-white leading-relaxed mb-3';
    text.textContent = p.prompt;
    const btn = document.createElement('button');
    btn.className = 'text-xs font-bold text-primary hover:underline';
    btn.textContent = 'Try this prompt';
    btn.onclick = () => {
      try { localStorage.setItem('prefill_prompt', p.prompt); } catch { /* storage blocked */ }
      navigate('image');
    };
    card.append(meta, text, btn);
    grid.appendChild(card);
  });
  section.appendChild(grid);
  return section;
}
