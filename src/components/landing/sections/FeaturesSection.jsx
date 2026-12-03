// Features Section - 60+ AI Features Showcase

import { onAnchorClick } from '../common/scrollToSection.js';
export function FeaturesSection({ categories }) {
  const section = document.createElement('section');
  section.className = 'py-20 px-4 bg-[#020205]';
  section.setAttribute('aria-labelledby', 'features-heading');

  const defaultCategories = {
    creation: {
      title: 'Creation',
      features: ['Text to Image', 'Image to Image', 'Text to Video', 'Image to Video', 'Style Transfer', 'Inpainting', 'Outpainting', 'Upscaling']
    },
    cinema: {
      title: 'Cinema',
      features: ['Cinematic Video', 'Video Extension', 'First/Last Frame', 'Camera Control', 'Motion Brush', 'Video Inpainting']
    },
    character: {
      title: 'Character',
      features: ['Character Consistency', 'Face Swap', 'Voice Clone', 'Lip Sync', 'Pose Transfer']
    },
    vfx: {
      title: 'VFX & Effects',
      features: ['Particle Effects', 'Motion Graphics', 'Green Screen', 'Style Transfer', 'Color Grading']
    },
    editing: {
      title: 'Editing',
      features: ['Timeline Editor', 'Multi-track Audio', 'Subtitle Generation', 'Transition Effects', 'Speed Ramping']
    },
    commercial: {
      title: 'Commercial',
      features: ['Aspect Ratio Conversion', 'Watermark Removal', 'Batch Processing', 'API Access', 'White Label']
    }
  };

  const resolvedCategories = categories && Object.keys(categories).length
    ? categories
    : defaultCategories;

  const categoryColors = {
    creation: { bg: 'from-cyan-500/10 to-cyan-400/5 border-cyan-400/30', icon: 'from-cyan-500 to-cyan-400' },
    cinema: { bg: 'from-emerald-500/10 to-emerald-400/5 border-emerald-400/30', icon: 'from-emerald-500 to-emerald-400' },
    character: { bg: 'from-purple-500/10 to-purple-400/5 border-purple-400/30', icon: 'from-purple-500 to-purple-400' },
    vfx: { bg: 'from-pink-500/10 to-pink-400/5 border-pink-400/30', icon: 'from-pink-500 to-pink-400' },
    editing: { bg: 'from-yellow-500/10 to-yellow-400/5 border-yellow-400/30', icon: 'from-yellow-500 to-yellow-400' },
    commercial: { bg: 'from-indigo-500/10 to-indigo-400/5 border-indigo-400/30', icon: 'from-indigo-500 to-indigo-400' }
  };

  section.innerHTML = `
    <div class="container mx-auto max-w-7xl">
      <!-- Section Header -->
      <div class="text-center mb-16">
        <h2 id="features-heading" class="text-3xl md:text-4xl lg:text-5xl font-black text-white mb-4">
          <span class="text-cyan-400 italic">60+ AI Features</span> Designed To Help You Create, Edit, Automate, Package & Sell AI Video Services
        </h2>
        <p class="text-lg text-gray-300 max-w-3xl mx-auto">
          Every feature is designed to help you produce professional-quality content faster, scale your creative output, and build a sustainable AI video agency business.
        </p>
      </div>

      <!-- Features Grid -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-8" id="features-grid">
        ${Object.entries(resolvedCategories).map(([key, category], index) => `
          <div class="feature-category opacity-0 translate-y-4 transition-all duration-500 ease-out-quart" style="transition-delay: ${index * 100}ms;" data-index="${index}">
            <div class="bg-gradient-to-br ${(categoryColors[key] || categoryColors.creation).bg} border rounded-2xl p-6 hover:scale-105 transition-transform duration-300">
              <h3 class="text-xl font-bold text-white mb-4 flex items-center gap-3">
                <div class="w-10 h-10 bg-gradient-to-br ${(categoryColors[key] || categoryColors.creation).icon} rounded-lg flex items-center justify-center shadow-lg">
                  <span class="text-lg">${getCategoryIcon(key)}</span>
                </div>
                ${category.title}
              </h3>
              <ul class="space-y-2">
                ${category.features.map(feature => `
                  <li class="flex items-start gap-3 text-gray-300">
                    <svg class="w-4 h-4 text-cyan-400 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/>
                    </svg>
                    <span class="text-sm leading-relaxed">${feature === 'Timeline Editor' ? '<a href="#timeline-editor-demos" data-te-link class="underline decoration-cyan-400/40 underline-offset-2 hover:text-white" title="Watch the Timeline Editor feature demos">Timeline Editor</a>' : feature}</span>
                  </li>
                `).join('')}
              </ul>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- CTA Button -->
      <div class="text-center mt-16">
        <button class="px-8 py-4 bg-gradient-to-r from-cyan-400 to-cyan-300 text-[#020205] font-bold text-lg rounded-lg hover:from-cyan-300 hover:to-cyan-200 transition-all duration-300 shadow-2xl shadow-cyan-400/30 hover:shadow-cyan-300/50 transform hover:scale-105 hover:shadow-cyan-400/40">
          Unlock The 60+ AI Creative Tools →
        </button>
      </div>
    </div>

    <style>
      .feature-category {
        transition: opacity 0.6s ease-out-quart, transform 0.6s ease-out-quart;
      }
      .feature-category.animate-in {
        opacity: 1;
        transform: translateY(0);
      }
      .feature-category:hover {
        transform: translateY(-2px);
      }
      @media (prefers-reduced-motion: reduce) {
        .feature-category { transition: none; opacity: 1; transform: none; }
        .feature-category:hover { transform: none; }
      }
    </style>
  `;

  // Reveal the cards as they scroll into view. Their CSS starts them at opacity 0 and ends at `.animate-in`, but nothing ever added
  // that class, so on a normal browser the whole grid stayed invisible. Same pattern as HeroSection: the section is not in the
  // document yet when this factory returns, so wait a tick; and show everything at once for reduced motion or no observer.
  setTimeout(() => {
    if (!section.isConnected) return;
    const cards = section.querySelectorAll('.feature-category');
    const reveal = (el) => el.classList.add('animate-in', 'visible');
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') { cards.forEach(reveal); return; }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        reveal(entry.target);
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });
    cards.forEach((c) => observer.observe(c));
  }, 100);

  // The "Timeline Editor" bullet scrolls to the Timeline Editor feature demos (a lazy section, see scrollToSection.js).
  const goDemos = onAnchorClick('timeline-editor-demos');
  section.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('[data-te-link]'); if (a) goDemos(e); });

  return section;
}

// Helper function to get category icons
function getCategoryIcon(category) {
  const icons = {
    creation: '🎨',
    cinema: '🎬',
    character: '👤',
    vfx: '💥',
    editing: '✂️',
    commercial: '💼'
  };
  
  return icons[category] || '⚙️';
}
