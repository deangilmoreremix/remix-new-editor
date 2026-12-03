import { handleViewPrompt, handleCreateThisStyle, handlePersonalizeDemo, openAssetDetail } from '../../lib/exampleGalleryBridge.js';

/** Fallback thumbnail shown when an example has no image of its own. */
const PLACEHOLDER_SVG =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">' +
      '<rect width="320" height="180" fill="#0a0a0a"/>' +
      '<path d="M136 62l52 30-52 30z" fill="#3f3f46"/>' +
      '</svg>'
  );

function sortAssets(assets, sortBy) {
  const sorted = [...assets];
  switch (sortBy) {
    case 'title-asc':
      sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
      break;
    case 'title-desc':
      sorted.sort((a, b) => (b.title || '').localeCompare(a.title || ''));
      break;
    case 'duration-asc':
      sorted.sort((a, b) => (a.duration || 0) - (b.duration || 0));
      break;
    case 'duration-desc':
      sorted.sort((a, b) => (b.duration || 0) - (a.duration || 0));
      break;
    case 'source':
      sorted.sort((a, b) => (a.source || '').localeCompare(b.source || ''));
      break;
    default:
      break;
  }
  return sorted;
}

const cardTagOf = (asset) => ((asset.category || (asset.tags || [])[0] || '')).toLowerCase().replace(/\s+/g, '-');

function matchesTag(asset, tag) {
  if (cardTagOf(asset) === tag) return true;
  return (asset.tags || []).some((t) => String(t).toLowerCase() === tag.toLowerCase());
}

/**
 * Example gallery for one studio. `assets` is the studio's full list: the
 * first `maxCards` are shown, and a "Show all" button reveals the rest. Filter
 * chips and sorting always work across the whole list, not just the cards on
 * screen.
 */
export default function ExampleGallery({ studioId, assets, maxCards = 20 }) {
  const all = assets.filter((asset) => asset.studio === studioId || asset.studioId === studioId);

  const section = document.createElement('section');
  section.className = 'eg-section';

  // Header
  const header = document.createElement('div');
  header.className = 'eg-header';
  header.innerHTML = `
    <div>
      <div class="eg-title">Example Gallery</div>
      <div class="eg-subtitle">Click any card to view the prompt or create in this style</div>
    </div>
    <div class="eg-count">${all.length} example${all.length === 1 ? '' : 's'}</div>
  `;
  section.appendChild(header);

  // Sort control
  const sortBar = document.createElement('div');
  sortBar.className = 'eg-sort-bar';
  const sortLabel = document.createElement('span');
  sortLabel.className = 'eg-sort-label';
  sortLabel.textContent = 'Sort by:';
  const sortSelect = document.createElement('select');
  sortSelect.className = 'eg-sort-select';
  const sortOptions = [
    { value: 'default', label: 'Default' },
    { value: 'title-asc', label: 'Title A-Z' },
    { value: 'title-desc', label: 'Title Z-A' },
    { value: 'duration-asc', label: 'Duration (shortest)' },
    { value: 'duration-desc', label: 'Duration (longest)' },
    { value: 'source', label: 'Source' },
  ];
  sortOptions.forEach((opt) => {
    const option = document.createElement('option');
    option.value = opt.value;
    option.textContent = opt.label;
    sortSelect.appendChild(option);
  });
  sortBar.appendChild(sortLabel);
  sortBar.appendChild(sortSelect);
  section.appendChild(sortBar);

  if (all.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'eg-empty';
    empty.innerHTML = `
      <div class="eg-empty-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="9" y2="15"/></svg>
      </div>
      <span>No examples yet for this studio.</span>
    `;
    section.appendChild(empty);
    return section;
  }

  // State shared by the chips, the sort control and the "Show all" button.
  let currentSort = 'default';
  let activeTag = null;
  let expanded = false;

  // Extract unique tags for filters (from the whole list, not just what is shown)
  const tagSet = new Set();
  all.forEach((asset) => {
    (asset.tags || []).forEach((tag) => tagSet.add(tag));
    if (asset.category) tagSet.add(asset.category.toLowerCase().replace(/\s+/g, '-'));
  });
  const uniqueTags = Array.from(tagSet).slice(0, 25);

  // Filter bar
  const filters = document.createElement('div');
  filters.className = 'eg-filters';

  const setActiveChip = (chip) => {
    filters.querySelectorAll('.eg-filter-chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
  };

  const allChip = document.createElement('button');
  allChip.className = 'eg-filter-chip active';
  allChip.textContent = 'All';
  allChip.addEventListener('click', () => {
    setActiveChip(allChip);
    activeTag = null;
    renderCards();
  });
  filters.appendChild(allChip);

  uniqueTags.forEach((tag) => {
    const chip = document.createElement('button');
    chip.className = 'eg-filter-chip';
    chip.textContent = tag;
    chip.addEventListener('click', () => {
      setActiveChip(chip);
      activeTag = tag;
      renderCards();
    });
    filters.appendChild(chip);
  });
  section.appendChild(filters);

  // Grid
  const grid = document.createElement('div');
  grid.className = 'eg-grid';

  // "Show all" button: only present when more demos match than are shown.
  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'eg-show-more mt-4 mb-8 px-6 py-3 rounded-xl text-sm font-bold bg-white/5 text-secondary hover:bg-white/10 hover:text-primary transition-all border border-white/5 hover:border-primary/30';
  moreBtn.addEventListener('click', () => {
    expanded = !expanded;
    renderCards();
  });

  const cards = [];

  function renderCards() {
    const matching = sortAssets(activeTag ? all.filter((a) => matchesTag(a, activeTag)) : all, currentSort);
    const shown = expanded ? matching : matching.slice(0, maxCards);

    grid.innerHTML = '';
    cards.length = 0;
    shown.forEach((asset) => {
      const thumbnailSrc = asset.thumbnail || asset.posterSrc || PLACEHOLDER_SVG;
      const badgeText = (asset.category || '').toUpperCase();
      const tags = asset.tags || [];

      const card = document.createElement('div');
      card.className = 'eg-card';
      card.dataset.tag = cardTagOf(asset);
      card.dataset.tags = JSON.stringify(tags);

      card.addEventListener('mouseenter', () => {
        card.style.borderColor = '#d9ff00';
        card.style.boxShadow = '0 0 24px rgba(217,255,0,0.2)';
      });
      card.addEventListener('mouseleave', () => {
        card.style.borderColor = '#27272a';
        card.style.boxShadow = 'none';
      });

      const media = document.createElement('div');
      media.className = 'eg-media';

      if (badgeText) {
        const badge = document.createElement('span');
        badge.className = 'eg-badge';
        badge.textContent = badgeText;
        media.appendChild(badge);
      }

      const img = document.createElement('img');
      img.alt = asset.title || 'Example';
      img.loading = 'lazy';

      // Cards keep one fixed media ratio (see .eg-media) so a tall portrait
      // example no longer stretches its whole row into empty space.
      img.onerror = () => {
        img.onerror = null;
        img.src = PLACEHOLDER_SVG;
      };

      img.src = thumbnailSrc;
      media.appendChild(img);

      card.addEventListener('click', () => {
        openAssetDetail(asset);
      });
      card.appendChild(media);

      const body = document.createElement('div');
      body.className = 'eg-body';

      const title = document.createElement('div');
      title.className = 'eg-title-text';
      title.textContent = asset.title || 'Untitled';
      body.appendChild(title);

      // Meta row
      const meta = document.createElement('div');
      meta.className = 'eg-meta';

      const author = document.createElement('div');
      author.className = 'eg-author';
      author.textContent = asset.sourceAuthor || asset.source || '';
      meta.appendChild(author);

      body.appendChild(meta);

      // Tags
      if (tags.length > 0) {
        const tagRow = document.createElement('div');
        tagRow.className = 'eg-tags';
        tags.slice(0, 3).forEach((tag) => {
          const tagEl = document.createElement('span');
          tagEl.className = 'eg-tag';
          tagEl.textContent = tag;
          tagRow.appendChild(tagEl);
        });
        body.appendChild(tagRow);
      }

      // Actions
      const actions = document.createElement('div');
      actions.className = 'eg-actions';

      const viewBtn = document.createElement('button');
      viewBtn.className = 'eg-btn eg-btn-view';
      viewBtn.textContent = 'View Prompt';
      viewBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleViewPrompt(asset);
      });

      const createBtn = document.createElement('button');
      createBtn.className = 'eg-btn eg-btn-create';
      createBtn.textContent = 'Create This Style';
      createBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleCreateThisStyle(asset);
      });

      // "Personalize This Demo" — same design as "View Prompt".
      const personalizeBtn = document.createElement('button');
      personalizeBtn.className = 'eg-btn eg-btn-view eg-btn-personalize';
      personalizeBtn.textContent = 'Personalize This Demo';
      personalizeBtn.setAttribute('aria-haspopup', 'dialog');
      personalizeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        handlePersonalizeDemo(asset, { trigger: personalizeBtn });
      });

      actions.appendChild(viewBtn);
      actions.appendChild(personalizeBtn);
      actions.appendChild(createBtn);
      body.appendChild(actions);
      card.appendChild(body);
      grid.appendChild(card);
      cards.push(card);
    });

    moreBtn.hidden = matching.length <= maxCards;
    moreBtn.textContent = expanded ? 'Show less' : `Show all ${matching.length} examples`;
  }

  sortSelect.addEventListener('change', () => {
    currentSort = sortSelect.value;
    renderCards();
  });

  renderCards();

  section.appendChild(grid);
  section.appendChild(moreBtn);
  return section;
}
