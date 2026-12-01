// Studio Guides footer: crawlable links to every /studios/<slug> feature guide.
// Data is the small generated index (scripts/build-studio-guides.mjs --index-only),
// not the full guide content, so this stays light on the landing page.
import GUIDE_INDEX from '../../../data/studioGuideIndex.json';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function StudioGuidesSection() {
  const total = GUIDE_INDEX.reduce((n, c) => n + c.guides.length, 0);
  const features = GUIDE_INDEX.reduce((n, c) => n + c.guides.reduce((m, g) => m + g.features, 0), 0);

  // Footer link directory (not a landing-page section): plain links, no cards.
  const section = document.createElement('footer');
  section.className = 'py-12 px-4 bg-app-bg border-t border-white/10';
  section.id = 'studio-guides';
  section.setAttribute('aria-labelledby', 'studio-guides-heading');
  section.setAttribute('data-testid', 'studio-guides-section');

  section.innerHTML = `
    <div class="container mx-auto max-w-7xl">
      <h2 id="studio-guides-heading" class="text-sm font-semibold uppercase tracking-[0.16em] text-gray-400 mb-6">
        Studio feature guides <span class="normal-case tracking-normal text-gray-500">(${total} studios, ${features} features)</span>
      </h2>
      <nav aria-label="Studio feature guides" class="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        ${GUIDE_INDEX.map((c) => `
          <div>
            <h3 class="text-sm font-semibold text-white mb-2">${esc(c.title)}</h3>
            <ul class="space-y-1">
              ${c.guides.map((g) => `
                <li><a href="/studios/${esc(g.slug)}/" class="text-sm text-gray-400 hover:text-primary hover:underline transition-colors">${esc(g.name)}</a></li>`).join('')}
            </ul>
          </div>`).join('')}
      </nav>
      <div class="mt-8">
        <a href="/studios/" class="text-sm text-gray-300 hover:text-primary hover:underline transition-colors">Browse all studio guides →</a>
      </div>
    </div>`;
  return section;
}

export default StudioGuidesSection;
