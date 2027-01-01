// HTML for the public studio demo pages: /demos (hub) and /demos/<slug>.
// Same look and pure-string approach as renderGuide.js, so the prerender and the browser match.
// A demo page is the guide's own video, a three-step summary (src/data/demoSteps.json) and the guide's features.
import { SITE_NAME } from '../../data/studioGuides.core.js';
import agentsdrVideos from '../../data/agentsdrFeatureVideos.json' with { type: 'json' };
import { esc, img, section, featureCard, topBar, footer, isoDuration, videoUploadDate } from './renderGuide.js';

const clock = (s) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; };
const demoHref = (slug) => `/demos/${encodeURIComponent(slug)}/`;
const catId = (id) => `demos-${id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

/** The video a demo page plays: the studio tour, else its reel. Null means the studio has no demo page. */
export function demoVideo(g) {
  if (g.tour) return { src: g.tour.video, poster: /^\/guides\//.test(g.overview || '') ? g.overview : g.tour.poster, seconds: g.tour.seconds };
  return g.reel ? { src: g.reel.src, poster: g.reel.poster, seconds: g.reel.seconds } : null;
}

function tile(g) {
  const v = demoVideo(g);
  const href = v ? demoHref(g.slug) : `/studios/${encodeURIComponent(g.slug)}/`;
  return `<a class="sg-tile" href="${esc(href)}">${img(g.thumbnail, g.name)}<div><strong>${esc(g.name)}</strong><p>${esc(g.shortDescription)}</p><span class="count">${v ? `▶ ${clock(v.seconds)} demo →` : 'No video yet · read the guide →'}</span></div></a>`;
}

/** Body HTML of the demos hub. `groups` are the guide categories (every studio). */
export function renderDemosHubHtml(groups, guideCount, notFound = '') {
  const withVideo = groups.reduce((n, c) => n + c.guides.filter(demoVideo).length, 0);
  return `<div class="sg" data-demo="hub">${topBar()}<main class="sg-wrap">
  <nav class="sg-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <span aria-current="page">Studio demos</span></nav>
  ${notFound ? `<div class="sg-note">We couldn't find a demo called “${esc(notFound)}”. Here are all of them.</div>` : ''}
  <section class="sg-hero" style="grid-template-columns:1fr"><div>
    <span class="sg-eyebrow">Studio demos</span>
    <h1>Watch each studio <em>in action</em></h1>
    <p class="sg-lead">${withVideo} of ${guideCount} studios have a video demo, each with a three-step summary and the studio's features.</p>
    <div class="sg-cta"><a class="sg-btn primary" href="/apps">Open the app</a><a class="sg-btn ghost" href="/studios/">Browse the feature guides</a><a class="sg-btn ghost" href="/outcomes/">Pick your outcome</a></div>
  </div></section>
  <nav class="sg-toc" aria-label="Categories"><strong>Categories</strong><ul>${groups.map((c) => `<li><a href="#${catId(c.id)}">${esc(c.title)} (${c.guides.length})</a></li>`).join('')}</ul></nav>
  ${groups.map((c) => `<section class="sg-cat" id="${catId(c.id)}" aria-labelledby="${catId(c.id)}-h"><h2 id="${catId(c.id)}-h">${esc(c.title)}</h2><p class="sg-sub">${esc(c.blurb)}</p><div class="sg-rel">${c.guides.map(tile).join('')}</div></section>`).join('')}
  </main>${footer(guideCount, groups)}</div>`;
}

// One short video per SmartAgentSDR feature, in this site's colours (source: OpenHiggsBolt video/agentsdr-features).
function featureVideos(g) {
  if (![g.route, g.openRoute, g.slug].includes('agentsdr')) return '';
  const cards = agentsdrVideos.map((f) => `<div class="sg-card"><video controls preload="none" playsinline poster="/feature-videos/agentsdr/${f.id}.jpg" src="/feature-videos/agentsdr/${f.id}.mp4" aria-label="${esc(f.name)} video" style="display:block;width:100%;aspect-ratio:16/9;border-radius:10px;background:#000"></video><h3>${esc(f.name)}</h3><p>${esc(f.what)}</p></div>`).join('');
  return section('feature-videos', 'Every feature, on video', `${agentsdrVideos.length} short videos made from real screens with sample data. They have sound effects and no narration.`, `<div class="sg-grid">${cards}</div>`);
}

/** Body HTML of one demo page. The studio must have a video (demoVideo). */
export function renderDemoHtml(g, steps = [], guideCount = 0, groups = []) {
  const v = demoVideo(g);
  if (!v) return '';
  const len = clock(v.seconds);
  const open = esc(`/${g.openRoute || g.route}`);
  const guide = esc(`/studios/${encodeURIComponent(g.slug)}/`);
  const more = (groups.find((c) => c.id === g.category)?.guides || []).filter((x) => x.slug !== g.slug && demoVideo(x)).slice(0, 4);
  return `<div class="sg" data-demo="${esc(g.slug)}">${topBar()}<main class="sg-wrap">
  <nav class="sg-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/demos/">Studio demos</a> / <span aria-current="page">${esc(g.name)}</span></nav>
  <section class="sg-hero"><div>
    <span class="sg-eyebrow">Studio demo</span>
    <h1>${esc(g.name)} <em>Demo</em></h1>
    ${g.shortDescription ? `<p class="sg-tag">${esc(g.shortDescription)}</p>` : ''}
    <div class="sg-cta"><a class="sg-btn primary" href="${open}">Open ${esc(g.name)} →</a><a class="sg-btn ghost" href="${guide}">Read the full guide</a></div>
  </div><figure id="demo-video" class="sg-shot-video" style="margin:0"><div class="sg-tour"><video controls preload="none" playsinline poster="${esc(v.poster)}" src="${esc(v.src)}" aria-label="${esc(g.name)} demo video"></video><button type="button" class="sg-play" data-keep-fill aria-label="Play the ${esc(g.name)} demo, ${len}"></button><span class="sg-tour-len">VIDEO · ${len}</span></div></figure></section>
  ${steps.length ? section('steps', `${g.name} in three steps`, '', `<ol class="sg-steps">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`) : ''}
  ${featureVideos(g)}
  ${g.features.length ? section('features', `${g.name} features`, `${g.features.length} features, from the studio guide.`, g.features.map((f, i) => featureCard(g, f, i)).join('')) : ''}
  ${more.length ? section('more', 'More demos', '', `<div class="sg-rel">${more.map(tile).join('')}</div>`) : ''}
  <div class="sg-band"><h2>Try ${esc(g.name)} yourself</h2><p>Open the studio, or watch the demos for the other studios.</p>
  <div class="sg-cta"><a class="sg-btn primary" href="${open}">Open ${esc(g.name)}</a><a class="sg-btn ghost" href="/demos/">All studio demos</a></div></div>
  </main>${footer(guideCount, groups)}</div>`;
}

const crumbs = (o, extra = []) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Home', `${o}/`], ['Studio demos', `${o}/demos/`], ...extra].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) });

export function demosHubHead(origin, groups) {
  const o = String(origin || '').replace(/\/$/, '');
  const demos = groups.flatMap((c) => c.guides).filter(demoVideo);
  return {
    title: `Studio demos: watch every studio in action | ${SITE_NAME}`,
    description: `Video demos of ${demos.length} ${SITE_NAME} studios, grouped by category, each with a three-step summary and the studio's features.`,
    keywords: `ai video studio demos, ${SITE_NAME.toLowerCase()} demo`,
    canonical: `${o}/demos/`,
    image: `${o}/thumbnails/heroes/video.webp`,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Studio demos', url: `${o}/demos/`, mainEntity: { '@type': 'ItemList', itemListElement: demos.map((g, i) => ({ '@type': 'ListItem', position: i + 1, name: g.name, url: `${o}${demoHref(g.slug)}` })) } },
      crumbs(o),
    ],
  };
}

export function demoHead(g, origin) {
  const o = String(origin || '').replace(/\/$/, '');
  const abs = (p) => (/^https?:/.test(p) ? p : o + p);
  const v = demoVideo(g);
  if (!v) return null;
  const poster = abs(v.poster || g.thumbnail);
  const url = `${o}${demoHref(g.slug)}`;
  const description = `Watch a ${clock(v.seconds)} demo of ${g.name}. ${g.shortDescription}`.trim();
  return {
    title: `${g.name} Demo | ${SITE_NAME}`,
    description,
    keywords: `${g.name.toLowerCase()} demo, ${g.name.toLowerCase()} video`,
    canonical: url,
    image: poster,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'VideoObject', name: `${g.name} demo`, description, thumbnailUrl: poster, uploadDate: videoUploadDate(), duration: isoDuration(v.seconds), contentUrl: abs(v.src), embedUrl: url, inLanguage: 'en' },
      crumbs(o, [[`${g.name} demo`, url]]),
    ],
  };
}
