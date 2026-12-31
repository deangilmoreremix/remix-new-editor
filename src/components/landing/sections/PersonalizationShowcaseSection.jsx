// Personalization showcase: the hero film, one film per group of features, and a short recording of every feature.
// Data and files come from scripts/personalization-showcase (npm-free: see its README). A video only downloads
// when its play button is clicked, and a group's feature posters only load once that group is opened.
import SHOWCASE from '../../../data/personalizationShowcase.json';
import { createDemoPlayer, formatDuration } from '../common/demoPlayer.js';

const BASE = '/personalization-showcase';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const count = SHOWCASE.groups.reduce((n, g) => n + g.features.length, 0);

export function PersonalizationShowcaseSection() {
  const section = document.createElement('section');
  section.id = 'personalization-showcase';
  section.className = 'relative py-20 px-4 bg-[#020205]';
  section.setAttribute('aria-labelledby', 'personalization-showcase-heading');
  section.setAttribute('data-testid', 'personalization-showcase-section');
  section.innerHTML = `
    <div class="container mx-auto max-w-6xl">
      <div class="text-center mb-10">
        <span class="inline-block text-xs font-semibold uppercase tracking-[0.16em] text-cyan-400 border border-cyan-400/30 bg-cyan-400/[0.08] rounded-full px-4 py-1.5 mb-5">The personalization window</span>
        <h2 id="personalization-showcase-heading" class="text-3xl md:text-4xl lg:text-5xl font-black text-white mb-4">
          Any video, made for <span class="text-cyan-400 italic">one business.</span>
        </h2>
        <p class="text-lg text-gray-300 max-w-3xl mx-auto">
          Watch the film, then see ${count} features at work. Every feature clip is a real recording of the app, using a sample business.
        </p>
      </div>
      <div class="max-w-4xl mx-auto">
        <div data-ps-stage></div>
        <div class="mt-4" aria-live="polite">
          <h3 data-ps-name class="text-xl font-bold text-white"></h3>
          <p data-ps-desc class="text-sm text-gray-400 mt-1"></p>
        </div>
      </div>
      <div class="mt-10 flex flex-wrap justify-center gap-2" role="group" aria-label="Feature groups" data-ps-groups>
        ${SHOWCASE.groups.map((g) => `<button type="button" data-ps-group="${esc(g.key)}" aria-pressed="false" class="min-h-[44px] rounded-full border border-white/15 px-4 text-sm font-semibold text-gray-200 hover:border-cyan-400/60 aria-pressed:ring-2 aria-pressed:ring-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">${esc(g.title)}</button>`).join('')}
      </div>
      <ul class="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" data-ps-picker></ul>
    </div>`;

  const $ = (s) => section.querySelector(s);
  const picker = $('[data-ps-picker]');
  let current = null;

  const show = ({ title, summary, seconds, file }, play) => {
    current?.stop();
    current = createDemoPlayer({
      label: title,
      poster: `${BASE}/${file}.webp`,
      src: `${BASE}/${file}.mp4`,
      className: 'rounded-2xl border border-white/10 shadow-2xl shadow-cyan-400/10',
    });
    $('[data-ps-stage]').replaceChildren(current);
    $('[data-ps-name]').textContent = `${title} · ${formatDuration(seconds)}`;
    $('[data-ps-desc]').textContent = summary;
    if (play) current.querySelector('button')?.click();
  };

  const openGroup = (key) => {
    const group = SHOWCASE.groups.find((g) => g.key === key);
    section.querySelectorAll('[data-ps-group]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.psGroup === key)));
    const items = [
      { ...group, title: `${group.title}: the film`, file: `films/${group.key}` },
      ...group.features.map((f) => ({ ...f, file: `clips/${f.key}` })),
    ];
    picker.innerHTML = items.map((v, i) => `
      <li>
        <button type="button" data-ps-item="${i}" class="group w-full h-full text-left rounded-xl border border-white/10 bg-white/5 overflow-hidden hover:border-cyan-400/50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
          <span class="relative block aspect-video bg-black">
            <img src="${BASE}/${esc(v.file)}.webp" alt="" loading="lazy" decoding="async" class="absolute inset-0 w-full h-full object-cover">
            <span class="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-white">${formatDuration(v.seconds)}</span>
          </span>
          <span class="block px-3 pt-2 text-sm font-semibold text-gray-200 group-hover:text-white">${esc(v.title)}</span>
          <span class="block px-3 pb-3 pt-1 text-xs leading-relaxed text-gray-400">${esc(v.summary)}</span>
        </button>
      </li>`).join('');
    picker.onclick = (e) => {
      const b = e.target.closest('[data-ps-item]');
      if (!b) return;
      show(items[Number(b.dataset.psItem)], true);
      $('[data-ps-stage]').scrollIntoView?.({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
  };

  $('[data-ps-groups]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ps-group]');
    if (b) openGroup(b.dataset.psGroup);
  });

  show({ ...SHOWCASE.hero, summary: 'Find the business, bring in its brand, add voice and captions, edit on the video and export.', file: 'films/hero' }, false);
  openGroup(SHOWCASE.groups[0].key);
  section.cleanup = () => current?.stop();
  return section;
}

export default PersonalizationShowcaseSection;
