// Personalized video stats: nine sourced figures, each with its own clip.
// Clips live in public/landing-videos/personalized-stats/. Stat 10 (2025 vs 2026 comparison) is held back until its wording is settled.

const STATS = [
  { figure: '+6.5 pts', label: 'click-through lift: AI-personalized video ads vs generic video', source: 'MIT IDE / Harvard field study · 2025' },
  { figure: '+9.4 pts', label: 'click-through lift: personalized video ads vs personalized image ads', source: 'MIT IDE / Harvard field study · 2025' },
  { figure: '93%', label: 'of revenue leaders using video report positive results', source: 'Vidyard, Future of Revenue Report · April 2025' },
  { figure: '86%', label: 'of consumers are interested in personalized video', source: 'Idomoo, State of Video Technology · 2025' },
  { figure: '74%', label: 'of companies measure video ROI with engagement metrics', source: 'Wyzowl, State of Video Marketing (via HubSpot) · 2025' },
  { figure: '84%', label: 'of marketers admit running generic campaigns', source: 'Salesforce, State of Marketing · 2026 edition' },
  { figure: '78%', label: 'need more personalized content than they can produce', source: 'Salesforce, State of Marketing · 2026 edition' },
  { figure: '2.8×', label: 'more likely high performers use customer data for relevant experiences', source: 'Salesforce, State of Marketing · 2026 edition' },
  { figure: '67%', label: 'of non-users plan to start using video in 2026', source: 'Wyzowl, State of Video Marketing · 2026' },
];

export function PersonalizedStatsSection() {
  const section = document.createElement('section');
  section.className = 'py-20 px-4 bg-gradient-to-b from-[#05070b] to-[#020205]';
  section.setAttribute('aria-labelledby', 'personalized-stats-heading');

  const cards = STATS.map((stat, i) => {
    const n = String(i + 1).padStart(2, '0');
    return `
      <figure class="overflow-hidden rounded-2xl border border-cyan-400/20 bg-white/5">
        <video src="/landing-videos/personalized-stats/${n}.mp4" poster="/landing-videos/personalized-stats/${n}.poster.webp" controls playsinline preload="metadata"
               aria-label="${stat.figure} ${stat.label}" class="aspect-video w-full bg-black"></video>
        <figcaption class="p-5">
          <p class="text-3xl font-black text-cyan-400">${stat.figure}</p>
          <p class="mt-2 text-base text-gray-200">${stat.label}</p>
          <p class="mt-3 text-xs text-gray-500">Source: ${stat.source}</p>
        </figcaption>
      </figure>`;
  }).join('');

  section.innerHTML = `
    <div class="container mx-auto max-w-6xl">
      <div class="mx-auto mb-14 max-w-3xl text-center">
        <p class="mb-3 text-sm font-semibold uppercase tracking-widest text-cyan-300">Why personalized video</p>
        <h2 id="personalized-stats-heading" class="text-3xl md:text-5xl font-black text-white">The numbers behind personalized video</h2>
        <p class="mt-5 text-lg text-gray-300">Each clip shows one figure from a published survey or study. The source is printed under every clip.</p>
      </div>
      <div class="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">${cards}</div>
    </div>`;

  return section;
}
