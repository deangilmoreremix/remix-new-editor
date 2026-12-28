// The public SmartSocial page (/smartsocial): what the Social workspace is and who can use it. Original copy written for SmartVideo;
// the screenshots are of the real workspace (public/social-preview). No claims about other companies, no testimonials, no prices:
// access is SmartVideo full access, sold where every other studio is sold. Prerendered by scripts/build-studio-guides.mjs and mounted
// by src/main.js from the same HTML, like /outcomes and the legal pages.
//
// Brand files (public/smartsocial/): favicon/app icons (lime), logo.png (icon + wordmark for dark backgrounds, transparent), logo-light.png
// (the same on a light background). The animated logo was delivered as a still frame, so there is no animation here yet.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const SMARTSOCIAL_NAME = 'SmartSocial';
// Each app brands the page as itself (remix-new-editor: SmartVideo AI, OpenHiggsBolt: SmartVideo GO AI). Only this block differs.
export const SMARTSOCIAL_HOST = {
  name: 'SmartVideo AI',
  siteName: 'SmartVideo AI',
  origin: 'https://smartvid.app',
  home: '/',
  // This app's own public pages (src/data/legalPages.js, mounted by src/main.js). Nothing is invented: both exist.
  termsUrl: '/terms',
  privacyUrl: '/privacy',
  supportUrl: 'mailto:support@smartvid.app', // LEGAL_CONTACT in src/data/legalPages.js
};
/** Fill the {host} token in the shared copy with this app's name. */
const fill = (v) => (typeof v === 'string' ? v.replaceAll('{host}', SMARTSOCIAL_HOST.name) : Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v);
export const SMARTSOCIAL_LOGO = '/smartsocial/logo.png'; // icon + wordmark, 1408x275 source, shown at 34px high
// The app icon (a chat bubble with a spark on lime), supplied for remix-new-editor. Shown beside the text wordmark and used as the page's favicon.
export const SMARTSOCIAL_MARK = '/smartsocial/icon-192.png';
export const SMARTSOCIAL_ICONS = [
  { rel: 'icon', href: '/smartsocial/favicon.ico', sizes: '48x48' },
  { rel: 'icon', type: 'image/png', href: '/smartsocial/favicon-32.png', sizes: '32x32' },
  { rel: 'icon', type: 'image/png', href: '/smartsocial/icon-192.png', sizes: '192x192' },
  { rel: 'apple-touch-icon', href: '/smartsocial/apple-touch-icon.png' },
];
const attr = (o) => Object.entries(o).map(([k, v]) => `${k}="${String(v).replace(/"/g, '&quot;')}"`).join(' ');
/** <link> tags for the page's icons. The prerender swaps them in for the app's own favicon links. */
export const smartsocialIconLinksHtml = () => SMARTSOCIAL_ICONS.map((i) => `<link ${attr(i)} />`).join('\n    ');
/** In the browser: replace the app's favicon links with SmartSocial's. */
export function applySmartSocialIcons(doc = document) {
  doc.head.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]').forEach((l) => l.remove());
  for (const i of SMARTSOCIAL_ICONS) { const l = doc.createElement('link'); for (const [k, v] of Object.entries(i)) l.setAttribute(k, v); doc.head.appendChild(l); }
}
export const SMARTSOCIAL_OPEN_URL = '/#/social';
export const SMARTSOCIAL_DEMO_URL = '/#/smartsocial-demo';
export const UPSTREAM_URL = 'https://github.com/postmill-ai/postmill-app';

export const SMARTSOCIAL_HERO = fill({
  title: 'Plan it, make it, approve it, publish it.',
  sub: 'SmartSocial is the social workspace inside {host}: a content calendar, a post composer, a designer, a video editor and Bulk Create for personalized videos, all behind the sign-in you already have.',
});

export const SMARTSOCIAL_FEATURES = fill([
  { id: 'calendar', title: 'A calendar for planning', body: 'See the week at a glance, drag ideas into slots and keep drafts, notes and approvals together. A date on the calendar is a plan, never a trigger: nothing is posted automatically.' },
  { id: 'composer', title: 'One composer, every channel', body: 'Write once, adjust the wording per channel and preview how each post will look before you save it as a draft or send it for approval.' },
  { id: 'designer', title: 'Designer for posts and thumbnails', body: 'Layers, type, shapes and brand colors on a canvas, with sizes for the common post formats. Save a design as a template and reuse it.' },
  { id: 'video-editor', title: 'A timeline video editor', body: 'Cut short videos on a timeline with text, shapes, captions and music, then export the format each channel expects.' },
  { id: 'media', title: 'Stock media in one place', body: 'Search free photos, video, music and sound effects (Pexels, Pixabay and Openverse) and see each creator and license with the asset you pick.' },
  { id: 'bulk-create', title: 'Bulk Create for personalized videos', body: 'Import a spreadsheet, map columns to names, logos, colors and headlines, and get one editable video project per row. Videos render in your own browser, and Free mode makes no paid AI media requests.' },
]);

export const SMARTSOCIAL_STEPS = fill([
  { title: 'Sign in with {host}', body: 'No second account. If you have {host} full access you land straight in your workspace.' },
  { title: 'Create', body: 'Draft posts, design graphics, edit video, or turn a business list into personalized videos.' },
  { title: 'Approve', body: 'Review every post. Nothing leaves SmartSocial until you explicitly approve it.' },
  { title: 'Publish', body: 'Approved posts go out through the social accounts you have already connected to {host}.' },
]);

export const SMARTSOCIAL_FAQ = fill([
  { q: 'Who can use SmartSocial?', a: 'Customers with {host} full access. Everyone else can look around: the page shows the workspace, and any action asks you to upgrade.' },
  { q: 'Does it post on a schedule by itself?', a: 'No. The calendar is for planning and organizing. Publishing only happens when you approve a post.' },
  { q: 'Do I need an AI key?', a: 'Only for the AI features. You bring your own key and pay your AI provider directly; SmartSocial never uses a shared key on your behalf.' },
  { q: 'Where are the personalized videos made?', a: 'In your browser, using the same renderer as the rest of {host}. Paid AI media generation is a separate, opt-in mode with a cost shown and a spending limit.' },
  { q: 'How do I get to it?', a: 'Open SmartSocial from {host}. You sign in once, with the account you already use.' },
]);

export const SMARTSOCIAL_SCREENS = [
  { id: 'calendar', alt: 'The SmartSocial Posts calendar in month view, with a failed and a published post' },
  { id: 'composer', alt: 'The SmartSocial post composer with a channel picker and a live post preview' },
  { id: 'designer', alt: 'The SmartSocial Designer start dialog: New Photo, New Video, Bulk Create and Import' },
  { id: 'video-editor', alt: 'The SmartSocial video editor format picker for Reels, Shorts, TikTok, feed and landscape video' },
  { id: 'bulk-create', alt: 'The SmartSocial Bulk Create dialog for choosing a design or template to use as the source' },
];

export const SMARTSOCIAL_CSS = `
.ss{--bg:#09090b;--panel:#111113;--line:#27272a;--mute:#a1a1aa;--accent:#60a5fa;background:var(--bg);color:#e4e4e7;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.55;min-height:100vh}
.ss a{color:inherit}
.ss-wrap{max-width:1120px;margin:0 auto;padding:0 20px}
.ss-nav{display:flex;align-items:center;gap:20px;padding:16px 0;border-bottom:1px solid var(--line)}
.ss-brand{font-weight:800;font-size:20px;letter-spacing:-.02em;text-decoration:none}
.ss-brand{display:inline-flex;align-items:center;gap:10px}
.ss-brand img{height:34px;width:auto;display:block}.ss-brand .ss-mark{width:32px;height:32px;border-radius:8px}
.ss-nav nav{display:flex;gap:16px;margin-left:auto;font-size:14px;color:var(--mute)}
.ss-nav nav a{text-decoration:none}.ss-nav nav a:hover{color:#fff}
.ss-btn{display:inline-block;background:#2563eb;color:#fff!important;font-weight:700;padding:10px 18px;border-radius:10px;text-decoration:none;font-size:15px}
.ss-btn.ghost{background:transparent;border:1px solid #3f3f46;color:#e4e4e7!important}
.ss-hero{padding:64px 0 32px;text-align:center}
.ss-hero h1{font-size:clamp(34px,6vw,60px);line-height:1.05;letter-spacing:-.03em;margin:0 auto 16px;max-width:16ch}
.ss-hero p{color:var(--mute);font-size:18px;max-width:62ch;margin:0 auto 24px}
.ss-cta{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
.ss-shot{margin:40px auto 0;max-width:1000px;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--panel)}
.ss-shot img{display:block;width:100%;height:auto}
.ss-sec{padding:56px 0 0}
.ss-sec h2{font-size:clamp(24px,3.5vw,34px);letter-spacing:-.02em;margin:0 0 20px}
.ss-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}
.ss-card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px}
.ss-card h3{margin:0 0 8px;font-size:18px;color:#fff}.ss-card p{margin:0;color:#cfd3dc;font-size:15px}
.ss-steps{counter-reset:s;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;padding:0;list-style:none;margin:0}
.ss-steps li{counter-increment:s;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px}
.ss-steps li:before{content:counter(s);display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#1d4ed8;color:#fff;font-weight:700;margin-bottom:10px}
.ss-steps h3{margin:0 0 6px;font-size:17px;color:#fff}.ss-steps p{margin:0;color:#cfd3dc;font-size:14px}
.ss-gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
.ss-gallery figure{margin:0;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--panel)}
.ss-gallery img{display:block;width:100%;height:auto}
.ss-gallery figcaption{padding:10px 14px;font-size:13px;color:var(--mute)}
.ss details{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 18px;margin-bottom:10px}
.ss summary{cursor:pointer;font-weight:600;color:#fff}.ss details p{color:#cfd3dc;margin:10px 0 0}
.ss-final{margin:64px 0 0;padding:40px 20px;text-align:center;border:1px solid var(--line);border-radius:16px;background:var(--panel)}
.ss-final h2{margin:0 0 10px}.ss-final p{color:var(--mute);margin:0 auto 20px;max-width:56ch}
.ss-foot{margin-top:56px;padding:24px 0 40px;border-top:1px solid var(--line);font-size:13px;color:var(--mute)}
.ss-foot a{color:var(--accent)}
.ss-legal{display:flex;gap:16px;margin-top:10px}
`;

/** The host app's own Terms, Privacy and support links. A link the app does not have is left out. */
const legalLinks = () => {
  const l = [['Terms', SMARTSOCIAL_HOST.termsUrl], ['Privacy', SMARTSOCIAL_HOST.privacyUrl], ['Support', SMARTSOCIAL_HOST.supportUrl]].filter(([, u]) => u);
  return l.length ? `<nav class="ss-legal" aria-label="${esc(SMARTSOCIAL_HOST.name)} legal">${l.map(([t, u]) => `<a href="${esc(u)}">${t}</a>`).join('')}</nav>` : '';
};

export function renderSmartSocialHtml() {
  const brand = SMARTSOCIAL_LOGO ? `<img src="${esc(SMARTSOCIAL_LOGO)}" alt="${SMARTSOCIAL_NAME}" width="174" height="34">` : `<img class="ss-mark" src="${esc(SMARTSOCIAL_MARK)}" alt="" width="32" height="32">${esc(SMARTSOCIAL_NAME)}`;
  const feature = (f) => `<article class="ss-card" id="${esc(f.id)}"><h3>${esc(f.title)}</h3><p>${esc(f.body)}</p></article>`;
  const step = (s) => `<li><h3>${esc(s.title)}</h3><p>${esc(s.body)}</p></li>`;
  const shot = (s) => `<figure><img src="/social-preview/${esc(s.id)}.webp" alt="${esc(s.alt)}" loading="lazy" decoding="async"><figcaption>${esc(s.alt)}</figcaption></figure>`;
  const faq = (x) => `<details><summary>${esc(x.q)}</summary><p>${esc(x.a)}</p></details>`;
  return `<div class="ss" data-smartsocial><div class="ss-wrap">
  <header class="ss-nav"><a class="ss-brand" href="/smartsocial/">${brand}</a>
    <nav aria-label="SmartSocial"><a class="ss-home" href="${esc(SMARTSOCIAL_HOST.home)}">Back to ${esc(SMARTSOCIAL_HOST.name)}</a><a href="#features">Features</a><a href="#how">How it works</a><a href="#faq">FAQ</a></nav>
    <a class="ss-btn" href="${SMARTSOCIAL_OPEN_URL}">Open ${SMARTSOCIAL_NAME}</a></header>
  <main>
    <section class="ss-hero"><h1>${esc(SMARTSOCIAL_HERO.title)}</h1><p>${esc(SMARTSOCIAL_HERO.sub)}</p>
      <div class="ss-cta"><a class="ss-btn" href="${SMARTSOCIAL_OPEN_URL}">Open ${SMARTSOCIAL_NAME}</a><a class="ss-btn ghost" href="${SMARTSOCIAL_DEMO_URL}">Try the demo</a><a class="ss-btn ghost" href="#features">See what is inside</a></div>
      <div class="ss-shot"><img src="/social-preview/calendar.webp" alt="${esc(SMARTSOCIAL_SCREENS[0].alt)}" decoding="async"></div></section>
    <section class="ss-sec" id="features"><h2>Everything for your social content</h2><div class="ss-grid">${SMARTSOCIAL_FEATURES.map(feature).join('')}</div></section>
    <section class="ss-sec" id="how"><h2>How it works</h2><ol class="ss-steps">${SMARTSOCIAL_STEPS.map(step).join('')}</ol></section>
    <section class="ss-sec" id="screens"><h2>A look inside</h2><div class="ss-gallery">${SMARTSOCIAL_SCREENS.map(shot).join('')}</div></section>
    <section class="ss-sec" id="faq"><h2>Questions</h2>${SMARTSOCIAL_FAQ.map(faq).join('')}</section>
    <section class="ss-final"><h2>Bring your calendar, your designs and your videos together</h2><p>Included with ${esc(SMARTSOCIAL_HOST.name)} full access. No second login.</p><a class="ss-btn" href="${SMARTSOCIAL_OPEN_URL}">Open ${SMARTSOCIAL_NAME}</a></section>
  </main>
  <footer class="ss-foot">${SMARTSOCIAL_NAME} is part of ${esc(SMARTSOCIAL_HOST.name)}. It is built on the open-source <a href="${UPSTREAM_URL}" rel="noopener">Postmill</a> project, licensed under the GNU AGPL-3.0. Screenshots show the SmartSocial workspace in a test account.${legalLinks()}</footer>
  </div></div>`;
}

export function smartsocialHead(origin) {
  const o = String(origin || SMARTSOCIAL_HOST.origin).replace(/\/$/, '');
  const url = `${o}/smartsocial/`;
  const description = `SmartSocial is the social workspace inside ${SMARTSOCIAL_HOST.name}: content calendar, post composer, designer, video editor and Bulk Create for personalized videos.`;
  return {
    title: `${SMARTSOCIAL_NAME}: plan, create, approve and publish social content | ${SMARTSOCIAL_HOST.name}`,
    description,
    keywords: `smartsocial, social media calendar, post composer, bulk personalized video, ${SMARTSOCIAL_HOST.name.toLowerCase()}`,
    canonical: url,
    image: `${o}/social-preview/calendar.webp`,
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: SMARTSOCIAL_NAME, url, description }],
  };
}
