// "Pick your outcome" section markup as a plain string. DOM-free so the browser section
// (sections/StudioGoalsSection.jsx) and the build (scripts/build-studio-guides.mjs, which
// injects it into dist/index.html as <noscript> for crawlers that skip JS) share it.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const STUDIO_GOALS_ATTRS = 'id="studio-goals" class="py-20 px-4 bg-gradient-to-b from-[#05070b] to-[#020205]" aria-labelledby="studio-goals-heading" data-testid="studio-goals-section"';

export function studioGoalsInner(index, goals, tours = {}) {
  const bySlug = new Map(index.flatMap((c) => c.guides).map((g) => [g.slug, g]));
  const total = bySlug.size;
  const features = [...bySlug.values()].reduce((n, g) => n + g.features, 0);
  return `
    <div class="container mx-auto max-w-7xl">
      <div class="text-center mb-12">
        <span class="inline-block text-xs font-semibold uppercase tracking-[0.16em] text-cyan-400 border border-cyan-400/30 bg-cyan-400/[0.08] rounded-full px-4 py-1.5 mb-5">Studio guides</span>
        <h2 id="studio-goals-heading" class="text-3xl md:text-4xl lg:text-5xl font-black text-white mb-4">
          Pick your outcome. <span class="text-cyan-400 italic">We'll show you the studio.</span>
        </h2>
        <p class="text-lg text-gray-300 max-w-3xl mx-auto">${total} studios and ${features} features, each with a full guide: what it does, how to use it, inputs, outputs and limits.</p>
      </div>
      <div class="grid gap-6 lg:grid-cols-2">
        ${goals.map((goal) => `
          <div class="rounded-2xl border border-white/10 bg-gradient-to-br from-white/5 to-white/[0.02] p-6">
            <h3 class="text-xl font-bold text-white">${esc(goal.title)}</h3>
            <p class="text-sm text-gray-400 mt-1 mb-5">${esc(goal.promise)}</p>
            <ul class="grid grid-cols-2 gap-2 sm:gap-3">
              ${goal.slugs.map((slug) => bySlug.get(slug)).filter(Boolean).map((g) => `
                <li><a href="/studios/${esc(g.slug)}/" class="group block h-full rounded-xl border border-white/10 bg-white/5 overflow-hidden hover:border-cyan-400/50 hover:bg-cyan-400/5 transition-colors">
                  <span class="relative block">
                    <img src="${esc(g.thumbnail)}" alt="${esc(g.name)} screenshot" width="1440" height="900" loading="lazy" decoding="async" class="aspect-[16/10] w-full object-cover object-top bg-black/40">
                    ${tours[g.slug] ? `<span class="absolute left-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-black/80 border border-cyan-400/40 px-2.5 py-1 text-xs font-semibold text-cyan-200"><span aria-hidden="true">▶</span> Watch tour · ${Math.floor(tours[g.slug].seconds / 60)}:${String(tours[g.slug].seconds % 60).padStart(2, '0')}</span>` : ''}
                  </span>
                  <span class="block p-2 sm:p-3">
                    <span class="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2"><span class="font-semibold text-white group-hover:text-cyan-300">${esc(g.name)}</span><span class="text-xs text-gray-500 whitespace-nowrap">${g.features} features</span></span>
                    <span class="block text-xs text-gray-400 mt-1 leading-snug line-clamp-3 sm:line-clamp-none">${esc(g.shortDescription)}</span>
                  </span>
                </a></li>`).join('')}
            </ul>
          </div>`).join('')}
      </div>
      <div class="text-center mt-10">
        <a href="/studios/" class="inline-flex items-center gap-2 px-8 py-4 bg-gradient-to-r from-cyan-400 to-cyan-300 text-[#020205] font-bold rounded-lg hover:from-cyan-300 hover:to-cyan-200 transition-colors shadow-2xl shadow-cyan-400/30">Browse all ${total} studio guides →</a>
      </div>
    </div>`;
}
