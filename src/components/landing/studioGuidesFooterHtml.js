// Studio guides footer markup as a plain string. DOM-free so the browser section
// (sections/StudioGuidesSection.jsx) and the build (scripts/build-studio-guides.mjs,
// which injects it into dist/index.html as <noscript> for crawlers that skip JS) share it.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Only links that go to a real page. /docs and /community stay out: they opened an empty app shell.
// /privacy and /terms are prerendered by scripts/build-studio-guides.mjs from src/data/legalPages.js.
export const FOOTER_LINKS = [
  { href: '/apps', label: 'Explore All Apps' },
  { href: '/studios/', label: 'Studio Feature Guides' },
  // The downloader app itself (hash route; the app is a client-side shell). Its guide is /studios/smartviddownloader/.
  { href: '/#/media-hub', label: 'SmartVidDownloader' },
  { href: '/privacy/', label: 'Privacy Policy' },
  { href: '/terms/', label: 'Terms of Service' },
];

export function studioGuidesFooterInner(index) {
  const total = index.reduce((n, c) => n + c.guides.length, 0);
  const features = index.reduce((n, c) => n + c.guides.reduce((m, g) => m + g.features, 0), 0);
  return `
    <div class="container mx-auto max-w-7xl">
      <h2 id="studio-guides-heading" class="text-sm font-semibold uppercase tracking-[0.16em] text-gray-400 mb-6">
        Studio feature guides <span class="normal-case tracking-normal text-gray-500">(${total} studios, ${features} features)</span>
      </h2>
      <nav aria-label="Studio feature guides" class="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        ${index.map((c) => `
          <div>
            <h3 class="text-sm font-semibold text-white mb-2">${esc(c.title)}</h3>
            <ul class="space-y-1">
              ${c.guides.map((g) => `
                <li><a href="/studios/${esc(g.slug)}/" title="${esc(`${g.name}: ${g.shortDescription}`)}" class="text-sm text-gray-400 hover:text-cyan-400 hover:underline transition-colors">${esc(g.name)}</a></li>`).join('')}
            </ul>
          </div>`).join('')}
      </nav>
      <div class="mt-8">
        <a href="/studios/" class="text-sm text-gray-300 hover:text-cyan-400 hover:underline transition-colors">Browse all studio guides →</a>
      </div>
      <div class="border-t border-white/10 mt-10 pt-8">
        <div class="flex flex-wrap justify-center gap-6 text-sm text-gray-400">
          ${FOOTER_LINKS.map((l) => `<a href="${l.href}" class="hover:text-cyan-400 hover:underline transition-colors duration-200">${esc(l.label)}</a>`).join('')}
        </div>
        <div class="text-xs text-gray-500 mt-4 text-center">© 2026 Smart Video AI Studio.</div>
      </div>
    </div>`;
}

export const STUDIO_GUIDES_FOOTER_ATTRS = 'id="studio-guides" class="py-12 px-4 bg-[#020205] border-t border-white/10" aria-labelledby="studio-guides-heading" data-testid="studio-guides-section"';
