// Try personalization: a call-to-action that opens the live-preview modal.
// The modal (and React with it) is lazy-loaded on click, so this section adds
// only a few hundred bytes of DOM to the landing page.
import { openPersonalizeLive } from '../../demos/openPersonalizeLive.js';

export function TryPersonalizationSection() {
  const section = document.createElement('section');
  section.id = 'try-personalization';
  section.className = 'relative py-16 px-4 bg-[#020205]';
  section.setAttribute('aria-labelledby', 'try-personalization-heading');
  section.setAttribute('data-testid', 'try-personalization-section');

  section.innerHTML = `
    <div class="container mx-auto max-w-3xl text-center">
      <span class="inline-block text-xs font-semibold uppercase tracking-[0.16em] text-cyan-400 border border-cyan-400/30 bg-cyan-400/[0.08] rounded-full px-4 py-1.5 mb-5">Free · no sign-up</span>
      <h2 id="try-personalization-heading" class="text-3xl md:text-4xl font-black text-white mb-4">
        See any demo <span class="text-cyan-400 italic">with your name on it.</span>
      </h2>
      <p class="text-lg text-gray-300 mb-8">Type your details or paste your website, then swipe through the demos and watch each one personalize instantly.</p>
      <button type="button" data-personalize-live-trigger class="inline-flex items-center gap-2 rounded-xl border border-[#d9ff00] px-6 py-3 text-base font-bold text-[#d9ff00] hover:bg-[#d9ff00]/10 transition">
        Try it with my details
      </button>
    </div>`;

  section.querySelector('[data-personalize-live-trigger]').addEventListener('click', () => {
    openPersonalizeLive();
  });
  return section;
}

export default TryPersonalizationSection;
