// Customer results, original posts and outside case studies (same data shape as go.smartvid.app).
// Only add a person to customerProof.json once they have agreed to it; empty groups are not rendered.
import PROOF from '../../../data/customerProof.json';

// Same tinted gradient cards as the agency section.
const TINTS = [
  'from-cyan-400/10 to-emerald-400/10 border-cyan-400/30 hover:shadow-cyan-400/10',
  'from-emerald-400/10 to-purple-400/10 border-emerald-400/30 hover:shadow-emerald-400/10',
  'from-purple-400/10 to-pink-400/10 border-purple-400/30 hover:shadow-purple-400/10',
];
const FIGURES = ['text-cyan-400', 'text-emerald-400', 'text-purple-400'];
const PLAY = '<svg viewBox="0 0 24 24" class="h-4 w-4" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';

const byline = (s) => [s.product, s.year].filter(Boolean).join(', ');
const watch = (s) => `Watch ${s.name.split(' ')[0]}&rsquo;s video`;

function videoStory(s) {
  return `
    <figure class="flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#171b24] to-[#0a0b0f] shadow-2xl transition-all duration-300 hover:border-cyan-400/50 hover:shadow-cyan-400/10">
      <div class="relative aspect-[16/10] overflow-hidden bg-cyan-400/10">
        <img src="${s.photo}" alt="" loading="lazy" class="absolute inset-y-0 right-0 h-full w-3/5 object-cover object-[50%_20%]" style="-webkit-mask-image:linear-gradient(90deg,transparent,#000 45%);mask-image:linear-gradient(90deg,transparent,#000 45%)">
        <div class="absolute inset-0 bg-gradient-to-t from-[#12151d] via-[#12151d]/0 to-transparent"></div>
        <p class="absolute bottom-3 left-7 max-w-[62%] text-4xl md:text-5xl font-black leading-[1.05] text-cyan-400">${s.result}</p>
      </div>
      <div class="flex flex-1 flex-col p-7 pt-4">
        <p class="text-gray-300">${s.detail}</p>
        <blockquote class="mt-4 text-lg font-semibold leading-8 text-white">&ldquo;${s.quote}&rdquo;</blockquote>
        <figcaption class="mt-auto flex flex-wrap items-center justify-between gap-4 pt-6">
          <span><span class="block font-bold text-white">${s.name}</span><span class="block text-sm text-gray-400">${byline(s)}</span></span>
          ${s.video ? `<a href="${s.video}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 rounded-xl border border-lime-400/70 px-5 py-3 text-sm font-bold text-lime-300 transition-colors hover:bg-lime-400/10">${PLAY}${watch(s)}</a>` : ''}
        </figcaption>
      </div>
    </figure>`;
}

function textStory(s, i) {
  return `
    <figure class="flex h-full flex-col rounded-xl border bg-gradient-to-r ${TINTS[i % 3]} p-6 transition-all duration-300 hover:shadow-lg">
      <p class="text-3xl font-black leading-tight ${FIGURES[i % 3]}">${s.result}</p>
      <p class="mt-3 text-gray-300">${s.detail}</p>
      <blockquote class="mt-4 text-white">&ldquo;${s.quote}&rdquo;</blockquote>
      <figcaption class="mt-auto pt-6">
        <span class="block font-bold text-white">${s.name}</span>
        <span class="block text-sm text-gray-400">${byline(s)}</span>
        ${s.video ? `<a href="${s.video}" target="_blank" rel="noopener noreferrer" class="mt-3 inline-block text-sm font-semibold text-lime-300 underline-offset-4 hover:underline">${watch(s)} →</a>` : ''}
      </figcaption>
    </figure>`;
}

// Bars drawn like the agency dashboard's progress bars.
function caseStudy(c) {
  const max = Math.max(...c.bars.map((b) => b.value));
  return `
    <article class="rounded-2xl border border-white/10 bg-gradient-to-br from-[#171b24] to-[#0a0b0f] p-8">
      <p class="text-5xl font-black text-cyan-400">${c.result}</p>
      <p class="mt-3 text-gray-300">${c.label}</p>
      <dl class="mt-6 space-y-4">${c.bars.map((b, i) => `
        <div class="rounded-lg bg-white/5 p-4">
          <div class="mb-2 flex justify-between text-sm"><dt class="font-medium text-white">${b.name}</dt><dd class="font-bold ${i === 0 ? 'text-cyan-400' : 'text-gray-300'}">${b.value}%</dd></div>
          <div class="h-2 w-full rounded-full bg-white/10" aria-hidden="true"><div class="h-2 rounded-full ${i === 0 ? 'bg-cyan-400' : 'bg-gray-500'}" style="width: ${(b.value / max) * 100}%"></div></div>
        </div>`).join('')}
      </dl>
      <p class="mt-6 text-sm text-gray-400">${c.company}, ${c.year}. Click-through rate.
        <a href="${c.url}" target="_blank" rel="noopener noreferrer" class="font-semibold text-cyan-300 underline underline-offset-4 hover:text-cyan-200">Source: ${c.source}</a></p>
    </article>`;
}

export function CustomerProofSection({ proof = PROOF } = {}) {
  const { stories, posts, caseStudies } = proof;
  const hasCustomers = stories.length > 0 || posts.length > 0;
  const videos = stories.filter((s) => s.photo);
  const texts = stories.filter((s) => !s.photo);
  const section = document.createElement('section');
  section.id = 'proof';
  section.className = 'py-20 px-4 bg-gradient-to-b from-[#020205] to-[#05070b]';
  section.setAttribute('aria-labelledby', 'proof-heading');

  section.innerHTML = `
    <div class="container mx-auto max-w-6xl">
      <div class="text-center mb-16">
        <h2 id="proof-heading" class="text-3xl md:text-4xl lg:text-5xl font-black text-white mb-6">
          ${hasCustomers
            ? 'They Sold Personalized Video. <span class="text-cyan-400 italic">Clients Paid.</span>'
            : 'What Personalized Video Did In <span class="text-cyan-400 italic">Real Campaigns</span>'}
        </h2>
        ${hasCustomers ? '<p class="text-xl text-gray-300 max-w-4xl mx-auto">These customers used our earlier products, VideoRemix and SmartVideo. Each story shows the product they used.</p>' : ''}
      </div>
      ${videos.length ? `<div class="grid gap-8 md:grid-cols-2">${videos.map(videoStory).join('')}</div>` : ''}
      ${texts.length ? `<div class="mt-8 grid gap-6 md:grid-cols-3">${texts.map(textStory).join('')}</div>` : ''}
      ${posts.length ? `
        <h3 class="mt-20 text-center text-2xl md:text-3xl font-black text-white">Straight From Our <span class="text-cyan-400 italic">Customer Group</span></h3>
        <ul class="mt-8 gap-6 sm:columns-2 lg:columns-3">${posts.map((p) => `
          <li class="mb-6 break-inside-avoid overflow-hidden rounded-xl border border-white/10 bg-[#242526] transition-colors duration-300 hover:border-cyan-400/50"><img src="${p.image}" width="${p.width}" height="${p.height}" alt="${p.alt}" loading="lazy" class="h-auto w-full"></li>`).join('')}
        </ul>` : ''}
      ${hasCustomers ? `
        <p class="mx-auto mt-8 max-w-3xl text-center text-sm leading-6 text-gray-400">Results are what each customer reported at the time. They are not typical, and we do not promise you will earn the same.</p>
        <h3 class="mt-20 mb-8 text-center text-2xl md:text-3xl font-black text-white">Why Clients Say Yes To <span class="text-cyan-400 italic">Personalized Video</span></h3>` : ''}
      <div class="grid gap-8 md:grid-cols-2">${caseStudies.map(caseStudy).join('')}</div>
      <p class="mt-6 text-center text-sm text-gray-400">These companies are not SmartVideo customers.</p>
    </div>`;

  return section;
}
