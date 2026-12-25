// src/components/FindMyBrandPage.js
//
// NOTE: this page now opens the standalone Brand Kit modal (components/modals/BrandKitModal.js), not the
// personalization modal it used to open.
//
// Free, signed-out "Find My Brand" (route: #/find-my-brand) — the remix port of
// OpenHiggsBolt's /demo page (src/components/FreeDiscoveryDemo.tsx). It owns no
// discovery UI of its own: it opens the ONE shared personalization modal in
// anonymous mode, where "Find My Brand" runs the free POST /api/demo/discover
// pipeline. The modal opens automatically on arrival, as in OpenHiggsBolt.

import { createStudioHeader, demoteBannerHeading } from '../lib/thumbnails.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** What a found brand can become in the Video Pages studio. Each line describes something that studio really does. */
export const VIDEO_PAGE_STEPS = [
  { title: 'Read and review', text: 'In Video Pages, Create from Website reads the business site and lists what it found: details, products, services, pictures, logos, videos, offers and brand colours. You tick Use on my page only for what is right.' },
  { title: 'Feature one thing', text: 'Pick one approved product or service and one approved video for the top of the page, and choose which found colours and fonts the page may use. Words you typed yourself are kept.' },
  { title: 'Share it', text: 'Publish the draft when you are happy, then copy the link or embed code, or download a QR code (SVG) of the link. Booking and purchase link clicks show interest only: a booking or sale is not counted until a calendar or checkout confirms it.' },
];

/** The "From a found brand to a Video Page" section (exported so it can be tested on its own). */
export function videoPageSection() {
  const sec = el('section', 'w-full max-w-4xl mx-auto px-5 pb-16 text-left');
  sec.dataset.testid = 'free-demo-video-pages';
  sec.setAttribute('aria-labelledby', 'free-demo-video-pages-title');
  const h = el('h2', 'text-2xl font-extrabold tracking-tight text-white', 'From a found brand to a Video Page');
  h.id = 'free-demo-video-pages-title';
  sec.append(h,
    el('p', 'mt-3 max-w-prose text-[15px] leading-relaxed text-secondary', 'This free preview only reads a website and shows what it found. It does not build a page, save anything on its own, call paid services or generate anything. The Video Pages studio can turn the same kind of website read into a shareable page with a lead form. It needs you to be signed in, and nothing found here is carried over automatically.'));
  const ol = el('ol', 'mt-6 grid gap-4 sm:grid-cols-3');
  VIDEO_PAGE_STEPS.forEach((st, i) => {
    const li = el('li', 'rounded-2xl border border-white/10 bg-white/[0.03] p-5');
    li.append(el('span', 'text-xs font-extrabold uppercase tracking-[0.14em] text-primary', `Then ${i + 1}`), el('h3', 'mt-2 text-lg font-bold text-white', st.title), el('p', 'mt-2 text-sm leading-6 text-secondary', st.text));
    ol.appendChild(li);
  });
  sec.appendChild(ol);
  const p = el('p', 'mt-6 text-sm text-secondary');
  const a = el('a', 'inline-flex min-h-[44px] items-center font-semibold text-primary underline underline-offset-2', 'Read the Video Pages guide');
  a.href = '/studios/video-pages';
  p.append(a, document.createTextNode('. Open Video Pages from the Video Pages button in a studio, or My Video Pages in the Library.'));
  sec.appendChild(p);
  return sec;
}

export function FindMyBrandPage() {
  const page = el('main', 'w-full min-h-full flex flex-col bg-app-bg text-white');
  const bannerRow = el('div', 'px-3 pt-3 shrink-0');
  // The page keeps its own centred heading, so the banner's title is demoted to keep a single h1.
  bannerRow.appendChild(demoteBannerHeading(createStudioHeader('find-my-brand', 'Find My Brand', 'Paste a business website to see the logo, photos and branding found on it', '')));
  page.appendChild(bannerRow);
  const container = el('div', 'w-full flex-1 flex flex-col items-center justify-center text-center px-5 py-12');
  page.appendChild(container);

  container.appendChild(el('span', 'text-[11px] font-extrabold uppercase tracking-[0.14em] text-primary mb-3.5', 'SmartVideo — Free Discovery'));
  container.appendChild(el('h1', 'm-0 mb-3.5 text-[clamp(28px,5vw,46px)] leading-[1.1] font-black', 'Find My Brand'));
  container.appendChild(el('p', 'm-0 mb-6 max-w-[560px] text-[15px] leading-relaxed text-secondary',
    'Paste a business website and SmartVideo reads the page it already has — the logo, photos, products and branding found on it, ready to review, then make a video from it. Nothing is generated or charged, and nothing is saved unless you press Save Brand Kit.'));

  const button = el('button', 'min-h-12 px-6 rounded-xl border border-primary bg-primary text-black text-[13px] font-extrabold uppercase tracking-[0.06em] hover:shadow-glow transition-shadow', '✦ Find My Brand');
  button.type = 'button';
  button.dataset.testid = 'free-discovery-open';
  const open = async () => {
    const { openBrandKitModal } = await import('./modals/BrandKitModal.js');
    openBrandKitModal();
  };
  button.addEventListener('click', open);
  container.appendChild(button);

  page.appendChild(videoPageSection());

  // Auto-open once on arrival.
  requestAnimationFrame(() => { open().catch((err) => console.error('[FindMyBrand] could not open', err)); });

  return page;
}
