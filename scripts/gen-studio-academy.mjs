#!/usr/bin/env node
// Generates the "studio" Academy tracks (17-23) from data the app already has:
//   src/data/askKb/*.json (studio knowledge), askJourneys/*.json, guideVideos.json, guideScreenshots.json,
//   featureVideos.json and the example gallery (via buildGuides in studioGuides.core.js).
// Writes:
//   src/data/academy/studioCatalog.generated.js       tracks, lessons, templates, assets (appended to catalog.js)
//   src/data/academy/studioRichLessons.generated.js   Learn-tab lesson bodies (appended to lessons.js)
//   src/data/academy/studioRefs.generated.js          small route -> lesson map for Ask SmartVideo and the "Open studio" buttons
//   public/academy/<track>/raw/lessons|templates/*.md full lesson text ("Read full lesson") and the first-run checklists
// Run: node scripts/gen-studio-academy.mjs   (idempotent; output is deterministic)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGuides } from '../src/data/studioGuides.core.js';
import { getAssetsForStudio, EXAMPLE_ASSETS } from '../src/data/exampleGalleryAssets.js';
import { templateVideos } from '../src/data/templateVideoLibrary.js';
import { ACADEMY_ASSETS } from '../src/data/academy/catalog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const readJson = (p) => JSON.parse(rd(p));

// ---- inputs ---------------------------------------------------------------
const kbDir = path.join(root, 'src/data/askKb');
const kb = {};
for (const f of fs.readdirSync(kbDir)) if (f.endsWith('.json') && !f.startsWith('_')) kb[f.slice(0, -5)] = readJson(`src/data/askKb/${f}`);
const guides = buildGuides(kb, readJson('src/data/guideScreenshots.json'), { includeUnlisted: true }, readJson('src/data/guideVideos.json'), readJson('src/data/muapiStudioAppsMap.json'), readJson('src/data/featureVideos.json'));
const byRoute = Object.fromEntries(guides.map((g) => [g.route, g]));
const journeys = fs.readdirSync(path.join(root, 'src/data/askJourneys')).filter((f) => f.endsWith('.json')).sort().map((f) => readJson(`src/data/askJourneys/${f}`));
const baseCatalog = rd('src/data/academy/catalog.js');
const featureTimes = readJson('src/data/guideFeatureTimes.json'); // { slug: { featureId: [start, end] } }, from scripts/guide-videos/feature-times.mjs

// ---- track layout ---------------------------------------------------------
// Studios not listed here are skipped on purpose: video-analytics-retarget (already track 16), smart-video-studio (same studio as smartvid-studio).
const TRACKS = [
  { slug: '17-image-studios', title: 'Image Studios', order: 17, openRoute: 'image', summary: 'Learn every image studio: generate, edit, upscale, brand and shoot product and character images, with the tour video and screenshots for each.', routes: ['image', 'edit', 'influencer', 'character', 'brand', 'commercial', 'upscale', 'muapi-studio'] },
  { slug: '18-video-studios', title: 'Video Studios', order: 18, openRoute: 'video', summary: 'Learn every video studio: generate, direct, animate, voice, lip-sync and finish video, with the tour video and screenshots for each.', routes: ['video', 'cinema', 'cinema-template', 'storyboard', 'animate', 'avatar', 'lipsync', 'audio', 'effects', 'ai-vfx', 'videotools', 'media-hub'] },
  { slug: '19-quick-generators', title: 'Quick Generators', order: 19, openRoute: 'video', summary: 'The single-purpose generator pages: text, image or video in, image or video out.', routes: ['text-to-image', 'image-to-image', 'text-to-video', 'image-to-video', 'video-to-video', 'video-watermark'] },
  { slug: '20-brand-and-campaigns', title: 'Brand & Campaigns', order: 20, openRoute: 'commercial', summary: 'Set up your brand, shoot product photos, plan campaigns and personalize at scale.', routes: ['brand-dna', 'photo-studio', 'asset-edit', 'campaign', 'find-my-brand', 'personalizer'] },
  { slug: '21-agents-and-automation', title: 'AI Agents & Automation', order: 21, openRoute: 'video-agent', summary: 'Agents and tools that plan, build, edit, send and schedule video for you.', routes: ['video-agent', 'director', 'motion-director', 'viral', 'timeline', 'render', 'workbench', 'recorder', 'video-pages', 'website-builder', 'leadfinder', 'outreach', 'smart-video-scheduler', 'smartwarmupai', 'zackd'] },
  { slug: '22-getting-started-and-library', title: 'Getting Started & Your Library', order: 22, openRoute: 'templates', summary: 'Find apps, templates and inspiration, then keep everything you make organized.', routes: ['apps', 'explore', 'templates', 'academy', 'library', 'content-library'] },
  { slug: '23-start-to-finish-workflows', title: 'Start-to-Finish Workflows', order: 23, openRoute: 'video', summary: 'Click-by-click journeys that chain several studios together, from idea to finished video.', routes: [] },
];
const placed = new Set(TRACKS.flatMap((t) => t.routes));
const SKIPPED = new Set(['video-analytics-retarget', 'smart-video-studio']);
for (const g of guides) if (!placed.has(g.route) && !SKIPPED.has(g.route)) throw new Error(`Studio "${g.route}" is not placed in any Academy track; add it to TRACKS in gen-studio-academy.mjs`);
for (const t of TRACKS) for (const r of t.routes) if (!byRoute[r]) throw new Error(`Unknown studio route "${r}" in ${t.slug}`);

// ---- authored lesson text ------------------------------------------------
// scripts/studio-lessons/<track>.mjs default-exports { <studio route | journey id>: { title, summary, time, problem, concept[], steps[{ title, body, example?, expect, feature?, studio? }], launchIt[], exercises[] } }.
// `feature` is a guide feature id (see scripts/studio-lessons-features.mjs); `studio` is a studio route, needed in track 23 where steps span studios.
// When a studio or journey has authored text it replaces the mechanical mapping below; the rest is still generated.
const authored = {};
for (const f of fs.existsSync(path.join(root, 'scripts/studio-lessons')) ? fs.readdirSync(path.join(root, 'scripts/studio-lessons')).filter((x) => x.endsWith('.mjs')).sort() : []) {
  authored[f.slice(0, -4)] = (await import(`./studio-lessons/${f}`)).default || {};
}

// ---- helpers --------------------------------------------------------------
const s = (v) => (typeof v === 'string' ? v.trim() : '');
const arr = (v) => (Array.isArray(v) ? v : []);
const pad = (n) => String(n).padStart(2, '0');
const sentence = (t) => { const x = s(t); return x && !/[.!?]$/.test(x) ? `${x}.` : x; };
const trunc = (t, n) => { const x = s(t).replace(/\s+/g, ' '); return x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x; };
const minutes = (n) => `~${Math.max(10, Math.min(60, Math.round((5 + n * 2) / 5) * 5))} minutes`;
const stepLine = (t) => s(t).replace(/^\s*\d+[.)]\s*/, '');
const bullet = (t) => `- ${s(t)}`;
const numbered = (list) => list.map((t, i) => `${i + 1}. ${stepLine(t)}`).join('\n');
const nameOf = (route) => byRoute[route]?.name || route;
// Studios that match one of the generic Create With Smart Video recipes (src/lib/recipes/registry.js).
const RECIPE_BY_ROUTE = { commercial: 'create-ugc-ad', character: 'create-consistent-character', director: 'ai-campaign-planner' };
const MAX_SHOTS = 6;
const MAX_DEMOS = 3;
const hasBaseAsset = (id) => baseCatalog.includes(`"${id}"`);

function writeFile(rel, text) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
}
// Full text goes to public/ (what "Read full lesson" fetches). Lessons also get a short stub in src/content/ so Ask SmartVideo can
// link and cite them; the full studio content is already indexed from askKb, so duplicating it there would only bloat the index.
function writeCourseFile(trackSlug, kind, name, text, stub) {
  writeFile(`public/academy/${trackSlug}/raw/${kind}/${name}.md`, text);
  if (stub) writeFile(`src/content/academy/${trackSlug}/${kind}/${name}.md`, stub);
}
const stubMarkdown = (title, summary, covers) => `# ${title}\n\n> ${summary}\n\n## What this lesson covers\n\n${covers.map(bullet).join('\n')}\n`;
const asModule = (header, exports) =>
  `// AUTO-GENERATED by scripts/gen-studio-academy.mjs. Do not edit by hand.\n// ${header}\n\n` +
  Object.entries(exports).map(([k, v]) => `export const ${k} = ${JSON.stringify(v, null, 1)};\n`).join('\n');

// ---- markdown -------------------------------------------------------------
function lessonMarkdown(g) {
  const out = [`# ${g.name}`, ''];
  if (g.shortDescription) out.push(`> ${g.shortDescription}`, '');
  if (g.fullDescription || g.description) out.push('## What it is', '', s(g.fullDescription || g.description), '');
  if (g.bestFor) out.push(`**Best for:** ${s(g.bestFor)}`, '');
  if (g.whenToUse.length) out.push('## When to use it', '', ...g.whenToUse.map(bullet), '');
  if (g.keyFeatures.length) out.push('## Key features', '', ...g.keyFeatures.map(bullet), '');
  if (g.modes.length) out.push('## Modes', '', ...g.modes.map((m) => `- **${m.mode}**: ${s(m.description)}${m.useCase ? ` Use it for: ${s(m.useCase)}` : ''}`), '');
  if (g.features.length) {
    out.push('## Every feature, one by one', '');
    for (const f of g.features) {
      out.push(`### ${f.name}`, '', s(f.definition), '');
      if (f.whyToUse) out.push(`**Why use it:** ${s(f.whyToUse)}`, '');
      if (f.inputRequired) out.push(`**You need:** ${s(f.inputRequired)}`, '');
      if (f.restrictions) out.push(`**Watch out:** ${s(f.restrictions)}`, '');
    }
  }
  const steps = g.steps.length ? g.steps : g.gettingStarted;
  if (steps.length) out.push('## How to use it', '', numbered(steps), '');
  if (g.inputs.length) out.push('## Inputs', '', ...g.inputs.map((i) => `- **${i.name}**${i.required === false ? ' (optional)' : ''}: ${s(i.description || i.details || '')}`), '');
  if (g.outputs.length) out.push('## What you get', '', ...g.outputs.map(bullet), '');
  if (g.workflows.length) {
    out.push('## Example workflows', '');
    for (const w of g.workflows) out.push(`### ${w.title}`, '', numbered(arr(w.steps)), '');
  }
  if (g.useCases.length) {
    out.push('## Use cases', '');
    for (const u of g.useCases) out.push(`### ${u.title}`, '', s(u.description), '', ...(arr(u.steps).length ? [numbered(arr(u.steps)), ''] : []), ...(u.expectedOutput ? [`**Result:** ${s(u.expectedOutput)}`, ''] : []));
  }
  if (g.limitations.length) out.push('## Limits to know about', '', ...g.limitations.map((l) => `- **${l.limitation}**: ${s(l.impact)}${l.workaround ? ` Workaround: ${s(l.workaround)}` : ''}`), '');
  if (g.problems.length) {
    out.push('## Troubleshooting', '');
    for (const p of g.problems) out.push(`- **${p.problem}**${p.whyItHappens ? ` Why: ${s(p.whyItHappens)}` : ''}${p.howToFix ? ` Fix: ${s(p.howToFix)}` : ''}`);
    out.push('');
  }
  if (g.faqs.length) {
    out.push('## FAQ', '');
    for (const q of g.faqs) out.push(`**${s(q.question)}**`, '', s(q.answer), '');
  }
  if (g.tips.length) out.push('## Tips', '', ...g.tips.map(bullet), '');
  if (g.related?.length) out.push('## Related studios', '', ...g.related.map((r) => `- **${r.name}**: ${s(r.why || r.shortDescription)}${r.whenToMove ? ` Move there when: ${s(r.whenToMove)}` : ''}`), '');
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

function checklistMarkdown(g) {
  const steps = (g.steps.length ? g.steps : g.gettingStarted).map(stepLine).slice(0, 10);
  const out = [`# ${g.name}: First Run Checklist`, '', `**Goal:** make your first result in ${g.name} and know what to check before you move on.`, ''];
  out.push('## Before you start', '', '- [ ] Decide what you want to make, in one sentence:', '- [ ] Gather the inputs you need (images, video, audio or text):', '- [ ] Check your API keys are saved in Settings → API keys', '');
  if (steps.length) out.push('## Steps', '', ...steps.map((t) => `- [ ] ${t}`), '');
  if (g.outputs.length) out.push('## What you should see', '', ...g.outputs.map(bullet), '');
  out.push('## Notes for next time', '', '- Prompt or settings that worked:', '- What I would change:', '');
  return `${out.join('\n')}\n`;
}

function journeyMarkdown(j) {
  const out = [`# ${j.title}`, '', `> ${s(j.goal)}`, ''];
  if (j.bestFor) out.push(`**Best for:** ${s(j.bestFor)}`, '');
  if (arr(j.whatYouNeed).length) out.push('## What you need', '', ...j.whatYouNeed.map(bullet), '');
  out.push('## Steps', '');
  for (const st of arr(j.steps)) {
    out.push(`### Step ${st.n}: ${s(st.action)}`, '', `**Studio:** ${nameOf(st.studio)}`, '');
    if (arr(st.buttons).length) out.push(`**Buttons:** ${st.buttons.join(', ')}`, '');
    out.push(s(st.details), '');
    if (st.result) out.push(`**Result:** ${s(st.result)}`, '');
    if (st.handoff) out.push(`**Next:** ${s(st.handoff)}`, '');
  }
  if (arr(j.checkpoints).length) out.push('## Checkpoints', '', ...j.checkpoints.map(bullet), '');
  if (arr(j.troubleshooting).length) out.push('## Troubleshooting', '', ...j.troubleshooting.map((t) => `- **${s(t.problem)}** ${s(t.fix)}`), '');
  if (arr(j.tips).length) out.push('## Tips', '', ...j.tips.map(bullet), '');
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}


// A step's media: the feature's slice of the studio tour when its time range is known, else the feature screenshot.
function resolveStep(st, n, g) {
  const sg = st.studio ? byRoute[st.studio] : g;
  const f = sg?.features.find((x) => x.id === st.feature);
  const range = sg && st.feature ? featureTimes[sg.slug]?.[st.feature] : null;
  let media = null;
  if (sg?.tour && range) media = { type: 'clip', src: sg.tour.video, captions: sg.tour.captions, poster: f?.hasOwnScreenshot ? f.screenshot : sg.tour.poster, start: range[0], end: range[1], label: f?.name || sg.name };
  else if (f?.hasOwnScreenshot) media = { type: 'image', src: f.screenshot, label: f.name };
  return { n, title: s(st.title), body: s(st.body), ...(st.example ? { example: s(st.example) } : {}), expect: s(st.expect), ...(st.studio ? { studio: st.studio, studioName: nameOf(st.studio) } : {}), ...(media ? { media } : {}) };
}

// "Read full lesson" for a studio lesson, in the format of the earlier studio lessons: Problem, Concept, Do It as
// numbered steps with an example and what you should see, Launch It, Exercises, then the studio reference at the end.
function authoredMarkdown({ title, au, steps, trackTitle, referenceMd }) {
  const out = [`# ${title}`, '', `> ${s(au.summary)}`, '', `**Track:** ${trackTitle}  `, `**Time:** ${s(au.time)}  `, '**Prerequisites:** None', ''];
  out.push('## The Problem', '', s(au.problem), '', '## The Concept', '', ...arr(au.concept).map(bullet), '', '## Do It', '');
  for (const st of steps) {
    out.push(`### Step ${st.n}: ${st.title}`, '', st.body, '');
    if (st.example) out.push(`* *Example:* ${st.example}`);
    if (st.expect) out.push(`* *You should see:* ${st.expect}`);
    out.push('');
  }
  out.push('## Launch It', '', ...arr(au.launchIt).map(bullet), '', '## Exercises', '', ...arr(au.exercises).map(bullet), '');
  if (referenceMd) out.push('---', '', '## Reference', '', referenceMd.replace(/^# .*\n+(> .*\n+)?/, ''));
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}


// ---- finished-example demos -----------------------------------------------
// Up to MAX_DEMO_PICKS finished clips or images per lesson, written to a separate JSON the Academy loads lazily (never part of
// catalog.js). Pool: the template video library (only clips reviewed as having no visible logo or watermark) and the example
// gallery. A lesson without a sensible match gets none rather than off-topic clips.
const MAX_DEMO_PICKS = 12;
const MIN_DEMO_PICKS = 6;
const TALKING = ['talking', 'speaks', 'speaking', 'presenter', 'dialogue', 'interview', 'portrait', 'monologue', 'vlog'];
const MIX = ['Cinema', 'Action', 'Social', 'Animation', 'Commercial'];
// route (or journey id) -> { gallery: gallery studio ids, categories: template-library categories, keywords, mix, images }
const DEMO_RULES = {
  image: { images: true },
  'text-to-image': { images: true, imageKeywords: ['poster', 'illustration', 'art', 'cinematic', 'concept'] },
  'image-to-image': { images: true, imageKeywords: ['portrait', 'style', 'transformation', 'anime', 'character'] },
  influencer: { gallery: ['influencer'], categories: ['Fashion', 'Social'] },
  character: { gallery: ['character'], categories: ['Animation'] },
  commercial: { gallery: ['commercial'], categories: ['Commercial', 'Fashion'] },
  campaign: { categories: ['Commercial', 'Fashion'] },
  'photo-studio': { categories: ['Fashion', 'Commercial'] },
  video: { gallery: ['video'], mix: MIX },
  'text-to-video': { mix: MIX },
  'image-to-video': { mix: ['Animation', 'Cinema', 'Fashion', 'Action'] },
  'video-to-video': { mix: ['Action', 'VFX', 'Cinema', 'Animation'] },
  cinema: { gallery: ['cinema'], categories: ['Cinema'] },
  'cinema-template': { categories: ['Cinema', 'Action'] },
  storyboard: { categories: ['Cinema'], keywords: ['storyboard', 'scene', 'sequence'] },
  animate: { categories: ['Animation'] },
  avatar: { gallery: ['avatar'], keywords: TALKING },
  lipsync: { keywords: TALKING },
  audio: { gallery: ['audio'] },
  effects: { gallery: ['effects'], categories: ['VFX'] },
  'ai-vfx': { categories: ['VFX', 'Action'] },
  viral: { categories: ['Social'] },
  // Studios whose output is a finished picture or video a clip honestly stands for. Not listed (no finished media):
  // apps, content-library, leadfinder, smart-video-scheduler, smartwarmupai, website-builder,
  // find-my-brand, media-hub, video-watermark, recorder (it records you, so no clip stands for the result).
  edit: { images: true, imageKeywords: ['product', 'portrait', 'photo', 'headshot', 'fashion', 'lifestyle'] },
  upscale: { images: true, imageKeywords: ['detail', 'landscape', 'photograph', 'texture', 'architectural', 'macro'] },
  brand: { categories: ['Commercial', 'Fashion'] },
  'brand-dna': { categories: ['Commercial', 'Fashion'] },
  'asset-edit': { categories: ['Commercial', 'Fashion'] },
  personalizer: { categories: ['Commercial', 'Social'] },
  'muapi-studio': { mix: ['Cinema', 'Social', 'Animation', 'Commercial'] },
  audio: { keywords: ['music', 'dance', 'song', 'beat', 'singing', 'concert', 'rhythm', 'band'] },
  videotools: { categories: ['VFX', 'Social'] },
  director: { categories: ['Cinema', 'Social'] },
  timeline: { mix: ['Social', 'Cinema', 'Commercial'] },
  render: { categories: ['Commercial', 'Social'] },
  workbench: { categories: ['Animation', 'Social'] },
  'video-pages': { categories: ['Commercial', 'Social'] },
  outreach: { categories: ['Social'], keywords: ['ugc', 'review', 'testimonial', 'selfie', 'vlog', 'greeting'] },
  zackd: { categories: ['Animation', 'Cinema'] },
  // Pages whose content is the media itself: Explore and Templates show template clips, the Academy shows its own course clips,
  // and the Library holds generated results. `heading` replaces "Made with this studio" above the cards.
  explore: { mix: ['Cinema', 'Social', 'Animation', 'Commercial'], heading: 'What you find in Explore' },
  templates: { mix: ['Commercial', 'Social', 'Cinema', 'Fashion', 'Animation'], heading: 'Templates you can start from' },
  academy: { academy: true, heading: 'From the course' },
  library: { mix: ['Social', 'Commercial', 'Cinema', 'Animation'], heading: 'The kind of results you will collect here' },
  'video-agent': { categories: ['Animation'] },
  'motion-director': { categories: ['Animation'] },
  'explainer-promo': { categories: ['Animation'] },
  'photo-to-clip': { categories: ['Cinema', 'Animation'] },
  'product-ad': { categories: ['Commercial'] },
  'short-film': { categories: ['Cinema'] },
  'social-shorts': { categories: ['Social'] },
  'talking-video': { keywords: TALKING },
  'ugc-ad-batch': { categories: ['Social', 'Commercial'], keywords: ['ugc', 'review', 'unboxing', 'testimonial'] },
};
const demoUsage = new Map(); // example id -> lessons that already use it, so neighbouring lessons differ
const demoOf = (id, title, poster, video, seconds, kind, source) => ({ id, title: trunc(title, 70), poster, ...(video ? { video } : {}), ...(seconds ? { seconds: Math.round(seconds) } : {}), kind, source });
const imagePool = EXAMPLE_ASSETS.filter((a) => a.studio === 'image' && !a.videoSrc && a.thumbnail && !/infographic|thumbnail|patent|map of|comic|ui\/ux|web \/ ui|app \/ web|logo/i.test(`${a.title} ${a.category} ${(a.tags || []).join(' ')}`));
const library = templateVideos.filter((v) => v.branding === 'none' && v.videoSrc && v.posterSrc);

let lastHeading = null;
function pickDemos(key) {
  lastHeading = null;
  const rule = DEMO_RULES[key];
  if (!rule) return [];
  const scored = new Map();
  const add = (d, score) => { if (!scored.has(d.id) || scored.get(d.id).score < score) scored.set(d.id, { d, score }); };
  // Gallery examples tagged to this studio come first.
  for (const sid of rule.gallery || []) {
    for (const a of getAssetsForStudio(sid)) {
      const clip = Boolean(a.videoSrc);
      if (!a.thumbnail || (!clip && !rule.images)) continue;
      if (rule.images && clip) continue;
      // Gallery clips from outside sources show provider watermarks; only the Academy's own course clips are used. Template-library clips are reviewed for logos.
      if (clip && a.source !== 'academy') continue;
      add(demoOf(`g:${a.id}`, a.title || 'Example', a.thumbnail, clip ? a.videoSrc : '', 0, clip ? 'clip' : 'image', 'gallery'), 100);
    }
  }
  // Finished example images (the gallery's per-studio view is capped at 28, too small to keep five image lessons apart).
  if (rule.images) {
    const words = rule.imageKeywords || [];
    for (const a of imagePool) {
      const text = `${a.title || ''} ${a.category || ''} ${(a.tags || []).join(' ')}`.toLowerCase();
      const hits = words.filter((k) => text.includes(k)).length;
      if (words.length && !hits) continue;
      add(demoOf(`g:${a.id}`, a.title || 'Example', a.thumbnail, '', 0, 'image', 'gallery'), 100 + hits * 10);
    }
  }
  // The Academy's own course clips and images (tracks 01-15, shipped in public/academy).
  if (rule.academy) {
    const own = ACADEMY_ASSETS.filter((a) => a.src?.startsWith('/academy/') && /^\d\d-/.test(a.category || '') && Number(a.category.slice(0, 2)) <= 15);
    for (const a of own) {
      const clip = a.type === 'video' && a.videoSrc;
      add(demoOf(`a:${a.id}`, a.title, a.thumbnail || a.src, clip ? a.videoSrc : '', 0, clip ? 'clip' : 'image', 'academy'), clip ? 100 : 60);
    }
  }
  if (rule.categories || rule.mix || rule.keywords) {
    const cats = rule.categories || rule.mix || [];
    for (const v of library) {
      const text = `${v.title} ${(v.topics || []).join(' ')}`.toLowerCase();
      const hits = (rule.keywords || []).filter((k) => text.includes(k)).length;
      const ci = cats.indexOf(v.category);
      if (ci < 0 && !hits) continue;
      if (!cats.length && !hits) continue;
      add(demoOf(`t:${v.id}`, v.title, v.posterSrc, v.videoSrc, v.duration, 'clip', 'template'), 50 - Math.max(ci, 0) * 3 + hits * 10);
    }
  }
  let ranked = [...scored.values()].sort((a, b) => (b.score - (demoUsage.get(b.d.id) || 0) * 40) - (a.score - (demoUsage.get(a.d.id) || 0) * 40) || (a.d.id < b.d.id ? -1 : 1));
  if (rule.mix) {
    // Round-robin across the mix so a general lesson shows variety, not twelve cinematic clips.
    const lanes = rule.mix.map((c) => ranked.filter((x) => x.d.id.startsWith('t:') && library.find((v) => `t:${v.id}` === x.d.id)?.category === c));
    const gallery = ranked.filter((x) => x.d.id.startsWith('g:'));
    const out = [...gallery.slice(0, 3)];
    for (let i = 0; out.length < MAX_DEMO_PICKS && i < 40; i++) for (const lane of lanes) if (lane[i] && out.length < MAX_DEMO_PICKS) out.push(lane[i]);
    ranked = out;
  }
  const picks = ranked.slice(0, MAX_DEMO_PICKS).map((x) => x.d);
  if (picks.length < MIN_DEMO_PICKS) return [];
  for (const d of picks) demoUsage.set(d.id, (demoUsage.get(d.id) || 0) + 1);
  lastHeading = rule.heading || null;
  return picks;
}
const demoPicks = {}; // lessonId -> picks
const demoHeadings = {}; // lessonId -> heading, only where it differs from the default


// Steps that produce a result (generate, render, export, download, compare) show a finished example from the lesson's examples instead
// of a tour slice, which only ever shows the controls. Labeled as an example in the app; the learner's own result will differ.
const RESULT_STEP = /\b(generate|render|export|download|compare|result|publish)\b/i;
function attachResultExamples(steps, picks) {
  if (!steps || !picks?.length) return;
  let k = 0;
  for (const st of steps) {
    if (k >= 2 || k >= picks.length || !RESULT_STEP.test(st.title)) continue;
    const d = picks[k++];
    st.media = { type: 'example', kind: d.kind, poster: d.poster, ...(d.video ? { src: d.video } : {}), label: d.title };
  }
}

// ---- build ----------------------------------------------------------------
const tracks = [];
const lessons = [];
const templates = [];
const assets = [];
const rich = [];
const refs = {}; // route -> {track, lesson, why}
const apps = {}; // trackSlug -> {track_id, track_name, app_mapping}
const tourAssetByRoute = {};
const lessonIdByRoute = {};

function trackShell(t) {
  return { slug: t.slug, title: t.title, summary: t.summary, order: t.order, lessonIds: [], templateIds: [], assetIds: [] };
}

for (const t of TRACKS.filter((x) => x.routes.length)) {
  const track = trackShell(t);
  apps[t.slug] = { track_id: t.slug, track_name: t.title, app_mapping: {} };
  t.routes.forEach((route, i) => {
    const g = byRoute[route];
    const n = i + 1;
    const fileSlug = `${pad(n)}-${g.slug}`;
    const lessonId = `${t.slug}::${fileSlug}`;
    const templateId = `${t.slug}::${g.slug}-first-run`;
    lessonIdByRoute[route] = lessonId;
    const lessonAssets = [];
    const addAsset = (a) => { assets.push(a); lessonAssets.push(a.id); track.assetIds.push(a.id); };

    if (g.tour) {
      const id = `${t.slug}::${g.slug}-tour`;
      tourAssetByRoute[route] = id;
      addAsset({ id, title: `${g.name}: tour`, type: 'video', category: t.slug, src: g.tour.poster, thumbnail: g.tour.poster, captions: g.tour.captions, seconds: g.tour.seconds, lesson: lessonId, description: `A ${g.tour.seconds}-second guided tour of ${g.name}, narrated and captioned.`, tags: [t.slug, 'tour'], walkthrough: true, videoSrc: g.tour.video, gifSrc: g.tour.poster });
    }
    for (const v of g.videos) {
      if (!hasBaseAsset(`studio-guides::${v.id}`)) continue;
      lessonAssets.push(`studio-guides::${v.id}`); // already an Academy asset in track 16; reuse, do not duplicate
    }
    { const d = pickDemos(route); if (d.length) { demoPicks[lessonId] = d; if (lastHeading) demoHeadings[lessonId] = lastHeading; } }

    const au = authored[t.slug]?.[route];
    const shots = g.features.filter((f) => f.hasOwnScreenshot).slice(0, MAX_SHOTS);
    shots.forEach((f, k) => addAsset({ id: `${t.slug}::${g.slug}-shot-${k + 1}`, title: `${g.name}: ${f.name}`, type: 'image', category: t.slug, src: f.screenshot, thumbnail: f.screenshot, lesson: lessonId, description: trunc(f.definition, 180), tags: [t.slug, 'screenshot'] }));
    const summary = au?.summary || sentence(g.shortDescription || g.description);
    lessons.push({ id: lessonId, trackSlug: t.slug, order: n, title: au?.title || `${g.name}: ${trunc(g.shortDescription || 'a complete walkthrough', 80).replace(/\.$/, '')}`, summary, time: au?.time || minutes(g.features.length), prerequisites: 'None', rawPath: `/academy/${t.slug}/raw/lessons/${fileSlug}.md`, relatedTemplateIds: [templateId], relatedAssetIds: lessonAssets, openRoute: g.openRoute });
    templates.push({ id: templateId, trackSlug: t.slug, kind: 'studio-first-run', title: `${g.name}: First Run Checklist`, description: `A fill-in checklist for your first result in ${g.name}.`, lessonId, ...(RECIPE_BY_ROUTE[route] ? { recipeId: RECIPE_BY_ROUTE[route] } : {}), assetIds: lessonAssets, ctaLabel: RECIPE_BY_ROUTE[route] ? 'Create With Smart Video' : 'Use Template', rawPath: `/academy/${t.slug}/raw/templates/${g.slug}-first-run.md` });
    track.lessonIds.push(lessonId);
    track.templateIds.push(templateId);

    const doIt = (g.steps.length ? g.steps : g.gettingStarted).map(stepLine);
    const exercises = [
      ...g.workflows.slice(0, 2).map((w, k) => `${k === 0 ? 'Easy' : 'Medium'}: ${w.title}. ${arr(w.steps).map(stepLine).join(' ')}`),
      ...g.useCases.slice(0, 1).map((u) => `Hard: ${u.title}. ${s(u.description)} ${arr(u.steps).map(stepLine).join(' ')}`.trim()),
    ];
    rich.push({
      id: lessonId, slug: lessonId, order: n, title: lessons[lessons.length - 1].title, summary, time: lessons[lessons.length - 1].time, prerequisites: [],
      problem: [s(g.bestFor), g.whenToUse.length ? `Reach for ${g.name} when: ${g.whenToUse.slice(0, 2).map((w) => s(w).replace(/\.$/, '')).join('; ')}.` : ''].filter(Boolean).join(' '),
      concept: [s(g.fullDescription || g.description), ...g.modes.filter((m) => !g.features.some((f) => f.name.toLowerCase().startsWith(String(m.mode).toLowerCase()))).map((m) => `${m.mode} mode: ${s(m.description)}`), ...g.features.map((f) => `${f.name}: ${s(f.definition)}`)].filter(Boolean),
      doIt: doIt.length ? doIt : [s(g.howToUse)].filter(Boolean),
      launchTitle: 'Tips and limits',
      launchIt: [...g.tips.map(s), ...g.limitations.map((l) => `Limit: ${s(l.limitation)}. ${s(l.impact)}${l.workaround ? ` Workaround: ${s(l.workaround)}` : ''}`)],
      exercises,
      relatedTemplateIds: [templateId],
      relatedAssetIds: lessonAssets,
    });
    let mdSteps = null;
    if (au) {
      const r = rich[rich.length - 1];
      for (const k of ['problem', 'concept', 'doIt', 'launchIt', 'exercises']) if (au[k]?.length) r[k] = au[k];
      delete r.launchTitle;
      if (au.prerequisites) r.prerequisites = au.prerequisites;
      if (arr(au.steps).length) { mdSteps = au.steps.map((st, k) => resolveStep(st, k + 1, g)); attachResultExamples(mdSteps, demoPicks[lessonId]); r.steps = mdSteps; r.doIt = mdSteps.map((x) => x.title); }
    }
    refs[route] = { track: t.slug, lesson: fileSlug, why: `Full lesson with the tour video and screenshots: ${trunc(g.shortDescription, 110)}` };
    apps[t.slug].app_mapping[lessonId] = { app_id: `studio-${route}`, app_name: g.name, pageId: g.openRoute };

    writeCourseFile(t.slug, 'lessons', fileSlug, mdSteps ? authoredMarkdown({ title: lessons[lessons.length - 1].title, au, steps: mdSteps, trackTitle: t.title, referenceMd: lessonMarkdown(g) }) : lessonMarkdown(g), stubMarkdown(lessons[lessons.length - 1].title, summary, [...g.keyFeatures.slice(0, 5), 'The studio tour video, screenshots and a first-run checklist.']));
    writeCourseFile(t.slug, 'templates', `${g.slug}-first-run`, checklistMarkdown(g));
  });
  tracks.push(track);
}

// Workflow lessons (track 23): one per journey; tour videos of the studios involved.
{
  const t = TRACKS.find((x) => x.slug === '23-start-to-finish-workflows');
  const track = trackShell(t);
  apps[t.slug] = { track_id: t.slug, track_name: t.title, app_mapping: {} };
  journeys.forEach((j, i) => {
    const n = i + 1;
    const fileSlug = `${pad(n)}-${j.id}`;
    const lessonId = `${t.slug}::${fileSlug}`;
    const templateId = `${t.slug}::${j.id}-checklist`;
    { const d = pickDemos(j.id); if (d.length) { demoPicks[lessonId] = d; if (lastHeading) demoHeadings[lessonId] = lastHeading; } }
    const studios = [...new Set(arr(j.studios))];
    const assetIds = studios.map((r) => tourAssetByRoute[r]).filter(Boolean).slice(0, 6);
    const stepLines = arr(j.steps).map((st) => `Step ${st.n} in ${nameOf(st.studio)}: ${s(st.action)} ${s(st.details)}${st.result ? ` You should see: ${s(st.result)}` : ''}`.trim());
    const firstStudio = studios[0];
    const au = authored[t.slug]?.[j.id];
    const summary = au?.summary || sentence(j.goal);
    lessons.push({ id: lessonId, trackSlug: t.slug, order: n, title: au?.title || j.title, summary, time: au?.time || minutes(arr(j.steps).length * 2), prerequisites: 'None', rawPath: `/academy/${t.slug}/raw/lessons/${fileSlug}.md`, relatedTemplateIds: [templateId], relatedAssetIds: assetIds, openRoute: byRoute[firstStudio]?.openRoute || firstStudio });
    templates.push({ id: templateId, trackSlug: t.slug, kind: 'studio-first-run', title: `${j.title}: Checklist`, description: `Tick off each step of "${j.title}" and the checkpoints between them.`, lessonId, assetIds, ctaLabel: 'Use Template', rawPath: `/academy/${t.slug}/raw/templates/${j.id}-checklist.md` });
    track.lessonIds.push(lessonId);
    track.templateIds.push(templateId);
    track.assetIds.push(...assetIds);
    rich.push({
      id: lessonId, slug: lessonId, order: n, title: j.title, summary, time: lessons[lessons.length - 1].time, prerequisites: [],
      problem: [s(j.bestFor), `You will use: ${studios.map(nameOf).join(', ')}.`].filter(Boolean).join(' '),
      concept: [sentence(j.goal), ...arr(j.whatYouNeed).map((x) => `You need: ${s(x)}`)],
      doIt: stepLines,
      launchTitle: 'Checkpoints and fixes',
      launchIt: [...arr(j.checkpoints).map(s), ...arr(j.troubleshooting).map((x) => `${s(x.problem)} ${s(x.fix)}`), ...arr(j.tips).map(s)],
      exercises: [`Easy: run the first two steps with a simple idea and stop at the first checkpoint.`, `Medium: finish all ${arr(j.steps).length} steps and tick every checkpoint.`, `Hard: repeat the workflow with a different idea and compare the two results.`],
      relatedTemplateIds: [templateId],
      relatedAssetIds: assetIds,
    });
    let mdSteps = null;
    if (au) {
      const r = rich[rich.length - 1];
      r.title = lessons[lessons.length - 1].title;
      for (const k of ['problem', 'concept', 'doIt', 'launchIt', 'exercises']) if (au[k]?.length) r[k] = au[k];
      delete r.launchTitle;
      if (arr(au.steps).length) { mdSteps = au.steps.map((st, k) => resolveStep(st, k + 1, null)); attachResultExamples(mdSteps, demoPicks[lessonId]); r.steps = mdSteps; r.doIt = mdSteps.map((x) => x.title); }
    }
    apps[t.slug].app_mapping[lessonId] = { app_id: `journey-${j.id}`, app_name: nameOf(firstStudio), pageId: byRoute[firstStudio]?.openRoute || firstStudio };
    refs[`journey:${j.id}`] = { track: t.slug, lesson: fileSlug, why: `Step-by-step: ${j.title}.` };
    writeCourseFile(t.slug, 'lessons', fileSlug, mdSteps ? authoredMarkdown({ title: lessons[lessons.length - 1].title, au, steps: mdSteps, trackTitle: t.title, referenceMd: journeyMarkdown(j) }) : journeyMarkdown(j), stubMarkdown(j.title, summary, [`Studios used: ${studios.map(nameOf).join(', ')}.`, `${arr(j.steps).length} steps with checkpoints.`]));
    writeCourseFile(t.slug, 'templates', `${j.id}-checklist`, `${[`# ${j.title}: Checklist`, '', ...arr(j.steps).map((st) => `- [ ] Step ${st.n} (${nameOf(st.studio)}): ${s(st.action)}`), '', '## Checkpoints', '', ...arr(j.checkpoints).map((c) => `- [ ] ${s(c)}`), ''].join('\n')}\n`);
  });
  tracks.push(track);
}

// The studio "same lessons as" aliases used by Ask SmartVideo.
refs['smart-video-studio'] = refs['muapi-studio'];

writeFile('src/data/academy/studioCatalog.generated.js', asModule(`${tracks.length} tracks, ${lessons.length} lessons, ${templates.length} templates, ${assets.length} assets from the studio guides.`, { STUDIO_TRACKS: tracks, STUDIO_LESSONS: lessons, STUDIO_TEMPLATE_META: templates, STUDIO_ASSETS: assets }));
writeFile('src/data/academy/studioRichLessons.generated.js', asModule('Learn-tab bodies for the studio tracks.', { LESSONS_STUDIO: rich }));
writeFile('src/data/academy/studioRefs.generated.js', asModule('Small lookups: studio route -> Academy lesson, and lesson -> studio to open.', { STUDIO_LESSON_REFS: refs, STUDIO_APPS_DATA: apps }));
writeFile('src/data/academy/studioDemos.generated.json', `${JSON.stringify(Object.keys(demoHeadings).length ? { ...demoPicks, _headings: demoHeadings } : demoPicks)}\n`);
console.log(`[studio-academy] ${tracks.length} tracks, ${lessons.length} lessons, ${templates.length} templates, ${assets.length} assets`);
