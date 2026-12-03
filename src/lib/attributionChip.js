/**
 * Attribution Chip
 *
 * Renders a small attribution badge for Pexels media.
 * Use in studios to show "Photo by <name> on Pexels" with links.
 */

export function renderAttributionChip(asset, container) {
  if (!container) return null;

  const chip = document.createElement('div');
  chip.className = 'flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] text-white/80';

  const icon = document.createElement('span');
  icon.textContent = '📷';
  chip.appendChild(icon);

  // Accepts both raw Pexels API objects and assets normalized by StockMediaBrowser.
  const meta = asset.metadata || {};
  const provider = (asset.provider || asset.source || 'pexels').toLowerCase() === 'pixabay' ? 'pixabay' : 'pexels';
  const site = provider === 'pixabay'
    ? { name: 'Pixabay', url: 'https://pixabay.com' }
    : { name: 'Pexels', url: 'https://www.pexels.com' };
  const safeHref = (u, fallback) => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : fallback);

  const photographer = asset.photographer || meta.photographer || meta.user || meta.userName || (asset.user && asset.user.name) || '';
  if (photographer) {
    const photographerUrl = asset.photographer_url || meta.photographerUrl || meta.userUrl || (asset.user && asset.user.url);
    const link = document.createElement('a');
    link.href = safeHref(photographerUrl, site.url);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = 'text-primary hover:underline font-medium';
    link.textContent = photographer;
    chip.appendChild(link);
  }

  const onSite = document.createElement('span');
  onSite.className = 'text-muted';
  onSite.textContent = 'on';
  chip.appendChild(onSite);

  const siteLink = document.createElement('a');
  siteLink.href = site.url;
  siteLink.target = '_blank';
  siteLink.rel = 'noopener noreferrer';
  siteLink.className = 'text-primary hover:underline font-medium';
  siteLink.textContent = site.name;
  chip.appendChild(siteLink);

  container.appendChild(chip);
  return chip;
}
