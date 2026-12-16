// Site footer (studio guide directory + legal links): crawlable links to every /studios/<slug> feature guide.
// Data is the small generated index (scripts/build-studio-guides.mjs --index-only),
// not the full guide content, so this stays light on the landing page.
import GUIDE_INDEX from '../../../data/studioGuideIndex.json';
import { studioGuidesFooterInner } from '../studioGuidesFooterHtml.js';

export function StudioGuidesSection() {
  const section = document.createElement('footer');
  section.className = 'py-12 px-4 bg-[#020205] border-t border-white/10';
  section.id = 'studio-guides';
  section.setAttribute('aria-labelledby', 'studio-guides-heading');
  section.setAttribute('data-testid', 'studio-guides-section');
  section.innerHTML = studioGuidesFooterInner(GUIDE_INDEX);
  return section;
}

export default StudioGuidesSection;
