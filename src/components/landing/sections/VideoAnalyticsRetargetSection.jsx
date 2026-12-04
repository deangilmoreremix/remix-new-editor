// Video Analytics & Retarget: a walkthrough of publishing a video, setting alerts, and reading what viewers did.
// Sits right after the studio demos. One featured player plus pill tabs (the full walkthrough, then one clip per
// step) and a card for each step. A video only downloads when its play button is clicked.
// The videos and their text are listed once in src/data/featureVideos.json, which the guide pages and the Academy lesson share.
import FEATURE_VIDEOS from '../../../data/featureVideos.json';
import { createDemoPlayer, formatDuration } from '../common/demoPlayer.js';
import { prefersReducedMotion } from '../common/landingVideo.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const GUIDE_URL = '/studios/video-analytics-retarget/';
const LESSON_URL = '/academy/track/studio-guides/lesson/studio-guides::01-video-analytics-and-retarget';

// The complete journey first, then the Retarget-only walkthrough, then the five steps in order. Text on the cards is the landing page's own short copy.
const TABS = [
  { id: 'retarget-journey', tab: 'Complete journey' },
  { id: 'retarget-full', tab: 'Retarget only' },
  { id: 'retarget-attach', tab: '1 · Publish' },
  { id: 'retarget-alert-level', tab: '2 · Alert level' },
  { id: 'retarget-viewer', tab: '3 · A viewer watches' },
  { id: 'retarget-stats', tab: '4 · Analytics' },
  { id: 'retarget-alert-audience', tab: '5 · Alerts & audience' },
];

// Where a video can come from before Retarget applies. Each card plays its clip in the same player and links to that feature's guide.
const BEFORE_STEPS = [
  { id: 'before-editor-scenes', title: 'Timeline Editor', text: 'Add a video, drop it on the video track and split it into scenes with the Blade tool. Retarget needs at least two scenes.', guide: '/studios/timeline-editor/', guideLabel: 'Timeline Editor guide' },
  { id: 'before-library-retarget', title: 'Library or a studio', text: 'Open a finished video in your Library and press Retarget. A single clip has no scenes, so you type its sections by time. A sample video stands in for a studio result here.', guide: '/studios/library/', guideLabel: 'Library guide' },
  { id: 'before-video-page', title: 'Video Page', text: 'Open a new Video Page, choose a video, publish the page, then turn Retarget on for the page\u2019s video.', guide: '/studios/video-pages/', guideLabel: 'Video Pages guide' },
];

const STEPS = [
  { id: 'retarget-attach', title: 'Publish with Retarget on', text: 'Add a video, list its sections and publish. Map each section to a product, a service or pricing, so Retarget knows what every part is about.' },
  { id: 'retarget-alert-level', title: 'Choose when you are alerted', text: 'Set the high-interest threshold. A lower number tells you sooner; a higher one waits for stronger signals. The default is 60.' },
  { id: 'retarget-viewer', title: 'A viewer watches', text: 'Anyone with the link can watch, with no account. The page says what it records, and it records nothing when the browser asks not to be tracked.' },
  { id: 'retarget-stats', title: 'Read the analytics', text: 'See plays, unique viewers, completion and average watch time, then follow-up suggestions built from the sections people actually watched.' },
  { id: 'retarget-alert-audience', title: 'Alerts and audience', text: 'An alert names the strongest interest and its score. The audience view groups anonymous sessions into segments and topics.' },
  { id: null, title: 'You stay in control', text: 'Nothing is sent to viewers automatically. Recommendations are suggestions, and each one shows the evidence behind it.' },
];

export function VideoAnalyticsRetargetSection() {
  const videos = FEATURE_VIDEOS.videos || {};
  const tabs = TABS.filter((t) => videos[t.id]);
  const beforeSteps = BEFORE_STEPS.filter((s) => videos[s.id]);

  const section = document.createElement('section');
  section.id = 'video-analytics';
  section.className = 'relative py-20 px-4 bg-[#05070b]';
  section.setAttribute('aria-labelledby', 'video-analytics-heading');
  section.setAttribute('data-testid', 'video-analytics-section');

  if (!tabs.length) return section;

  const fullSeconds = (videos['retarget-journey'] || videos['retarget-full'])?.seconds;

  section.innerHTML = `
    <div class="container mx-auto max-w-6xl">
      <div class="text-center mb-10">
        <span class="inline-block text-xs font-semibold uppercase tracking-[0.16em] text-cyan-400 border border-cyan-400/30 bg-cyan-400/[0.08] rounded-full px-4 py-1.5 mb-5">Analytics &amp; Retarget${fullSeconds ? ` · ${formatDuration(fullSeconds)}` : ''}</span>
        <h2 id="video-analytics-heading" class="text-3xl md:text-4xl lg:text-5xl font-black text-white mb-4">
          Know who watched. <span class="text-cyan-400 italic">Follow up on what they cared about.</span>
        </h2>
        <p class="text-lg text-gray-300 max-w-3xl mx-auto">
          Publish a video, see plays, watch time and completion, and get alerts and follow-up suggestions based on the sections viewers actually watched. Watch the whole flow, or one step at a time.
        </p>
      </div>

      <div class="max-w-4xl mx-auto">
        <div data-va-stage></div>
        <div class="mt-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2" aria-live="polite">
          <div>
            <h3 data-va-name class="text-xl font-bold text-white"></h3>
            <p data-va-desc class="text-sm text-gray-400 mt-1"></p>
          </div>
          <a href="${GUIDE_URL}" class="text-sm font-semibold text-cyan-300 hover:text-cyan-200 whitespace-nowrap">Read the full guide →</a>
        </div>
        <p class="mt-3 text-xs text-gray-500">Screen recordings of the real app with a voiceover, using sample footage. Press play to hear it.</p>
      </div>

      <div class="mt-8 flex flex-wrap justify-center gap-2" role="group" aria-label="Video analytics and Retarget videos" data-va-tabs>
        ${tabs.map((t) => `<button type="button" data-va-tab="${esc(t.id)}" aria-pressed="false" class="px-4 py-2 rounded-full text-sm font-medium text-gray-300">${esc(t.tab)} <span class="text-gray-500">${formatDuration(videos[t.id].seconds)}</span></button>`).join('')}
      </div>

      ${beforeSteps.length ? `
      <div class="mt-12">
        <h3 class="text-2xl font-bold text-white mb-2">Start here: get a video to publish</h3>
        <p class="text-sm text-gray-400 mb-4 max-w-3xl">Retarget follows a published video. These three routes get you one, and each ends where Retarget turns on.</p>
        <ul class="grid grid-cols-1 md:grid-cols-3 gap-4" data-va-before>
          ${beforeSteps.map((s) => `
          <li class="rounded-xl border border-white/10 bg-white/5 p-5 flex flex-col">
            <span class="self-start text-xs font-semibold uppercase tracking-[0.16em] text-cyan-400 border border-cyan-400/30 bg-cyan-400/[0.08] rounded-full px-3 py-1 mb-3">${esc(s.title)}</span>
            <p class="text-sm text-gray-400 flex-1">${esc(s.text)}</p>
            <div class="mt-4 flex flex-wrap gap-x-5 gap-y-2">
              <a href="#video-analytics" data-va-step="${esc(s.id)}" class="text-sm font-semibold text-cyan-300 hover:text-cyan-200">Watch this step · ${formatDuration(videos[s.id].seconds)} →</a>
              <a href="${esc(s.guide)}" class="text-sm font-semibold text-cyan-300 hover:text-cyan-200">${esc(s.guideLabel)} →</a>
            </div>
          </li>`).join('')}
        </ul>
      </div>` : ''}

      <ul class="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" data-va-steps>
        ${STEPS.map((s, i) => `
        <li class="rounded-xl border border-white/10 bg-white/5 p-5 flex flex-col">
          <span class="inline-flex w-7 h-7 items-center justify-center rounded-full border border-cyan-400/30 bg-cyan-400/[0.08] text-xs font-bold text-cyan-400 mb-3" aria-hidden="true">${i + 1}</span>
          <h3 class="text-lg font-bold text-white mb-2">${esc(s.title)}</h3>
          <p class="text-sm text-gray-400 flex-1">${esc(s.text)}</p>
          ${s.id && videos[s.id] ? `<a href="#video-analytics" data-va-step="${esc(s.id)}" class="mt-4 self-start text-sm font-semibold text-cyan-300 hover:text-cyan-200">Watch this step · ${formatDuration(videos[s.id].seconds)} →</a>` : ''}
        </li>`).join('')}
      </ul>

      <div class="text-center mt-10 flex flex-wrap justify-center gap-x-8 gap-y-3">
        <a href="${GUIDE_URL}" class="inline-flex items-center gap-2 text-cyan-300 font-semibold hover:text-cyan-200 transition-colors">Read the full guide →</a>
        <a href="${LESSON_URL}" class="inline-flex items-center gap-2 text-cyan-300 font-semibold hover:text-cyan-200 transition-colors">Take the Academy lesson →</a>
      </div>
    </div>`;

  const stage = section.querySelector('[data-va-stage]');
  const nameEl = section.querySelector('[data-va-name]');
  const descEl = section.querySelector('[data-va-desc]');
  const tabButtons = Array.from(section.querySelectorAll('[data-va-tab]'));
  let current = null;

  const select = (id) => {
    const v = videos[id];
    if (!v) return;
    if (current) current.stop();
    current = createDemoPlayer({
      label: v.title,
      poster: v.poster,
      src: v.src,
      className: 'rounded-2xl border border-white/10 shadow-2xl shadow-cyan-400/10',
    });
    stage.replaceChildren(current);
    nameEl.textContent = `${v.title} · ${formatDuration(v.seconds)}`;
    descEl.textContent = v.description || '';
    tabButtons.forEach((b) => {
      const on = b.getAttribute('data-va-tab') === id;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('ring-2', on);
      b.classList.toggle('ring-cyan-400', on);
    });
  };

  tabButtons.forEach((b) => b.addEventListener('click', () => select(b.getAttribute('data-va-tab'))));
  section.addEventListener('click', (e) => {
    const b = e.target.closest('[data-va-step]');
    if (!b) return;
    e.preventDefault(); // a link, so it matches the section's other cyan links; it only switches the video
    select(b.getAttribute('data-va-step'));
    if (stage.scrollIntoView) stage.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
  });

  select(tabs[0].id);

  section.cleanup = () => { if (current) current.stop(); };
  return section;
}

export default VideoAnalyticsRetargetSection;
