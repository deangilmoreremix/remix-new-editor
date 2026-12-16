// Personalization walkthrough: one featured player plus a card for every chapter.
// Sits right after the Studio Demos section, which it is built to match: same section frame, heading, player and
// picker tiles. The full 4-minute tour is selected first; each chapter card carries a short explanation of that
// part of the Personalization modal, written from the feature pages (src/data/personalizationTour.js).
// A video only downloads when its play button is clicked, and nothing here loads until the section is near view.
import GUIDE_INDEX from '../../../data/studioGuideIndex.json';
import { PERSONALIZATION_TOUR, personalizationVideos, formatTourDuration } from '../../../data/personalizationTour.js';
import { createDemoPlayer } from '../common/demoPlayer.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const GUIDE_NAMES = new Map(GUIDE_INDEX.flatMap((c) => c.guides.map((g) => [g.slug, g.name])));
const ACADEMY_TRACK_URL = '/academy/track/16-studio-tours';

export function PersonalizationTourSection() {
  const videos = personalizationVideos();
  const full = videos[0];

  const section = document.createElement('section');
  section.id = 'personalization-tour';
  section.className = 'relative py-20 px-4 bg-[#020205]';
  section.setAttribute('aria-labelledby', 'personalization-tour-heading');
  section.setAttribute('data-testid', 'personalization-tour-section');

  section.innerHTML = `
    <div class="container mx-auto max-w-6xl">
      <div class="text-center mb-10">
        <span class="inline-block text-xs font-semibold uppercase tracking-[0.16em] text-cyan-400 border border-cyan-400/30 bg-cyan-400/[0.08] rounded-full px-4 py-1.5 mb-5">Personalization walkthrough · ${formatTourDuration(full.seconds)}</span>
        <h2 id="personalization-tour-heading" class="text-3xl md:text-4xl lg:text-5xl font-black text-white mb-4">
          Turn any website into a personalized video, <span class="text-cyan-400 italic">step by step.</span>
        </h2>
        <p class="text-lg text-gray-300 max-w-3xl mx-auto">
          Paste a business website, pull its real logo and photos, personalize the details, then render a finished video. Watch the captioned full walkthrough, or any of its ${videos.length - 1} steps as a short clip, each explained below.
        </p>
      </div>

      <div class="max-w-4xl mx-auto">
        <div data-pt-stage></div>
        <div class="mt-4" aria-live="polite">
          <h3 data-pt-name class="text-xl font-bold text-white"></h3>
          <p data-pt-desc class="text-sm text-gray-400 mt-1"></p>
          <p class="text-sm text-gray-400 mt-2">Related guides: <span data-pt-guides></span></p>
        </div>
      </div>

      <ul class="mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3" data-pt-picker>
        ${videos.map((v) => `
        <li>
          <button type="button" data-pt-id="${esc(v.key)}" aria-pressed="false"
            class="pt-pick group w-full h-full text-left rounded-xl border border-white/10 bg-white/5 overflow-hidden hover:border-cyan-400/50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
            <span class="relative block aspect-video bg-black">
              <img src="${esc(v.poster)}" alt="" loading="lazy" decoding="async" class="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity">
              <span class="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-white">${formatTourDuration(v.seconds)}</span>
            </span>
            <span class="block px-3 pt-2 text-sm font-semibold text-gray-200 group-hover:text-white">${v.order ? `${v.order}. ` : ''}${esc(v.title)}</span>
            <span class="block px-3 pb-3 pt-1 text-xs leading-relaxed text-gray-400">${esc(v.summary)}</span>
          </button>
        </li>`).join('')}
      </ul>

      <div class="text-center mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
        <a href="/studios/personalizer/" class="inline-flex items-center gap-2 text-cyan-300 font-semibold hover:text-cyan-200 transition-colors">Read the Personalizer guide →</a>
        <a href="${ACADEMY_TRACK_URL}" class="inline-flex items-center gap-2 text-cyan-300 font-semibold hover:text-cyan-200 transition-colors">Learn it step by step in the Academy →</a>
      </div>
    </div>`;

  const stage = section.querySelector('[data-pt-stage]');
  const nameEl = section.querySelector('[data-pt-name]');
  const descEl = section.querySelector('[data-pt-desc]');
  const guidesEl = section.querySelector('[data-pt-guides]');
  const picker = section.querySelector('[data-pt-picker]');
  let current = null;

  const markSelected = (key) => {
    picker.querySelectorAll('[data-pt-id]').forEach((b) => {
      const on = b.getAttribute('data-pt-id') === key;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('ring-2', on);
      b.classList.toggle('ring-cyan-400', on);
    });
  };

  const guideLinks = (video) => {
    const slugs = video.guideSlugs && video.guideSlugs.length ? video.guideSlugs : ['personalizer'];
    return slugs
      .filter((slug) => GUIDE_NAMES.has(slug))
      .map((slug) => `<a href="/studios/${esc(slug)}/" class="font-semibold text-cyan-300 hover:text-cyan-200">${esc(GUIDE_NAMES.get(slug))}</a>`)
      .join(' · ');
  };

  // `play` is true when the visitor picked a tile: the click that picked it also starts the video.
  const select = (key, play) => {
    const video = videos.find((v) => v.key === key);
    if (!video) return;
    if (current) current.stop();
    current = createDemoPlayer({
      label: `${video.title}: ${PERSONALIZATION_TOUR.full.title}`,
      poster: video.poster,
      src: video.mp4,
      captions: video.captions,
      className: 'rounded-2xl border border-white/10 shadow-2xl shadow-cyan-400/10',
    });
    stage.replaceChildren(current);
    nameEl.textContent = `${video.title} · ${formatTourDuration(video.seconds)}`;
    descEl.textContent = video.summary;
    guidesEl.innerHTML = guideLinks(video);
    markSelected(key);
    if (play) current.querySelector('button')?.click();
  };

  picker.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pt-id]');
    if (b) select(b.getAttribute('data-pt-id'), true);
  });

  select(full.key, false);

  section.cleanup = () => { if (current) current.stop(); };
  return section;
}

export default PersonalizationTourSection;
