// Free walkthrough (VSL): the 11-minute narrated video, framed and placed right before the legacy hero.
import { createDemoPlayer } from '../common/demoPlayer.js';
import { VSL_VIDEO } from '../../../data/vslVideo.js';
import { openDemoReelModal } from './DemoReelModal.js';
import { DEMO_REEL } from '../../../data/demoReel.js';
import { analytics } from '../../../lib/analytics.js';

export function VslSection() {
  const section = document.createElement('section');
  section.id = 'vsl';
  section.className = 'relative py-16 md:py-20 px-4 bg-[#020205]';
  section.setAttribute('aria-labelledby', 'vsl-heading');
  section.setAttribute('data-testid', 'vsl-section');

  section.innerHTML = `
    <div class="container mx-auto max-w-5xl rounded-3xl border-2 border-lime-400/70 bg-white/[0.02] p-5 md:p-8 shadow-2xl shadow-lime-400/10">
      <div class="text-center mb-8">
        <span class="inline-block text-xs font-semibold uppercase tracking-[0.16em] text-lime-300 border border-lime-400/40 bg-lime-400/[0.08] rounded-full px-4 py-1.5 mb-5">Free walkthrough · 11 min</span>
        <h2 id="vsl-heading" class="text-3xl md:text-4xl lg:text-5xl font-black text-white mb-4">
          Watch the 11-minute walkthrough
        </h2>
        <p class="text-lg text-gray-300 max-w-3xl mx-auto">
          See how to build a personalized video for a real business, start to finish, with no AI credits. Use AI only when you decide it is worth it.
        </p>
      </div>
      <div data-vsl-slot class="mx-auto"></div>
      <div class="text-center mt-6">
        <button type="button" data-vsl-reel class="text-lime-300 font-semibold hover:text-lime-200 transition-colors underline-offset-4 hover:underline">Watch the studio-tour reel →</button>
      </div>
    </div>`;

  const slot = section.querySelector('[data-vsl-slot]');
  const player = createDemoPlayer({
    label: 'SmartVideo free walkthrough: build a personalized video with no AI credits',
    poster: VSL_VIDEO.poster,
    src: VSL_VIDEO.src,
    captions: VSL_VIDEO.captions,
    className: 'rounded-2xl border-2 border-lime-400 overflow-hidden',
    onPlay: () => { try { analytics.track?.('vsl_play', { source: 'section' }); } catch { /* analytics is optional */ } },
  });
  slot.replaceWith(player);

  // Until the video files are uploaded, show a calm "coming soon" tile instead of a broken player.
  fetch(VSL_VIDEO.src, { method: 'HEAD' })
    .then((res) => { if (!res.ok) throw new Error(String(res.status)); })
    .catch(() => {
      if (!section.isConnected && !player.isConnected) return;
      const soon = document.createElement('div');
      soon.className = 'aspect-video rounded-2xl border-2 border-lime-400 overflow-hidden bg-black flex items-center justify-center text-center px-6';
      soon.innerHTML = '<p class="text-xl text-gray-300 font-semibold">The walkthrough is coming soon.</p>';
      player.replaceWith(soon);
    });

  section.querySelector('[data-vsl-reel]').addEventListener('click', (e) => {
    openDemoReelModal(e.currentTarget, { source: DEMO_REEL });
  });

  section.cleanup = () => player.stop();
  return section;
}

export default VslSection;
