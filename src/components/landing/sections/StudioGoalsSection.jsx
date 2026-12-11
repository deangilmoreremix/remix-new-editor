// "Pick your outcome" section: goal-first routing into the /studios/<slug> feature guides.
// Eager (not lazy-loaded) so the links are in the page from the start, for crawlers.
import GUIDE_INDEX from '../../../data/studioGuideIndex.json';
import GUIDE_VIDEOS from '../../../data/guideVideos.json';
import { STUDIO_GOALS } from '../studioGoals.js';
import { studioGoalsInner } from '../studioGoalsHtml.js';

export function StudioGoalsSection() {
  const section = document.createElement('section');
  section.className = 'py-20 px-4 bg-gradient-to-b from-[#05070b] to-[#020205]';
  section.id = 'studio-goals';
  section.setAttribute('aria-labelledby', 'studio-goals-heading');
  section.setAttribute('data-testid', 'studio-goals-section');
  section.innerHTML = studioGoalsInner(GUIDE_INDEX, STUDIO_GOALS, GUIDE_VIDEOS.studios);
  return section;
}

export default StudioGoalsSection;
