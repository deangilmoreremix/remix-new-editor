// "Pick your outcome" section markup as a plain string. DOM-free so the browser section
// (sections/StudioGoalsSection.jsx) and the build (scripts/build-studio-guides.mjs, which
// injects it into dist/index.html as <noscript> for crawlers that skip JS) share it.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * How you get there, what you need, what you get and what it won't do for one outcome.
 * Shared by the landing section below and the /outcomes page (renderGuide.js), which pass
 * their own heading tag and class names. Text comes from studioGoals.js only.
 */
export function outcomeDetailsHtml(goal, bySlug, c, tours = {}) {
  // A step gets a watch button only when its studio has a recorded tour (the guide page's #tour).
  const watch = (slug) => {
    const sec = tours[slug]?.seconds;
    if (!sec) return '';
    const length = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    return ` <a href="/studios/${esc(encodeURIComponent(slug))}/#tour"${attr(c.watch)} data-watch aria-label="Watch the ${esc(bySlug.get(slug).name)} tour, ${length}">▶ Watch · ${length}</a>`;
  };
  const h = (title) => `<${c.tag}${attr(c.heading)}>${title}</${c.tag}>`;
  const card = (title, items, extra) => `<div${attr(extra ? `${c.card} ${extra}`.trim() : c.card)}>${h(title)}<ul${attr(c.list)}>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
  const steps = goal.steps.filter((s) => bySlug.has(s.slug))
    .map((s) => `<li><a href="/studios/${esc(encodeURIComponent(s.slug))}/"${attr(c.link)}>${esc(bySlug.get(s.slug).name)}</a>: ${esc(s.text)}${watch(s.slug)}</li>`).join('');
  return `${h('How you get there')}<ol${attr(c.steps)}>${steps}</ol>
    <div${attr(c.facts)}>${card('What you need', goal.need)}${card('What you walk away with', goal.get)}${card("What it won't do", goal.limits, c.limits)}</div>`;
}
const attr = (cls) => (cls ? ` class="${cls}"` : '');

const LANDING_DETAILS = {
  tag: 'h4',
  heading: 'text-sm font-semibold text-white mt-4 mb-2',
  steps: 'list-decimal pl-5 space-y-2 text-sm leading-relaxed text-gray-300 marker:text-cyan-400',
  link: 'font-semibold text-cyan-300 underline underline-offset-2 hover:text-cyan-200',
  watch: 'ml-1 inline-flex whitespace-nowrap rounded-full border border-cyan-400/40 px-2.5 py-0.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/10',
  list: 'list-disc pl-5 space-y-1 text-sm leading-relaxed text-gray-300',
  facts: '',
  card: '',
  limits: 'mt-4 rounded-xl border border-amber-400/25 bg-amber-400/[0.05] px-3 pb-3',
};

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
      <div class="grid gap-6 lg:grid-cols-2 lg:items-start">
        ${goals.map((goal) => `
          <div class="min-w-0 break-words rounded-2xl border border-white/10 bg-gradient-to-br from-white/5 to-white/[0.02] p-4 sm:p-6">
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
            <details class="group/more mt-4 rounded-xl border border-white/10 bg-black/20">
              <summary class="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-cyan-300 hover:text-cyan-200 [&::-webkit-details-marker]:hidden">
                <span>How you get there, what you need and limits</span><span aria-hidden="true" class="text-lg leading-none transition-transform group-open/more:rotate-45">+</span>
              </summary>
              <div class="border-t border-white/10 px-4 pb-4">
                ${outcomeDetailsHtml(goal, bySlug, LANDING_DETAILS, tours)}
                <p class="mt-4 text-sm"><a href="/outcomes/#${esc(goal.id)}" class="${LANDING_DETAILS.link}">See this outcome on the Outcomes page →</a></p>
              </div>
            </details>
          </div>`).join('')}
      </div>
      <div class="flex flex-wrap items-center justify-center gap-4 mt-10">
        <a href="/outcomes/" class="inline-flex items-center gap-2 px-8 py-4 border border-cyan-400/40 text-cyan-200 font-bold rounded-lg hover:bg-cyan-400/10 transition-colors">See all outcomes →</a>
        <a href="/studios/" class="inline-flex items-center gap-2 px-8 py-4 bg-gradient-to-r from-cyan-400 to-cyan-300 text-[#020205] font-bold rounded-lg hover:from-cyan-300 hover:to-cyan-200 transition-colors shadow-2xl shadow-cyan-400/30">Browse all ${total} studio guides →</a>
      </div>
    </div>`;
}
