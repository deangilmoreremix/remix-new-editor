// Timeline Editor, feature by feature: one short demo clip per feature, with the guide's explanation under it.
// Sits right after the Studio Demos section and uses the same look: badge, heading, click-to-play player, picker.
// A clip only downloads when its play button is clicked. Clips come from src/data/timelineClips.json and the
// explanations from the Timeline Editor guide (src/data/askKb/timeline.json), so the page and the guide never disagree.
import { createDemoPlayer, formatDuration } from '../common/demoPlayer.js';
import { allClips } from '../../../lib/timelineClips.js';
import { slugify } from '../../../data/studioGuides.core.js';
import TIMELINE_KB from '../../../data/askKb/timeline.json';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The guide's feature entries by their guide id (the same ids the guide page uses for #feature-<id>).
const FEATURES = new Map((TIMELINE_KB.featureExplanations || []).map((f) => [slugify(f.feature), f]));

/** The guide features a clip covers, in the clip's order, as {id, name, ...text}. */
function featuresOf(clip) {
  return (clip.featureIds || []).map((id) => (FEATURES.has(id) ? { id, ...FEATURES.get(id) } : null)).filter(Boolean);
}

export function TimelineEditorShowcase() {
  const clips = allClips();

  const section = document.createElement('section');
  section.id = 'timeline-editor-demos';
  section.className = 'relative py-20 px-4 bg-[#020205]';
  section.setAttribute('aria-labelledby', 'timeline-editor-demos-heading');
  section.setAttribute('data-testid', 'timeline-editor-showcase');

  if (!clips.length) return section;

  section.innerHTML = `
    <div class="container mx-auto max-w-6xl">
      <div class="text-center mb-10">
        <span class="inline-block text-xs font-semibold uppercase tracking-[0.16em] text-cyan-400 border border-cyan-400/30 bg-cyan-400/[0.08] rounded-full px-4 py-1.5 mb-5">Timeline Editor</span>
        <h2 id="timeline-editor-demos-heading" class="text-3xl md:text-4xl lg:text-5xl font-black text-white mb-4">
          Every Timeline Editor feature, <span class="text-cyan-400 italic">shown on screen.</span>
        </h2>
        <p class="text-lg text-gray-300 max-w-3xl mx-auto">
          ${clips.length} short screen recordings made in the real editor, with real typing: lower thirds, lead forms, list builders, captions, effects, export and more. Most are silent, with on-screen captions; some of the earlier ones include a voice-over. Pick one to watch.
        </p>
      </div>

      <div class="max-w-4xl mx-auto">
        <div data-te-stage></div>
        <div class="mt-4" aria-live="polite">
          <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <h3 data-te-name class="text-xl font-bold text-white"></h3>
            <a data-te-guide href="/studios/timeline-editor/" class="text-sm font-semibold text-cyan-300 hover:text-cyan-200 whitespace-nowrap">Read the full guide →</a>
          </div>
          <p data-te-desc class="text-base text-gray-300 mt-2"></p>
          <ul data-te-points class="mt-4 grid gap-3 sm:grid-cols-2"></ul>
        </div>
      </div>

      <div class="mt-8">
        <ul class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3" data-te-picker>
          ${clips.map((c) => `
          <li>
            <button type="button" data-te-clip="${esc(c.id)}" aria-pressed="false"
              class="demo-pick group w-full text-left rounded-xl border border-white/10 bg-white/5 overflow-hidden hover:border-cyan-400/50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
              <span class="relative block aspect-video bg-black">
                <img src="${esc(c.poster)}" alt="" loading="lazy" decoding="async" class="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity">
                <span class="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-white">${formatDuration(c.seconds)}</span>
              </span>
              <span class="block px-3 py-2 text-sm font-semibold text-gray-200 group-hover:text-white">${esc(c.title)}</span>
            </button>
          </li>`).join('')}
        </ul>
      </div>

      <div class="text-center mt-10">
        <a href="/studios/timeline-editor/#demos" class="inline-flex items-center gap-2 text-cyan-300 font-semibold hover:text-cyan-200 transition-colors">See all the demos with the guide →</a>
      </div>
    </div>`;

  const stage = section.querySelector('[data-te-stage]');
  const nameEl = section.querySelector('[data-te-name]');
  const descEl = section.querySelector('[data-te-desc]');
  const pointsEl = section.querySelector('[data-te-points]');
  const guideEl = section.querySelector('[data-te-guide]');
  const picker = section.querySelector('[data-te-picker]');
  let current = null;

  const select = (id) => {
    const clip = clips.find((c) => c.id === id);
    if (!clip) return;
    if (current) current.stop();
    current = createDemoPlayer({
      label: `${clip.title} demo`,
      poster: clip.poster,
      src: clip.video,
      className: 'rounded-2xl border border-white/10 shadow-2xl shadow-cyan-400/10',
    });
    stage.replaceChildren(current);
    nameEl.textContent = `${clip.title} · ${formatDuration(clip.seconds)}`;
    descEl.textContent = clip.summary || '';
    const features = featuresOf(clip);
    pointsEl.innerHTML = features.slice(0, 4).map((f) => `
      <li class="rounded-xl border border-white/10 bg-white/5 p-4">
        <h4 class="text-sm font-bold text-white">${esc(f.name)}</h4>
        <p class="text-sm text-gray-300 mt-1">${esc(f.whyToUse || f.explanation)}</p>
        <a href="/studios/timeline-editor/#feature-${esc(f.id)}" class="inline-block mt-2 text-xs font-semibold text-cyan-300 hover:text-cyan-200">How it works →</a>
      </li>`).join('');
    guideEl.href = features[0] ? `/studios/timeline-editor/#feature-${features[0].id}` : '/studios/timeline-editor/';
    picker.querySelectorAll('[data-te-clip]').forEach((b) => {
      const on = b.getAttribute('data-te-clip') === id;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('ring-2', on);
      b.classList.toggle('ring-cyan-400', on);
    });
  };

  picker.addEventListener('click', (e) => {
    const b = e.target.closest('[data-te-clip]');
    if (b) select(b.getAttribute('data-te-clip'));
  });

  select(clips[0].id);

  section.cleanup = () => { if (current) current.stop(); };
  return section;
}

export default TimelineEditorShowcase;
