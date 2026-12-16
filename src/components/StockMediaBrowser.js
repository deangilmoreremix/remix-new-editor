/**
 * StockMediaBrowser
 *
 * Unified stock media browser supporting Pexels, Pixabay, and Giphy.
 * Replaces and extends the old PexelsBrowser with a multi-provider UI.
 *
 * Usage:
 *   openStockMediaBrowser({
 *     accept: ['image', 'video', 'gif'],
 *     onSelect: (asset) => { ... },
 *     onCancel: () => { ... },
 *     title: 'Stock Media',
 *     studioName: 'My Studio',
 *   });
 */

import { searchPhotos, searchVideos, getCuratedPhotos, getPopularVideos, getFeaturedCollections, getMyCollections, getCollectionMedia, clearPexelsCache } from '../lib/pexelsApi.js';
import { searchPixabayImages, searchPixabayVideos, getCuratedPixabayImages, getPopularPixabayVideos, clearPixabayCache } from '../lib/pixabayApi.js';
import { searchGiphy, getTrendingGiphy, clearGiphyCache, normalizeGiphyItem } from '../lib/giphyApi.js';
import { searchOpenverseImages, searchWikimediaImages, normalizeOpenMedia } from '../lib/openMediaApi.js';
import { createSafeImage, safeSetText } from '../lib/security.js';
import { showToast } from '../lib/loading.js';

const PROVIDERS = {
  PEXELS: 'pexels',
  PIXABAY: 'pixabay',
  OPENVERSE: 'openverse',
  WIKIMEDIA: 'wikimedia',
  GIPHY: 'giphy',
};

// Openly licensed sources: photos only, a search word is needed (no "popular" list), shown with licence and credit.
const OPEN_PROVIDERS = new Set(['openverse', 'wikimedia']);

const MEDIA_TYPES = {
  IMAGE: 'image',
  VIDEO: 'video',
  GIF: 'gif',
  STICKER: 'sticker',
};

export function openStockMediaBrowser({
  accept = ['image', 'video', 'gif'],
  providers,
  onSelect,
  onCancel,
  onDownload,
  title = 'Stock Media',
  studioName = 'Studio',
}) {
  // Use explicit providers if provided, otherwise auto-detect from accept
  let availableProviders = providers;
  if (!availableProviders) {
    availableProviders = [];
    if (accept.includes('image') || accept.includes('video')) {
      availableProviders.push(PROVIDERS.PEXELS);
      availableProviders.push(PROVIDERS.PIXABAY);
      if (accept.includes('image')) availableProviders.push(PROVIDERS.OPENVERSE, PROVIDERS.WIKIMEDIA);
    }
    if (accept.includes('gif') || accept.includes('sticker')) {
      availableProviders.push(PROVIDERS.GIPHY);
    }
    // If no specific providers determined, default to all
    if (availableProviders.length === 0) {
      availableProviders.push(PROVIDERS.PEXELS, PROVIDERS.PIXABAY, PROVIDERS.GIPHY);
    }
  }

  // Create shimmer style if not exists
  if (!document.getElementById('stock-media-browser-shimmer-style')) {
    const style = document.createElement('style');
    style.id = 'stock-media-browser-shimmer-style';
    style.textContent = `
      @keyframes stockMediaShimmer {
        0% { background-position: -200% 0; }
        100% { background-position: 200% 0; }
      }
      .shimmer-bg {
        background: linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.04) 50%, rgba(255,255,255,0) 100%);
        background-size: 200% 100%;
        animation: stockMediaShimmer 1.5s ease-in-out infinite;
      }
    `;
    document.head.appendChild(style);
  }

  const overlay = document.createElement('div');
  overlay.className = 'fixed inset-0 bg-black/95 z-[200] flex flex-col';
  overlay.setAttribute('data-stock-media-browser', 'true');

  // Header
  const header = document.createElement('div');
  header.className = 'flex items-center justify-between px-4 md:px-8 py-4 border-b border-white/5 shrink-0';
  header.innerHTML = `
    <div>
      <h2 class="text-lg font-black text-white">${title || 'Stock Media'}</h2>
      <p class="text-[10px] text-muted mt-0.5">Select media to use in ${studioName}</p>
    </div>
    <button class="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-secondary hover:text-white transition-all close-btn">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
  `;
  overlay.appendChild(header);

  // Provider tabs + controls
  const controls = document.createElement('div');
  controls.className = 'px-4 md:px-8 py-3 border-b border-white/5 shrink-0';
  controls.innerHTML = `
    <div class="flex items-center gap-2 flex-wrap">
      <div class="provider-tabs flex gap-1 bg-white/5 p-1 rounded-xl${availableProviders.length > 1 ? '' : ' hidden'}">
        ${availableProviders.map(p => `<button class="tab-btn px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all" data-provider="${p}">${p.charAt(0).toUpperCase() + p.slice(1)}</button>`).join('')}
      </div>
      <div class="section-tabs flex gap-1 bg-white/5 p-1 rounded-xl"></div>
      <input type="text" placeholder="Search stock media..." class="ml-auto bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-white text-xs placeholder:text-muted focus:outline-none focus:border-primary/50 transition-colors w-48 md:w-64 search-input" />
      <select class="type-filter-select bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-[10px] focus:outline-none cursor-pointer">
        ${['image', 'video', 'gif', 'sticker'].filter(k => accept.includes(k)).length > 1 ? '<option value="all">All Types</option>' : ''}
        ${accept.includes('image') ? '<option value="image">Photos</option>' : ''}
        ${accept.includes('video') ? '<option value="video">Videos</option>' : ''}
        ${accept.includes('gif') ? '<option value="gif">GIFs</option>' : ''}
        ${accept.includes('sticker') ? '<option value="sticker">Stickers</option>' : ''}
      </select>
    </div>
  `;
  overlay.appendChild(controls);

  // Content area
  const content = document.createElement('div');
  content.className = 'flex-1 overflow-y-auto px-4 md:px-8 py-4';
  overlay.appendChild(content);

  // Footer
  const footer = document.createElement('div');
  footer.className = 'px-4 md:px-8 py-3 border-t border-white/5 shrink-0 flex items-center justify-between';
  footer.innerHTML = `
    <span class="text-[10px] text-muted">Media provided by <a href="https://www.pexels.com" target="_blank" rel="noopener noreferrer" class="text-primary hover:underline">Pexels</a>, <a href="https://pixabay.com" target="_blank" rel="noopener noreferrer" class="text-primary hover:underline">Pixabay</a>, <a href="https://openverse.org" target="_blank" rel="noopener noreferrer" class="text-primary hover:underline">Openverse</a>, <a href="https://commons.wikimedia.org" target="_blank" rel="noopener noreferrer" class="text-primary hover:underline">Wikimedia Commons</a> and <a href="https://giphy.com" target="_blank" rel="noopener noreferrer" class="text-primary hover:underline">Giphy</a>. Openverse and Wikimedia files allow commercial use and changes; some need a credit, shown on each item.</span>
  `;
  overlay.appendChild(footer);

  // State
  let activeProvider = availableProviders[0] || PROVIDERS.PEXELS;
  let requestSeq = 0;      // latest request wins; older responses are dropped
  let searchTimer = null;
  let collectionView = null; // { id, title } while browsing inside a Pexels collection
  let moreOverride = null;
  let activeTab = 'search';
  let searchQuery = '';
  // Start on the only kind the caller accepts, so an image-only picker never lists videos.
  const kinds = ['image', 'video', 'gif', 'sticker'].filter(k => accept.includes(k));
  let filterType = kinds.length === 1 ? kinds[0] : 'all';
  let currentItems = [];
  let currentPage = 1;
  let hasMore = true;
  let isLoading = false;
  const selectedIndex = -1;

  // Provider-specific tab configurations
  const providerTabs = {
    [PROVIDERS.PEXELS]: ['search', 'curated', 'popular', 'collections', 'my-collections'],
    [PROVIDERS.PIXABAY]: ['search', 'curated'],
    [PROVIDERS.OPENVERSE]: ['search'],
    [PROVIDERS.WIKIMEDIA]: ['search'],
    [PROVIDERS.GIPHY]: ['search', 'trending'],
  };

  function getAvailableTabs() {
    return providerTabs[activeProvider] || ['search'];
  }

  function updateTabButtons() {
    const tabs = getAvailableTabs();
    controls.querySelectorAll('.provider-tabs [data-provider]').forEach(btn => {
      const on = btn.getAttribute('data-provider') === activeProvider;
      btn.classList.toggle('btn-secondary-modern', on);
      btn.classList.toggle('text-secondary', !on);
    });
    const tabContainer = controls.querySelector('.section-tabs');
    if (!tabContainer) return;
    tabContainer.innerHTML = tabs.map(tab =>
      `<button class="tab-btn px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all ${activeTab === tab ? 'btn-secondary-modern' : 'text-secondary hover:text-white'}" data-tab="${tab}">${tab.charAt(0).toUpperCase() + tab.slice(1).replace('-', ' ')}</button>`
    ).join('');
  }

  function setLoading(loading, showSkeleton = true) {
    isLoading = loading;
    content.querySelector('.stock-load-more')?.remove();
    if (!loading) return;
    if (showSkeleton) {
      content.innerHTML = '<div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">' + Array(10).fill('<div class="shimmer-bg rounded-xl aspect-video"></div>').join('') + '</div>';
    } else {
      // Loading the next page: keep the grid, add a small footer.
      content.insertAdjacentHTML('beforeend', '<div class="stock-load-more py-6 text-center text-muted text-xs">Loading more…</div>');
    }
  }

  function showError(message) {
    content.innerHTML = `
      <div class="flex flex-col items-center justify-center py-20 text-center">
        <div class="text-red-400 text-4xl mb-4">⚠️</div>
        <p class="text-white text-sm mb-2">Failed to load media</p>
        <p class="text-muted text-xs mb-4 stock-error-msg"></p>
        <button class="retry-btn px-4 py-2 bg-white/5 border border-white/10 rounded-lg text-white text-xs hover:bg-white/10 transition-colors">Retry</button>
      </div>
    `;
    safeSetText(content.querySelector('.stock-error-msg'), message);
    content.querySelector('.retry-btn')?.addEventListener('click', () => loadItems(true));
  }

  /** Interleave two result lists so both kinds show up from the first page. */
  function interleave(a, b) {
    const out = [];
    for (let i = 0; i < Math.max(a.length, b.length); i += 1) { if (a[i]) out.push(a[i]); if (b[i]) out.push(b[i]); }
    return out;
  }

  async function loadItems(reset = false) {
    if (!reset && isLoading) return; // a reset (new search / filter / tab) always supersedes
    if (reset) {
      currentPage = 1;
      hasMore = true;
      currentItems = [];
    }
    if (!hasMore) return;

    const seq = ++requestSeq;
    moreOverride = null;
    setLoading(true, reset);
    try {
      let items = [];
      let total = 0;

      // The video search APIs reject empty queries, so an empty Search tab
      // (the default when the modal opens) shows the curated/trending feed.
      const emptySearch = activeTab === 'search' && !searchQuery.trim();
      const tab = emptySearch ? (activeProvider === PROVIDERS.GIPHY ? 'trending' : 'curated') : activeTab;

      if (OPEN_PROVIDERS.has(activeProvider)) {
        // No "popular" list and no videos here: wait for a search word, and say so rather than showing an empty grid.
        if (!searchQuery.trim()) {
          if (seq !== requestSeq) return;
          setLoading(false); hasMore = false; currentItems = [];
          showError('Type what you are looking for to search ' + (activeProvider === PROVIDERS.OPENVERSE ? 'Openverse' : 'Wikimedia Commons') + '.');
          return;
        }
        if (filterType === 'video') { items = []; total = 0; } else {
          const search = activeProvider === PROVIDERS.OPENVERSE ? searchOpenverseImages : searchWikimediaImages;
          const data = await search({ query: searchQuery, page: currentPage, per_page: 20 });
          items = (data.results || []).map((h) => normalizeOpenMedia(h, activeProvider)).filter(Boolean);
          // Both providers page by number; stop when a page has nothing usable left after the licence filter.
          moreOverride = activeProvider === PROVIDERS.WIKIMEDIA ? !!data.hasMore : (data.pageCount ? currentPage < data.pageCount : items.length > 0);
          total = items.length + (moreOverride ? 1 : 0) + currentItems.length;
        }
      } else if (activeProvider === PROVIDERS.PEXELS) {
        if (tab === 'search') {
          const type = filterType === 'video' ? 'videos' : 'photos';
          if (filterType === 'all') {
            const [v, p] = await Promise.all([
              searchVideos({ query: searchQuery, page: currentPage, per_page: 20 }),
              searchPhotos({ query: searchQuery, page: currentPage, per_page: 20 }),
            ]);
            items = interleave((v.videos || []).map(x => normalizePexelsVideo(x)), (p.photos || []).map(x => normalizePexelsPhoto(x)));
            total = (v.total_results || 0) + (p.total_results || 0);
          } else if (type === 'videos') {
            const data = await searchVideos({ query: searchQuery, page: currentPage, per_page: 20 });
            items = (data.videos || []).map(v => normalizePexelsVideo(v));
            total = data.total_results || 0;
          } else {
            const data = await searchPhotos({ query: searchQuery, page: currentPage, per_page: 20 });
            items = (data.photos || []).map(p => normalizePexelsPhoto(p));
            total = data.total_results || 0;
          }
        } else if (tab === 'curated') {
          if (filterType === 'all') {
            const [v, p] = await Promise.all([
              getPopularVideos({ page: currentPage, per_page: 20 }),
              getCuratedPhotos({ page: currentPage, per_page: 20 }),
            ]);
            items = interleave((v.videos || []).map(x => normalizePexelsVideo(x)), (p.photos || []).map(x => normalizePexelsPhoto(x)));
            total = (v.total_results || 0) + (p.total_results || 0);
          } else if (filterType === 'video') {
            const data = await getPopularVideos({ page: currentPage, per_page: 20 });
            items = (data.videos || []).map(v => normalizePexelsVideo(v));
            total = data.total_results || 0;
          } else {
            const data = await getCuratedPhotos({ page: currentPage, per_page: 20 });
            items = (data.photos || []).map(p => normalizePexelsPhoto(p));
            total = data.total_results || 0;
          }
        } else if (tab === 'popular') {
          const data = await getPopularVideos({ page: currentPage, per_page: 20 });
          items = (data.videos || []).map(v => normalizePexelsVideo(v));
          total = data.total_results || 0;
        } else if (tab === 'collections' || tab === 'my-collections') {
          if (collectionView) {
            // Inside a collection: show its photos/videos (only the kinds the caller accepts).
            // Ask Pexels for only the kind that can be used here, so later pages of a mixed collection are not hidden behind videos.
            const wantsImages = accept.some(k => k === 'image' || k === 'gif') && filterType !== 'video';
            const wantsVideos = accept.includes('video') && filterType !== 'image';
            const kindOnly = wantsImages && !wantsVideos ? 'photos' : wantsVideos && !wantsImages ? 'videos' : undefined;
            const data = await getCollectionMedia(collectionView.id, { type: kindOnly, page: currentPage, per_page: 20 });
            const media = data.media || [];
            items = media
              .map(m => (String(m.type).toLowerCase() === 'video' ? normalizePexelsVideo(m) : normalizePexelsPhoto(m)))
              .filter(i => accept.includes(i.type) && (filterType === 'all' || filterType === i.type));
            total = data.total_results || 0;
            moreOverride = media.length > 0 && currentPage * 20 < total;
          } else {
            const data = tab === 'my-collections'
              ? await getMyCollections({ page: currentPage, per_page: 20 })
              : await getFeaturedCollections({ page: currentPage, per_page: 20 });
            items = (data.collections || []).map(c => ({
              id: `pexels-collection-${c.id}`,
              type: 'collection',
              source: 'pexels',
              provider: 'pexels',
              name: c.title || 'Collection',
              url: '',
              thumbnail: '',
              metadata: { collectionId: c.id, description: c.description, mediaCount: c.media_count },
            }));
            total = data.total_results || 0;
          }
        }
      } else if (activeProvider === PROVIDERS.PIXABAY) {
        if (tab === 'search') {
          if (filterType === 'all') {
            const [v, p] = await Promise.all([
              searchPixabayVideos({ query: searchQuery, page: currentPage, per_page: 20 }),
              searchPixabayImages({ query: searchQuery, page: currentPage, per_page: 20 }),
            ]);
            items = interleave((v.hits || []).map(h => normalizePixabayVideo(h)), (p.hits || []).map(h => normalizePixabayImage(h)));
            total = (v.totalHits || 0) + (p.totalHits || 0);
          } else if (filterType === 'video') {
            const data = await searchPixabayVideos({ query: searchQuery, page: currentPage, per_page: 20 });
            items = (data.hits || []).map(h => normalizePixabayVideo(h));
            total = data.totalHits || 0;
          } else {
            const data = await searchPixabayImages({ query: searchQuery, page: currentPage, per_page: 20 });
            items = (data.hits || []).map(h => normalizePixabayImage(h));
            total = data.totalHits || 0;
          }
        } else if (tab === 'curated') {
          if (filterType === 'all') {
            const [v, p] = await Promise.all([
              getPopularPixabayVideos({ page: currentPage, per_page: 20 }),
              getCuratedPixabayImages({ page: currentPage, per_page: 20 }),
            ]);
            items = interleave((v.hits || []).map(h => normalizePixabayVideo(h)), (p.hits || []).map(h => normalizePixabayImage(h)));
            total = (v.totalHits || 0) + (p.totalHits || 0);
          } else if (filterType === 'video') {
            const data = await getPopularPixabayVideos({ page: currentPage, per_page: 20 });
            items = (data.hits || []).map(h => normalizePixabayVideo(h));
            total = data.totalHits || 0;
          } else {
            const data = await getCuratedPixabayImages({ page: currentPage, per_page: 20 });
            items = (data.hits || []).map(h => normalizePixabayImage(h));
            total = data.totalHits || 0;
          }
        }
      } else if (activeProvider === PROVIDERS.GIPHY) {
        if (tab === 'search') {
          const giphyType = filterType === 'sticker' ? 'stickers' : 'gifs';
          const data = await searchGiphy({ q: searchQuery, type: giphyType, limit: 20, offset: (currentPage - 1) * 20 });
          items = (data.data || []).map(item => normalizeGiphyItem(item, giphyType));
          total = data.pagination?.total_count || 0;
        } else if (tab === 'trending') {
          const giphyType = filterType === 'sticker' ? 'stickers' : 'gifs';
          const data = await getTrendingGiphy({ type: giphyType, limit: 20, offset: (currentPage - 1) * 20 });
          items = (data.data || []).map(item => normalizeGiphyItem(item, giphyType));
          total = data.pagination?.total_count || 0;
        }
      }

      if (seq !== requestSeq) return; // a newer search/tab/filter started while this was loading

      if (reset) {
        currentItems = items;
      } else {
        currentItems = [...currentItems, ...items];
      }
      hasMore = moreOverride !== null ? moreOverride : (items.length > 0 && currentItems.length < total);
      currentPage++;

      setLoading(false);
      renderItems(items, reset);
    } catch (e) {
      if (seq !== requestSeq) return;
      setLoading(false);
      if (reset || !content.querySelector('.stock-media-grid')) {
        showError(e.message);
      } else {
        showToast(`Could not load more: ${e.message}`, 'error'); // keep what is already on screen
      }
    } finally {
      if (seq === requestSeq) isLoading = false;
    }
  }

  function normalizePixabayImage(hit) {
    return {
      id: `pixabay-img-${hit.id}`,
      type: 'image',
      source: 'pixabay',
      provider: 'pixabay',
      name: hit.tags || `Pixabay image ${hit.id}`,
      url: hit.largeImageURL || hit.webformatURL || hit.previewURL,
      thumbnail: hit.previewURL || hit.webformatURL,
      width: hit.imageWidth,
      height: hit.imageHeight,
      // Legacy fields the studios read (same names as Pexels raw objects).
      asset_type: 'image',
      src: {
        original: hit.largeImageURL || hit.webformatURL || hit.previewURL,
        large: hit.largeImageURL || hit.webformatURL || hit.previewURL,
        medium: hit.webformatURL || hit.previewURL,
        small: hit.previewURL || hit.webformatURL,
      },
      photographer: hit.user || '',
      photographer_url: pixabayUserUrl(hit),
      pexelsUrl: hit.pageURL || '',
      metadata: {
        tags: hit.tags,
        user: hit.user,
        pixabayId: hit.id,
      },
    };
  }

  function normalizePixabayVideo(hit) {
    const videos = hit.videos || {};
    const pick = (size) => videos[size]?.url || null;
    const url = pick('medium') || pick('small') || pick('tiny') || pick('large');
    return {
      id: `pixabay-vid-${hit.id}`,
      type: 'video',
      source: 'pixabay',
      provider: 'pixabay',
      name: (Array.isArray(hit.tags) ? hit.tags[0] : hit.tags?.split(',')[0]) || `Pixabay video ${hit.id}`,
      url,
      // Current Pixabay API returns per-size thumbnails; picture_id is the legacy Vimeo form.
      thumbnail: videos.medium?.thumbnail || videos.small?.thumbnail || videos.tiny?.thumbnail || videos.large?.thumbnail
        || (hit.picture_id ? `https://i.vimeocdn.com/video/${hit.picture_id}_640x360.jpg` : null),
      duration: hit.duration,
      width: hit.videos?.medium?.width,
      height: hit.videos?.medium?.height,
      asset_type: 'video',
      video_files: url ? [{ link: url, quality: 'hd', width: hit.videos?.medium?.width || hit.videos?.small?.width, file_type: 'video/mp4' }] : [],
      user: { name: hit.user || '', url: pixabayUserUrl(hit) },
      photographer: hit.user || '',
      photographer_url: pixabayUserUrl(hit),
      pexelsUrl: hit.pageURL || '',
      metadata: {
        tags: hit.tags,
        user: hit.user,
        pixabayId: hit.id,
      },
    };
  }

  function renderItems(items, reset = false) {
    if (!reset) {
      // Append mode
      const grid = content.querySelector('.stock-media-grid');
      if (!grid) return;
      items.forEach(item => {
        const el = createMediaItem(item);
        grid.appendChild(el);
      });
      return;
    }

    // Reset mode
    if (items.length === 0 && collectionView) {
      collectionView = null; // nothing usable inside this collection — go back to the list
      showToast('That collection has nothing you can use here', 'info');
      loadItems(true);
      return;
    }
    if (items.length === 0) {
      content.innerHTML = `
        <div class="flex flex-col items-center justify-center py-20 text-center">
          <div class="text-muted text-4xl mb-4">🔍</div>
          <p class="text-white text-sm mb-2">No results found</p>
          <p class="text-muted text-xs">Try a different search term or provider</p>
        </div>
      `;
      return;
    }

    content.innerHTML = `${collectionView ? '<div class="mb-3 flex items-center gap-3"><button type="button" class="collection-back px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-white text-[10px] font-bold hover:bg-white/10">← Collections</button><span class="collection-title text-white text-xs font-medium"></span></div>' : ''}<div class="stock-media-grid grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4"></div>`;
    if (collectionView) {
      safeSetText(content.querySelector('.collection-title'), collectionView.title || '');
      content.querySelector('.collection-back')?.addEventListener('click', () => { collectionView = null; loadItems(true); });
    }
    const grid = content.querySelector('.stock-media-grid');
    items.forEach(item => {
      const el = createMediaItem(item);
      grid.appendChild(el);
    });
  }

  // Hand the pick to the studio, then close the modal (once).
  function selectItem(item) {
    if (!overlay.isConnected) return;
    clearTimeout(searchTimer);
    overlay.remove();
    if (onSelect) onSelect(item);
  }

  function createMediaItem(item) {
    const el = document.createElement('div');
    el.className = 'stock-media-item group relative rounded-xl overflow-hidden bg-white/5 border border-white/5 hover:border-primary/30 cursor-pointer transition-all';
    el.setAttribute('data-media-id', item.id);
    el.setAttribute('data-provider', item.provider || item.source);
    el.setAttribute('data-type', item.type);

    if (item.type === 'collection') {
      // A collection is a folder, not a pick: clicking it opens its contents.
      el.innerHTML = `
        <div class="aspect-video flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-white/10 to-transparent p-3 text-center">
          <span class="text-2xl">🗂️</span>
          <span class="coll-count text-muted text-[10px]"></span>
        </div>
        <div class="p-2"><p class="item-name text-white text-[10px] font-medium truncate"></p></div>`;
      safeSetText(el.querySelector('.item-name'), item.name || '');
      const n = item.metadata?.mediaCount;
      safeSetText(el.querySelector('.coll-count'), n ? `${n} items` : 'Collection');
      el.addEventListener('click', () => {
        collectionView = { id: item.metadata.collectionId, title: item.name };
        loadItems(true);
      });
      return el;
    }

    const isVideo = item.type === 'video';
    const isGif = item.type === 'gif' || item.type === 'sticker';

    el.innerHTML = `
      <div class="aspect-video relative overflow-hidden bg-black/20">
        ${isVideo ? '<div class="absolute inset-0 flex items-center justify-center"><div class="w-10 h-10 rounded-full bg-black/60 flex items-center justify-center"><svg width="16" height="16" viewBox="0 0 24 24" fill="white"><polygon points="5 3 19 12 5 21 5 3"/></svg></div></div>' : ''}
        ${isGif ? '<div class="absolute top-2 right-2 px-2 py-0.5 bg-black/60 rounded text-[8px] font-bold text-white">GIF</div>' : ''}
        <div class="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
          <button class="select-btn px-3 py-1.5 bg-primary text-black text-[10px] font-bold rounded-lg hover:opacity-80 transition-opacity">Select</button>
          ${onDownload ? `<button class="download-btn px-3 py-1.5 bg-white/10 text-white text-[10px] font-bold rounded-lg hover:bg-white/20 transition-opacity">Download</button>` : ''}
        </div>
      </div>
      <div class="p-2">
        <p class="item-name text-white text-[10px] font-medium truncate"></p>
        <p class="item-meta text-muted text-[8px] mt-0.5 capitalize"></p>
      </div>
    `;
    // Untrusted API text goes in via textContent; the thumbnail is a DOM node, not markup.
    safeSetText(el.querySelector('.item-name'), item.name || '');
    safeSetText(el.querySelector('.item-meta'), `${item.provider || item.source} · ${item.type}${item.license?.label ? ` · ${item.license.label}${item.license.attributionRequired ? ' · credit needed' : ''}` : ''}`);
    el.querySelector('.aspect-video')?.prepend(
      createSafeImage(item.thumbnail || item.url, item.name || 'Stock media', 'w-full h-full object-cover')
    );

    el.querySelector('.select-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      selectItem(item);
    });

    el.querySelector('.download-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onDownload) onDownload(item, item.url);
    });

    el.addEventListener('click', () => selectItem(item));

    return el;
  }

  // Event listeners
  header.querySelector('.close-btn').addEventListener('click', () => {
    clearTimeout(searchTimer);
    overlay.remove();
    if (onCancel) onCancel();
  });

  // Run the current search box text: back to the feed when empty, otherwise search.
  function applySearch() {
    clearTimeout(searchTimer);
    collectionView = null;
    if (searchQuery.trim()) activeTab = 'search';
    else if (activeTab !== 'search') return; // typing nothing on another tab leaves it alone
    updateTabButtons();
    loadItems(true);
  }

  // Debounced so fast typing sends one request, for what was actually typed.
  controls.querySelector('.search-input').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applySearch, 300);
  });
  controls.querySelector('.search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') applySearch();
  });
  controls.querySelector('.type-filter-select')?.addEventListener('change', (e) => {
    filterType = e.target.value;
    loadItems(true);
  });

  controls.addEventListener('click', (e) => {
    const providerBtn = e.target.closest('[data-provider]');
    if (providerBtn) {
      activeProvider = providerBtn.getAttribute('data-provider');
      collectionView = null;
      clearTimeout(searchTimer);
      activeTab = getAvailableTabs()[0] || 'search';
      searchQuery = '';
      controls.querySelector('.search-input').value = '';
      updateTabButtons();
      loadItems(true);
      return;
    }

    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) {
      activeTab = tabBtn.getAttribute('data-tab');
      collectionView = null;
      updateTabButtons();
      loadItems(true);
    }
  });

  // Infinite scroll
  content.addEventListener('scroll', () => {
    if (isLoading || !hasMore) return;
    const scrollBottom = content.scrollHeight - content.scrollTop - content.clientHeight;
    if (scrollBottom < 200) {
      loadItems(false);
    }
  });

  // Keyboard navigation
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      clearTimeout(searchTimer);
      overlay.remove();
      if (onCancel) onCancel();
    }
  });

  // Initial load
  updateTabButtons();
  overlay.addEventListener('transitionend', () => {
    loadItems(true);
  }, { once: true });

  // Fallback: load after a tick
  setTimeout(() => loadItems(true), 50);

  document.body.appendChild(overlay);
}

/** Link to a Pixabay contributor's profile. */
function pixabayUserUrl(hit) {
  return hit?.user && hit?.user_id ? `https://pixabay.com/users/${encodeURIComponent(hit.user)}-${hit.user_id}/` : 'https://pixabay.com';
}

/**
 * Choose the Pexels video file a studio should use as a source: the widest
 * mp4 up to 1920px (HD), otherwise the smallest one above it. The studios
 * read `video_files[0]`, so this file is also put first.
 */
function orderPexelsVideoFiles(files) {
  const usable = (files || []).filter(f => f && f.link);
  const mp4 = usable.filter(f => !f.file_type || f.file_type === 'video/mp4');
  const list = mp4.length ? mp4 : usable;
  const hd = list.filter(f => (f.width || 0) <= 1920).sort((a, b) => (b.width || 0) - (a.width || 0));
  const above = list.filter(f => (f.width || 0) > 1920).sort((a, b) => (a.width || 0) - (b.width || 0));
  return [...hd, ...above];
}

/**
 * Normalize a Pexels photo to the standard SmartVideo asset shape. It also
 * keeps the raw Pexels fields (`src`, `photographer`, ...) that the studios'
 * pick handlers read, so every studio gets a right-sized image.
 */
export function normalizePexelsPhoto(photo) {
  return {
    id: `pexels-img-${photo.id}`,
    type: 'image',
    asset_type: 'image',
    source: 'pexels',
    provider: 'pexels',
    name: photo.alt || `Pexels photo ${photo.id}`,
    url: photo.src?.original || photo.src?.large || photo.src?.medium || '',
    thumbnail: photo.src?.medium || photo.src?.small || photo.src?.tiny || '',
    width: photo.width,
    height: photo.height,
    src: photo.src || {},
    photographer: photo.photographer || '',
    photographer_url: photo.photographer_url || 'https://www.pexels.com',
    pexelsUrl: photo.url || '',
    metadata: {
      pexelsId: photo.id,
      photographer: photo.photographer,
      photographerUrl: photo.photographer_url,
      avgColor: photo.avg_color,
    },
  };
}

/** Normalize a Pexels video (see normalizePexelsPhoto for the legacy fields). */
export function normalizePexelsVideo(video) {
  const files = orderPexelsVideoFiles(video.video_files);
  const best = files[0];
  return {
    id: `pexels-vid-${video.id}`,
    type: 'video',
    asset_type: 'video',
    source: 'pexels',
    provider: 'pexels',
    name: video.user?.name || `Pexels video ${video.id}`,
    url: best?.link || '',
    thumbnail: video.image || '',
    width: best?.width || video.width,
    height: best?.height || video.height,
    duration: video.duration,
    video_files: files,
    user: video.user || {},
    photographer: video.user?.name || '',
    photographer_url: video.user?.url || 'https://www.pexels.com',
    pexelsUrl: video.url || '',
    metadata: {
      pexelsId: video.id,
      userId: video.user?.id,
      userName: video.user?.name,
      userUrl: video.user?.url,
    },
  };
}

/**
 * Clear all stock media caches.
 */
export function clearAllStockMediaCaches() {
  clearPexelsCache();
  clearPixabayCache();
  clearGiphyCache();
}

export { PROVIDERS, MEDIA_TYPES };

export default {
  openStockMediaBrowser,
  PROVIDERS,
  MEDIA_TYPES,
  normalizePexelsPhoto,
  normalizePexelsVideo,
  clearAllStockMediaCaches,
};
