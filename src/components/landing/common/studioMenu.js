// "All studios" menu for the landing header (same design as the one on go.smartvid.app).
//
// Studios are grouped in the order you make a video: plan it, make the images,
// make the video and its sound, finish, then automate. Every id is a route that
// is also in NAV_GROUPS (src/lib/studioRoutes.js) and each appears exactly once.
// Links go to the studio's demo video on the landing page (#studio-demos-<guide slug>), like the
// deep-dive links on go.smartvid.app. The href is /#studio-demos-<slug> so it also works from other
// pages (a normal navigation); on the landing page the click scrolls in place and picks the video.
// A studio with no guide slug, or whose guide has no tour video yet, falls back to its in-app route: a link must not point at a demo
// that is not on the page.
import { guideSlugFor } from '../guideLinks.js';
import { hasWatchableDemo } from './demoPlayer.js';
import { scrollToSection } from './scrollToSection.js';

export const STUDIO_MENU_INTRO =
  'The order you make a video: plan it, make the images, make the video and its sound, then finish and publish.';

export const STUDIO_MENU_GROUPS = [
  {
    id: 'plan',
    label: 'Plan',
    hint: 'Decide what to make, in your brand',
    items: ['brand', 'storyboard', 'director', 'personalizer'],
  },
  {
    id: 'images',
    label: 'Images',
    hint: 'Make the pictures and characters',
    items: ['image', 'edit', 'upscale', 'commercial', 'character', 'influencer'],
  },
  {
    id: 'video',
    label: 'Video & Audio',
    hint: 'Make the video, then the sound',
    wide: true,
    sections: [
      { label: 'Generate', items: ['video', 'cinema', 'animate', 'effects', 'ai-vfx', 'smart-video-studio'] },
      { label: 'Ready-made formats', items: ['templates', 'cinema-template', 'zackd', 'microdrama', 'motion-director', 'video-agent'] },
      { label: 'Performance', items: ['avatar', 'lipsync'] },
      { label: 'Sound', items: ['audio'] },
    ],
  },
  {
    id: 'finish',
    label: 'Finish',
    hint: 'Cut, polish and get it seen',
    sections: [
      { label: 'Edit', items: ['timeline', 'smartchat', 'workbench', 'videotools', 'media-hub'] },
      { label: 'Your work', items: ['library', 'content-library'] },
    ],
  },
  {
    id: 'automate',
    label: 'Outreach & more',
    hint: 'Reach people and repeat the work',
    sections: [
      { label: 'Marketing & Outreach', items: ['outreach', 'smartwarmupai', 'smartreports', 'agentsdr', 'smartsales', 'social', 'website-builder'] },
      { label: 'Discover', items: ['viral', 'apps', 'explore', 'academy'] },
    ],
  },
];

// Display name and one line under each studio.
export const STUDIO_MENU_ITEMS = {
  'smart-video-studio': ['Smart Video Studio', 'A generator for any model in the catalog', 'Bonus'],
  brand: ['Brand Studio', 'Paste a website, get a Brand DNA, build campaigns on it'],
  storyboard: ['Storyboard', 'Plan scenes as frames, then turn them into video'],
  director: ['Director', 'Chat with editing agents to cut an existing video'],
  personalizer: ['Personalizer', 'Build a page and personalize it per contact'],
  image: ['Image Studio', 'Text or reference photos to images, 80+ models'],
  edit: ['Edit Studio', 'Remove objects and backgrounds, reframe, one-click apps'],
  upscale: ['Upscale Suite', 'Enlarge and sharpen images with AI'],
  commercial: ['Product Shot Studio', 'Studio-quality product photos from one image'],
  character: ['Character Studio', 'Consistent characters with face ID preservation'],
  influencer: ['AI Influencer', 'Design a consistent influencer and their content'],
  video: ['Video Studio', 'Text to video, animate an image, extend and edit'],
  cinema: ['Cinema Studio', 'Pick the camera, lens and movement, then shoot'],
  animate: ['Animate Studio', 'Turn any image into a short video with AI motion'],
  effects: ['Effects Studio', 'Preset effects for a photo or a clip'],
  'ai-vfx': ['AI VFX Studio', 'Camera moves and VFX from a single image'],
  templates: ['Templates', 'Pick one, add your media, generate'],
  'cinema-template': ['Cinema Templates', 'Ready-made cinematic templates: add your media and generate'],
  zackd: ['Zack D Studio', 'One curiosity question becomes a vertical explainer'],
  microdrama: ['SmartDrama', 'Turn one story idea into a short drama'],
  'motion-director': ['Motion Director', 'Turn a product into an editable cinematic film'],
  'video-agent': ['Animation Agent', 'Describe an animation, get it rendered as an MP4'],
  avatar: ['Avatar Studio', 'Talking avatars from a photo and a script'],
  lipsync: ['Lip Sync', 'Make a portrait or video speak any audio'],
  audio: ['Audio Studio', 'Music, speech and sound effects'],
  timeline: ['Timeline Editor', 'Multi-track editing and rendering with AI tools'],
  smartchat: ['SmartChat', 'Edit a video by chatting with an AI agent, with a full timeline editor', 'Bonus'],
  workbench: ['Workbench', 'Edit generations with motion cards, sound and AI chat'],
  videotools: ['Video Tools', 'Upscale, extend, translate and clean up videos'],
  'media-hub': ['SmartDownloader', 'Bring in video you have the right to use from a link', 'Bonus'],
  library: ['Library', 'Everything you generated and uploaded'],
  'content-library': ['Content', 'Saved generations, uploads, PDFs and stock media'],
  outreach: ['Video Outreach', 'Record once, greet every contact by name', 'Upgrade'],
  smartwarmupai: ['SmartWarmupAI', 'Warm up mailboxes and send cold email sequences', 'Upgrade'],
  smartreports: ['SmartReports', 'Audit a local business, scan a market, export the report', 'Bonus'],
  agentsdr: ['SmartAgentSDR', 'AI sales development: leads, outreach, AI CRM', 'Upgrade'],
  smartsales: ['SmartSales AI', 'Rehearse sales calls out loud against an AI buyer', 'Bonus'],
  social: ['SmartSocial', 'Plan, create, approve and publish social content in one workspace'],
  'website-builder': ['Website Builder', 'Build and publish a website from a prompt'],
  viral: ['Smart Video Viral', 'A feed of trending prompts to open in a studio', 'Upgrade'],
  apps: ['Apps', 'Every tool in one searchable grid', 'New'],
  explore: ['Explore', 'Trending templates, sample prompts and categories'],
  academy: ['Academy', 'Learn AI creator skills, then make something'],
};

export const menuSectionsOf = (group) =>
  group.sections || [{ label: null, items: group.items }];

export const menuItemIds = () =>
  STUDIO_MENU_GROUPS.flatMap((g) => menuSectionsOf(g).flatMap((s) => s.items));

const CHEVRON =
  '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export const demoHref = (slug) => `/#studio-demos-${slug}`;

// The landing page holds the studio demos (or, before it lazy-loads, a placeholder for them).
const onLandingPage = () =>
  typeof document !== 'undefined' &&
  Boolean(document.getElementById('studio-demos') || document.getElementById('section-studio-demos'));

function showDemo(slug) {
  window.history.pushState(null, '', `#studio-demos-${slug}`);
  // pushState fires no hashchange; the section listens for this event (and reads the hash when it first loads).
  window.dispatchEvent(new CustomEvent('studio-demos:select', { detail: { slug } }));
  scrollToSection('studio-demos');
  // Sections above the demos load lazily and change the page height, so keep re-aligning
  // until the real section is in the page and has stopped moving (or give up after ~8s).
  let last = null;
  let still = 0;
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    const sec = document.getElementById('studio-demos');
    if (sec) {
      const top = Math.round(sec.getBoundingClientRect().top);
      still = top === last ? still + 1 : 0;
      last = top;
      if (Math.abs(top) > 4) sec.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
    if ((sec && still >= 3) || tries > 27) clearInterval(timer);
  }, 300);
}

function buildItem(id, { navigate, onPick }) {
  const [name, description, badge] = STUDIO_MENU_ITEMS[id];
  const a = el('a', 'block rounded-lg px-2.5 py-1.5 transition hover:bg-white/5 focus-visible:bg-white/5');
  const guideSlug = guideSlugFor(id);
  const slug = guideSlug && hasWatchableDemo(guideSlug) ? guideSlug : '';
  a.href = slug ? demoHref(slug) : `/${id}`;
  a.setAttribute('data-studio', id);
  a.addEventListener('click', (e) => {
    onPick();
    // Ctrl/Cmd/Shift-click and middle-click keep the browser's own behaviour (open in a new tab or window).
    const modified = e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1;
    if (modified) return;
    if (!slug) {
      e.preventDefault();
      navigate(id);
    } else if (onLandingPage()) {
      e.preventDefault();
      showDemo(slug);
    }
  });
  const title = el('span', 'flex items-center gap-2 text-[13px] font-medium text-white/90', name);
  if (badge) {
    title.appendChild(
      el(
        'span',
        `flex-shrink-0 whitespace-nowrap rounded-full border px-1.5 py-px text-[10px] font-bold uppercase tracking-wide ${badge === 'Bonus' ? 'border-amber-400 bg-amber-400 text-black' : 'border-purple-400/50 text-purple-300'}`,
        badge,
      ),
    );
  }
  a.appendChild(title);
  a.appendChild(el('span', 'block text-[11px] leading-snug text-white/40', description));
  return a;
}

function buildGroupBody(group, ctx) {
  const body = document.createElement('div');
  menuSectionsOf(group).forEach((section) => {
    const wrap = document.createElement('div');
    if (section.label) {
      wrap.appendChild(
        el('div', 'px-2.5 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-white/30', section.label),
      );
    }
    section.items.forEach((id) => wrap.appendChild(buildItem(id, ctx)));
    body.appendChild(wrap);
  });
  return body;
}

/**
 * Desktop: an "All studios" button that opens a panel of columns under the header.
 * `navigate(route)` is used for studios that have no public guide page.
 */
export function buildStudioMenu({ navigate }) {
  const root = el('div', 'relative');
  root.setAttribute('data-testid', 'studio-menu');

  const button = el('button', 'flex items-center gap-1 py-1 px-3 text-sm font-medium text-[#e4e4e7] whitespace-nowrap transition hover:text-[#22d3ee]');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'true');
  button.setAttribute('aria-expanded', 'false');
  button.insertAdjacentText('afterbegin', 'All studios');
  button.insertAdjacentHTML('beforeend', CHEVRON);
  root.appendChild(button);

  // Fixed under the sticky 4rem header, so the nav's own overflow never clips it.
  const panel = el(
    'div',
    'fixed left-1/2 top-[4.5rem] z-50 hidden w-[min(66rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-2xl border border-white/10 bg-[#070707] p-4 shadow-2xl max-h-[calc(100vh-5.5rem)] overflow-y-auto overscroll-contain',
  );
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', 'All studios, in the order you make a video');
  panel.appendChild(el('p', 'px-2.5 pb-3 text-xs text-white/40', STUDIO_MENU_INTRO));
  const grid = el('div', 'grid grid-cols-4 gap-x-3 gap-y-4 lg:grid-cols-6');
  const ctx = { navigate, onPick: () => setOpen(false) };
  STUDIO_MENU_GROUPS.forEach((group) => {
    const col = el('div', group.wide ? 'lg:col-span-2' : '');
    col.appendChild(el('div', 'px-2.5 pb-1 text-[12px] font-bold text-cyan-300', group.label));
    col.appendChild(buildGroupBody(group, ctx));
    grid.appendChild(col);
  });
  panel.appendChild(grid);
  root.appendChild(panel);

  function onKey(e) {
    if (e.key === 'Escape') setOpen(false);
  }
  function onDown(e) {
    if (!root.contains(e.target)) setOpen(false);
  }
  function setOpen(open) {
    panel.classList.toggle('hidden', !open);
    button.setAttribute('aria-expanded', String(open));
    button.classList.toggle('text-white', open);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('mousedown', onDown);
    if (open) {
      document.addEventListener('keydown', onKey);
      document.addEventListener('mousedown', onDown);
    }
  }
  button.addEventListener('click', () => setOpen(button.getAttribute('aria-expanded') !== 'true'));
  return root;
}

/** Phones: an "All studios" button that opens a full-screen sheet with one accordion per group. */
export function buildStudioSheetButton({ navigate }) {
  const button = el('button', 'text-[#e4e4e7] font-medium transition hover:text-[#22d3ee] whitespace-nowrap', 'All studios');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');

  let sheet = null;
  const close = () => {
    if (sheet) sheet.remove();
    sheet = null;
    document.removeEventListener('keydown', onKey);
  };
  function onKey(e) {
    if (e.key === 'Escape') close();
  }

  button.addEventListener('click', () => {
    if (sheet) return;
    sheet = el('div', 'fixed inset-0 z-[70] flex flex-col bg-[#050505]');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'All studios');
    const bar = el('div', 'flex h-14 flex-shrink-0 items-center justify-between border-b border-white/10 px-4');
    bar.appendChild(el('span', 'text-sm font-bold text-white', 'All studios'));
    const closeBtn = el('button', 'rounded-md px-3 py-1.5 text-[13px] font-bold text-white/80 hover:bg-white/10', 'Close');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', close);
    bar.appendChild(closeBtn);
    sheet.appendChild(bar);

    const list = el('div', 'flex-1 overflow-y-auto p-3');
    STUDIO_MENU_GROUPS.forEach((group) => {
      const card = el('div', 'mb-1 rounded-xl border border-white/5');
      const head = el('button', 'flex w-full items-center justify-between px-4 py-3 text-left');
      head.type = 'button';
      head.setAttribute('aria-expanded', 'false');
      const label = el('span');
      label.appendChild(el('span', 'block text-[14px] font-semibold text-white', group.label));
      label.appendChild(el('span', 'block text-[11px] text-white/40', group.hint));
      head.appendChild(label);
      const body = el('div', 'hidden px-2 pb-2');
      body.appendChild(buildGroupBody(group, { navigate, onPick: close }));
      head.addEventListener('click', () => {
        const open = head.getAttribute('aria-expanded') !== 'true';
        head.setAttribute('aria-expanded', String(open));
        body.classList.toggle('hidden', !open);
      });
      card.appendChild(head);
      card.appendChild(body);
      list.appendChild(card);
    });
    sheet.appendChild(list);
    document.body.appendChild(sheet);
    document.addEventListener('keydown', onKey);
  });
  return button;
}
