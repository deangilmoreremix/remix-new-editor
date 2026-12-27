#!/usr/bin/env node
// Prerenders the public studio guide pages after `vite build`:
//   dist/studios/index.html            hub
//   dist/studios/<slug>/index.html     one per studio
//   dist/demos/index.html, dist/demos/<slug>/index.html   demo pages (studios with a video)
//   dist/sitemap.xml, dist/robots.txt
//   src/data/studioGuideIndex.json   small index for the landing page
//                                    (`--index-only` writes just this)
// Each page is dist/index.html with that page's title, meta, canonical,
// Open Graph and JSON-LD in <head> and the full guide HTML in #app, so
// crawlers see all the content. The SPA then mounts and renders the same HTML.
//
// Site origin: SITE_URL, else Netlify's URL, else https://smartvid.app.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_NAME, buildGuides, groupByCategory } from '../src/data/studioGuides.core.js';
import { STUDIO_GOALS } from '../src/components/landing/studioGoals.js';
import { studioGoalsInner, STUDIO_GOALS_ATTRS } from '../src/components/landing/studioGoalsHtml.js';
import { studioGuidesFooterInner, STUDIO_GUIDES_FOOTER_ATTRS } from '../src/components/landing/studioGuidesFooterHtml.js';
import { LEGAL_PAGES } from '../src/data/legalPages.js';
import { renderSmartSocialHtml, smartsocialHead, SMARTSOCIAL_CSS, smartsocialIconLinksHtml } from '../src/components/guides/renderSmartSocial.js';
import { demoVideo, demoHead, demosHubHead, renderDemoHtml, renderDemosHubHtml } from '../src/components/guides/renderDemo.js';
import { GUIDE_CSS, LEGAL_CSS, videoUploadDate, renderGuideHtml, renderHubHtml, renderLegalHtml, legalHead, renderOutcomesHtml, outcomesHead, guideHead, headTagsHtml } from '../src/components/guides/renderGuide.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.resolve(root, process.argv.slice(2).find((a) => !a.startsWith('--')) || 'dist');
const origin = (process.env.SITE_URL || process.env.URL || 'https://smartvid.app').replace(/\/$/, '');

const kbDir = path.join(root, 'src/data/askKb');
const kb = {};
for (const f of fs.readdirSync(kbDir)) {
  if (f.endsWith('.json') && !f.startsWith('_')) kb[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(kbDir, f), 'utf8'));
}
const shots = JSON.parse(fs.readFileSync(path.join(root, 'src/data/guideScreenshots.json'), 'utf8'));
const videos = JSON.parse(fs.readFileSync(path.join(root, 'src/data/guideVideos.json'), 'utf8'));
const promos = JSON.parse(fs.readFileSync(path.join(root, 'src/data/promoVideos.json'), 'utf8'));
const appsMap = JSON.parse(fs.readFileSync(path.join(root, 'src/data/muapiStudioAppsMap.json'), 'utf8'));
const featureVideos = JSON.parse(fs.readFileSync(path.join(root, 'src/data/featureVideos.json'), 'utf8'));
const clipsManifest = JSON.parse(fs.readFileSync(path.join(root, 'src/data/timelineClips.json'), 'utf8'));
const guides = buildGuides(kb, shots, {}, videos, appsMap, featureVideos, clipsManifest, promos);
const groups = groupByCategory(guides);
const demoSteps = JSON.parse(fs.readFileSync(path.join(root, 'src/data/demoSteps.json'), 'utf8'));
const demos = guides.filter((g) => demoVideo(g));
const featuresTotal = guides.reduce((n, g) => n + g.features.length, 0);

// Small index for the landing page section (the full guide data is ~1MB).
const index = groups.map((c) => ({
  id: c.id, title: c.title, blurb: c.blurb,
  guides: c.guides.map((g) => ({ slug: g.slug, name: g.name, route: g.route, shortDescription: g.shortDescription, features: g.features.length, thumbnail: g.thumbnail })),
}));
const indexFile = path.join(root, 'src/data/studioGuideIndex.json');
const indexJson = JSON.stringify(index, null, 2) + '\n';
if (!fs.existsSync(indexFile) || fs.readFileSync(indexFile, 'utf8') !== indexJson) fs.writeFileSync(indexFile, indexJson);
if (process.argv.includes('--index-only')) {
  console.log(`[studio-guides] wrote index for ${guides.length} guides`);
  process.exit(0);
}

const templateFile = path.join(dist, 'index.html');
if (!fs.existsSync(templateFile)) {
  console.error(`[studio-guides] ${templateFile} not found: run vite build first (or pass the dist folder).`);
  process.exit(1);
}
const template = fs.readFileSync(templateFile, 'utf8');
if (!template.includes('<div id="app"></div>')) throw new Error('dist/index.html has no empty <div id="app"></div>');

function page(head, body) {
  const html = template
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+name="(title|description|keywords)"[^>]*>\s*/gi, '')
    .replace(/<meta\s+(property|name)="(og|twitter):[^"]*"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '')
    .replace(/<script type="application\/ld\+json" data-guide-ld>[\s\S]*?<\/script>\s*/gi, '')
    .replace(/<noscript data-studio-guides-static>[\s\S]*?<\/noscript>\s*/gi, '');
  return html
    .replace('</head>', `    ${headTagsHtml(head)}\n    <style id="studio-guide-css">${GUIDE_CSS}</style>\n  </head>`)
    .replace('<div id="app"></div>', `<div id="app">${body}</div>`);
}

// Legal pages: dist/privacy/index.html, dist/terms/index.html (content in src/data/legalPages.js).
function legalPage(p) {
  return page(legalHead(p, origin), renderLegalHtml(p, guides.length, groups)).replace('</style>', `${LEGAL_CSS}</style>`);
}

function write(rel, html) {
  const file = path.join(dist, rel, 'index.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

write('studios', page(guideHead(null, origin, groups), renderHubHtml(groups, guides.length)));
for (const p of Object.values(LEGAL_PAGES)) write(p.slug, legalPage(p));
// SmartSocial has its own icon: drop the app's favicon links from this page and add ours.
write('smartsocial', page(smartsocialHead(origin), renderSmartSocialHtml())
  .replace('</style>', `${SMARTSOCIAL_CSS}</style>`)
  .replace(/<link\s+rel="(?:shortcut )?icon"[^>]*>\s*/gi, '').replace(/<link\s+rel="apple-touch-icon"[^>]*>\s*/gi, '')
  .replace('</head>', `    ${smartsocialIconLinksHtml()}\n  </head>`));
write('outcomes', page(outcomesHead(origin, STUDIO_GOALS, groups), renderOutcomesHtml(STUDIO_GOALS, groups, videos.studios)));
for (const g of guides) write(`studios/${g.slug}`, page(guideHead(g, origin, groups), renderGuideHtml(g, guides.length, groups)));

write('demos', page(demosHubHead(origin, groups), renderDemosHubHtml(groups, guides.length)));
for (const g of demos) write(`demos/${g.slug}`, page(demoHead(g, origin), renderDemoHtml(g, demoSteps[g.slug], guides.length, groups)));

// Landing page: dist/index.html has an empty #app that the SPA fills, so crawlers that
// skip JavaScript would see none of the footer guide links. Add them as <noscript>
// (no flash for users; the SPA renders the same footer itself). The head also gets a
// real title/description/canonical/Open Graph and JSON-LD (index.html's are generic).
{
  // Idempotent: a rerun (for example with another SITE_URL) drops the blocks added last time and writes fresh ones.
  const base = template
    .replace(/<noscript data-studio-guides-static>[\s\S]*?<\/noscript>\s*/i, '')
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/gi, '');
  const goals = `<section ${STUDIO_GOALS_ATTRS}>${studioGoalsInner(index, STUDIO_GOALS, videos.studios)}</section>`;
  // The page's real message for crawlers that skip JS (wording from CinematicVideoHero.jsx).
  const intro = '<header class="py-16 px-4 text-center bg-[#020205]"><h1 class="text-4xl font-black text-white">Create Anything. Personalize Everything.</h1><p class="mt-4 text-lg text-gray-300">Create personalized cinematic images, videos, ads, characters, commercials and viral social media content with AI.</p></header>';
  const footer = `<noscript data-studio-guides-static>${intro}${goals}<footer ${STUDIO_GUIDES_FOOTER_ATTRS}>${studioGuidesFooterInner(index)}</footer></noscript>`;
  const featured = [...new Set(STUDIO_GOALS.flatMap((x) => x.slugs))].map((slug) => guides.find((g) => g.slug === slug)).filter(Boolean);
  const landingHead = {
    title: `${SITE_NAME}: ${guides.length} AI Video, Image and Marketing Studios`,
    description: `${SITE_NAME} is an all-in-one AI video and image platform: ${guides.length} studios and ${featuresTotal} features to generate, edit, upscale, brand and publish. Browse every studio guide with video tours.`,
    keywords: 'ai video generator, ai image generator, ai video studio, ai influencer, product video ai, ai upscaler, lip sync ai, smart video ai studio',
    canonical: `${origin}/`,
    image: `${origin}/thumbnails/heroes/video.webp`,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'Organization', name: SITE_NAME, url: `${origin}/` },
      { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: `${origin}/` },
      { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Featured studio guides',
        itemListElement: featured.map((g, i) => ({ '@type': 'ListItem', position: i + 1, name: g.name, url: `${origin}/studios/${g.slug}/` })) },
    ],
  };
  const stripped = base
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+name="(title|description|keywords)"[^>]*>\s*/gi, '')
    .replace(/<meta\s+(property|name)="(og|twitter):[^"]*"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '');
  fs.writeFileSync(templateFile, stripped
    .replace('</head>', `    ${headTagsHtml(landingHead)}\n  </head>`)
    .replace('<div id="app"></div>', `<div id="app"></div>\n    ${footer}`));
}

const today = new Date().toISOString().slice(0, 10);
// Trailing slashes: each guide is a folder with index.html, which the host serves at /studios/<slug>/.
const urls = [`${origin}/`, `${origin}/studios/`, `${origin}/outcomes/`, `${origin}/smartsocial/`, ...guides.map((g) => `${origin}/studios/${g.slug}/`), `${origin}/demos/`, ...demos.map((g) => `${origin}/demos/${g.slug}/`), ...Object.keys(LEGAL_PAGES).map((s) => `${origin}/${s}/`)];
fs.writeFileSync(path.join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>${u === `${origin}/` ? '1.0' : u.endsWith('/studios/') || u.endsWith('/outcomes/') ? '0.9' : /\/(privacy|terms)\/$/.test(u) ? '0.3' : '0.8'}</priority></url>`)
    .join('\n')}\n</urlset>\n`);

// Video sitemap: one entry per guide page, listing its tour video so it can appear in video results.
const xml = (v) => String(v ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const absUrl = (u) => (/^https?:/.test(u) ? u : origin + u);
const videoGuides = guides.filter((g) => g.tour);
fs.writeFileSync(path.join(dist, 'sitemap-video.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n${videoGuides
    .map((g) => `  <url><loc>${origin}/studios/${g.slug}/</loc><video:video><video:thumbnail_loc>${xml(/^\/guides\//.test(g.overview || '') ? origin + g.overview : absUrl(g.tour.poster))}</video:thumbnail_loc><video:title>${xml(`${g.name} tour`)}</video:title><video:description>${xml(`A captioned walkthrough of ${g.name}: ${g.shortDescription || g.description}`)}</video:description><video:content_loc>${xml(absUrl(g.tour.video))}</video:content_loc><video:duration>${g.tour.seconds}</video:duration><video:publication_date>${videoUploadDate()}</video:publication_date></video:video></url>`)
    .join('\n')}\n</urlset>\n`);

// llms.txt / llms-full.txt: a plain-text map of every studio guide for AI search and answer engines.
const llmsIntro = `# ${SITE_NAME}\n\n> ${SITE_NAME} is an all-in-one AI video and image platform: ${guides.length} studios and ${featuresTotal} features to generate, edit, upscale, brand and publish. Every studio has a feature guide with a video tour.\n`;
const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
fs.writeFileSync(path.join(dist, 'llms.txt'), `${llmsIntro}\n${groups
  .map((c) => `## ${c.title}\n\n${c.guides.map((g) => `- [${g.name}](${origin}/studios/${g.slug}/): ${one(g.shortDescription || g.description)}`).join('\n')}\n`)
  .join('\n')}\n## Optional\n\n- [All studio guides](${origin}/studios/)\n- [Studio demos](${origin}/demos/)\n- [Sitemap](${origin}/sitemap.xml)\n`);
fs.writeFileSync(path.join(dist, 'llms-full.txt'), `${llmsIntro}\n${guides
  .map((g) => `## ${g.name}\n\nURL: ${origin}/studios/${g.slug}/\n\n${one(g.description)}\n${g.bestFor ? `\nBest for: ${one(g.bestFor)}\n` : ''}\nFeatures:\n${g.features.map((f) => `- ${one(f.name)}: ${one(f.definition)}`).join('\n')}\n`)
  .join('\n')}`);

const robots = path.join(dist, 'robots.txt');
if (fs.existsSync(robots)) {
  let r = fs.readFileSync(robots, 'utf8').replace(/^Sitemap:.*sitemap\.xml\s*$/m, `Sitemap: ${origin}/sitemap.xml`);
  if (!/sitemap-video\.xml/.test(r)) r = r.replace(/^(Sitemap:.*)$/m, `$1\nSitemap: ${origin}/sitemap-video.xml`);
  fs.writeFileSync(robots, r);
}

console.log(`[studio-guides] wrote ${guides.length} guides + hub + ${demos.length} demos + sitemap (${urls.length} URLs) for ${origin}`);
