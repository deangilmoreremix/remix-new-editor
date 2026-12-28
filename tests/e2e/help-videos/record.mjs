/* global process, console, document */
// Records the 12 help-video chapters of the Timeline Editor (Analytics, Publish, Leads, Alerts) on production as the QA account.
// One browser context (and one clip) per chapter, 1920x1080, from the test browser copy made by setup.mjs.
//   out/clips/NN-<id>.mp4   H.264 yuv420p, starts at the first step
//   out/chapters.json       {"file":"","chapters":[{"id","title","start":0,"end":<clip seconds>}]}
//   out/steps.json          {"steps":[{"chapter","step","start":<seconds from the clip start>}]}
//   out/failures/           a screenshot for every step that failed (the recording goes on)
// Env: CHAPTERS=id1,id2 records only those (other chapters' entries are kept). Narration lengths (optional):
// <dir>/narration/durations.json = {"<chapter>":{"<step>":seconds}}; each step is then held for that long + 0.5 s, else 900 ms.
// Usage: node tests/e2e/help-videos/record.mjs    (setup.mjs first, cleanup.mjs after)
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium, dir, out, SITE, CONTACTS, CONTACTS_B, contactsCsv } from './config.mjs';
import { VIEW, OVERLAY, sleep, caption, glide, point, typeInto, wheel, skipWelcome, tab, installLeadListAuth, captureRest, rest, readJson } from './lib.mjs';

const setup = readJson(`${dir}/setup.json`, null);
if (!setup?.stages?.viewers) { console.log('Run setup.mjs first (setup.json is missing or incomplete).'); process.exit(2); }
const prefsBefore = readJson(`${dir}/prefs-before.json`, null);
const durations = readJson(`${dir}/narration/durations.json`, {});
const only = (process.env.CHAPTERS || '').split(',').map((s) => s.trim()).filter(Boolean);
for (const d of ['clips', 'raw', 'failures', 'downloads']) fs.mkdirSync(`${out}/${d}`, { recursive: true });
fs.writeFileSync(`${dir}/sample-contacts-b.csv`, contactsCsv(CONTACTS_B));

const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const videoId = setup.video.id;

/** A leaf label for a control by its data-help key. */
const H = (page, key) => page.locator(`[data-help="${key}"]`);
const selectBy = async (page, loc, label) => { await point(page, loc, { pause: 500 }); await loc.filter({ visible: true }).first().selectOption({ label }); };
const sub = (page, name) => page.locator('button').filter({ hasText: new RegExp(`${name}\\s*$`) }).filter({ visible: true }).first();
/** The widest visible svg: the retention chart (the first svg on the page is a header icon). */
const chartSvg = async (page) => {
  const all = page.locator('svg').filter({ visible: true }); const n = await all.count(); let best = all.first(); let w = 0;
  for (let i = 0; i < n; i++) { const b = await all.nth(i).boundingBox().catch(() => null); if (b && b.width > w) { w = b.width; best = all.nth(i); } }
  return best;
};
const download = async (page, locator, name) => {
  const wait = page.waitForEvent('download', { timeout: 15000 });
  await glide(page, locator);
  const d = await wait;
  await d.saveAs(`${out}/downloads/${name}`);
};

// ------------------------------------------------------------------------------------------------ chapter bodies
// Each body gets { page, step, h, api } and starts on the project's Edit tab (the prelude opened the project). Nothing here can
// send anything: glide() refuses send/submit/generate/follow-up/post/connect controls, and the steps never press them.
const openTab = (page, name) => glide(page, tab(page, name));
const analyticsView = (page, v) => glide(page, H(page, `analytics view ${v}`));
const analyticsTab = (page, t) => glide(page, H(page, `analytics tab ${t}`));
const scrollDown = (page, n = 480) => wheel(page, n, 990, 700);
const scrollUp = (page, n = 3000) => wheel(page, -n, 990, 700);

const CHAPTERS = [
  { id: 'analytics-views', title: 'The four views of Analytics', body: async ({ page, step }) => {
    await step('open-analytics', 'Analytics: what happened after you published', async () => { await openTab(page, 'Analytics'); await sleep(2500); });
    await step('view-analytics', 'Analytics: plays, watch time, clicks and leads', async () => { await point(page, H(page, 'analytics view analytics')); await scrollDown(page, 400); await sleep(1200); await scrollUp(page); });
    await step('view-audience', 'Audience: new and returning viewers', async () => { await analyticsView(page, 'audience'); await sleep(2500); await scrollDown(page, 400); await sleep(1200); await scrollUp(page); });
    await step('view-retarget', 'Retarget: follow-ups suggested from what viewers did', async () => { await analyticsView(page, 'retarget'); await sleep(2500); });
    await step('view-alerts', 'Alerts: your alert history and settings', async () => { await analyticsView(page, 'alerts'); await sleep(2500); });
    await step('back-to-retarget', 'Back to Retarget for the last stop', async () => { await analyticsView(page, 'retarget'); await sleep(1500); });
    await step('create-follow-up', 'Create follow-up starts a personalised video. It is only a suggestion, so we stop here', async () => { await point(page, H(page, 'retarget create followup'), { pause: 1500 }); });
  } },

  { id: 'analytics-overview', title: 'The Overview report', body: async ({ page, step }) => {
    await step('open-overview', 'Analytics > Overview: the headline numbers', async () => { await openTab(page, 'Analytics'); await sleep(2500); await analyticsView(page, 'analytics'); await sleep(1500); });
    for (const [name, key, say] of [
      ['tile-plays', 'video plays', 'Video plays: how many times playback started'],
      ['tile-unique-viewers', 'unique viewers', 'Unique viewers: different people, counted anonymously'],
      ['tile-completion', 'completion rate', 'Completion rate: sessions that reached the end'],
      ['tile-watch-time', 'avg watch time', 'Average watch time per viewing session'],
      ['tile-cta-clicks', 'cta clicks', 'CTA clicks: clicks on your buttons'],
      ['tile-leads', 'leads captured', 'Leads captured: forms and email gates sent'],
    ]) await step(name, say, async () => { await point(page, H(page, `analytics stat ${key}`), { pause: 900 }); });
    await step('plays-chart', 'Plays over time, one point a day', async () => { await scrollDown(page, 480); await sleep(1500); await scrollUp(page); });
    await step('period-buttons', 'The period buttons change every number: Today, 7, 30 or 90 days', async () => {
      for (const label of ['30 days', '90 days', 'Today', '7 days']) { await glide(page, page.locator('[data-help="analytics period"]').filter({ hasText: new RegExp(`^${label}$`) })); await sleep(900); }
    });
    await step('custom-range', 'Custom: pick your own first and last day', async () => { await glide(page, page.locator('[data-help="analytics period"]').filter({ hasText: /^Custom$/ })); await sleep(1800); await glide(page, page.locator('[data-help="analytics period"]').filter({ hasText: /^7 days$/ })); });
  } },

  { id: 'analytics-engagement', title: 'Engagement and the retention curve', body: async ({ page, step }) => {
    await step('open-engagement', 'Analytics > Engagement: where viewers stay or leave', async () => { await openTab(page, 'Analytics'); await sleep(2000); await analyticsTab(page, 'engagement'); await sleep(2500); });
    await step('retention-curve', 'The retention curve: share of sessions reaching each point', async () => { await point(page, await chartSvg(page), { pause: 1500 }); });
    await step('read-the-dips', 'A dip is where people stop watching', async () => {
      const svg = await chartSvg(page); const b = await svg.boundingBox();
      if (b) for (const f of [0.2, 0.45, 0.6, 0.9]) { await page.mouse.move(b.x + b.width * f, b.y + b.height * 0.5, { steps: 20 }); await sleep(700); }
    });
    await step('forms-and-buttons', 'Forms and buttons are marked along the curve', async () => { await scrollDown(page, 300); await sleep(600); const chip = page.getByText('List Builder wall', { exact: false }); if (await chip.count()) await point(page, chip, { pause: 1500 }); });
    await step('section-list', 'The most engaged sections, from the video itself', async () => { await scrollDown(page, 600); await sleep(1800); });
    await step('jump-to-section', 'Press a section to jump the preview to it', async () => {
      const s = H(page, 'analytics section'); if (await s.count()) await glide(page, s.nth(Math.min(5, (await s.count()) - 1))); await sleep(1800);
    });
  } },

  { id: 'analytics-heatmaps', title: 'Heatmaps', body: async ({ page, step }) => {
    await step('open-heatmaps', 'Analytics > Heatmaps: where viewers click, watch and scroll', async () => { await openTab(page, 'Analytics'); await sleep(2000); await analyticsTab(page, 'heatmaps'); await sleep(2500); await scrollDown(page, 120); });
    for (const [name, key, say] of [
      ['type-click', 'click', 'Click heatmap: where viewers click'],
      ['type-cta', 'cta', 'CTA performance: which buttons get clicked'],
      ['type-video-engagement', 'engagement', 'Video engagement: where in the video people watch'],
      ['type-scroll', 'scroll', 'Scroll depth: how far down the page they go'],
    ]) await step(name, say, async () => { await glide(page, H(page, `heatmap type ${key}`)); await sleep(1800); });
    await step('filter-device', 'Filter by device: phone, tablet or desktop', async () => { await selectBy(page, H(page, 'heatmap device'), 'Mobile'); await sleep(1800); await selectBy(page, H(page, 'heatmap device'), 'All devices'); await sleep(900); });
    await step('filter-button', 'On the click heatmap, narrow it to one button', async () => {
      await glide(page, H(page, 'heatmap type click')); await sleep(900);
      const sel = H(page, 'heatmap cta'); const labels = await sel.locator('option').allInnerTexts();
      if (labels.length > 1) await selectBy(page, sel, labels[1]); await sleep(1800); await selectBy(page, sel, labels[0]);
    });
    await step('export-csv', 'Export CSV saves the figures shown. Small samples stay hidden', async () => { await download(page, H(page, 'heatmap export csv'), 'heatmap.csv'); await sleep(900); });
    await step('print-report', 'Print report opens the print dialog or Save as PDF (not pressed here)', async () => { await point(page, H(page, 'heatmap print'), { pause: 1800 }); });
  } },

  { id: 'analytics-demo-videos', title: 'Demo videos and the sample report', body: async ({ page, step }) => {
    await step('open-analytics', 'Analytics starts with three demo videos', async () => { await openTab(page, 'Analytics'); await sleep(3000); });
    await step('open-a-demo', 'Press a demo to open its sample report. The numbers are examples', async () => { await glide(page, H(page, 'analytics demo video').first()); await sleep(3000); await scrollDown(page, 520); await sleep(1800); await scrollUp(page); });
    await step('demo-heatmaps', 'The demo has retention and heatmaps filled in', async () => { await analyticsTab(page, 'heatmaps').catch(() => {}); await sleep(2500); await scrollUp(page); });
    await step('close-the-demo', 'Press the demo again to close it', async () => { await glide(page, H(page, 'analytics demo video').first()); await sleep(1800); });
    await step('remove-demo-videos', 'Remove demo videos hides the samples once you do not need them', async () => { await glide(page, H(page, 'analytics demo remove')); await sleep(2200); });
    await step('show-demo-videos', 'A small link stays: Show demo videos brings them back', async () => { await glide(page, H(page, 'analytics demo show')); await sleep(2200); });
  } },

  { id: 'publish-share-leads', title: 'Publish: Share & Leads', body: async ({ page, step }) => {
    await step('open-publish', 'Publish > Share & Leads', async () => { await openTab(page, 'Publish'); await sleep(2000); await glide(page, sub(page, 'Share & Leads')); await sleep(2500); });
    await step('publish-state', 'The video is live. Update published video applies new edits, Unpublish takes it offline', async () => { await point(page, H(page, 'leads publish button'), { pause: 1500 }); await point(page, H(page, 'leads unpublish'), { pause: 1200 }); });
    await step('copy-link', 'Copy the public link to share it', async () => { await point(page, H(page, 'leads share link'), { pause: 900 }); await glide(page, H(page, 'leads copy').first()); await sleep(1200); });
    await step('custom-link', 'A custom link: your business name and a video name', async () => {
      await typeInto(page, H(page, 'leads link business'), 'acme-studio'); await sleep(900); await point(page, H(page, 'leads link save'), { pause: 1200 });
      await H(page, 'leads link business').first().fill('');
    });
    await step('custom-domain', 'Optional: your own domain, connected and verified for you', async () => {
      const d = H(page, 'leads link domain'); if (!(await d.count())) throw new Error('the domain field is not on this screen'); await point(page, d, { pause: 1800 });
    });
    await step('tracked-link', 'A tracked link: choose where you share it and name the campaign', async () => {
      await selectBy(page, H(page, 'leads link preset'), 'Newsletter'); await typeInto(page, H(page, 'leads link campaign'), 'spring-sale'); await sleep(900);
      await point(page, H(page, 'leads tracked link'), { pause: 2000 });
    });
    await step('qr-end-card', 'Add QR end card puts a QR code to this page in the last seconds of the video', async () => { await glide(page, H(page, 'leads qr card')); await sleep(2500); });
  } },

  { id: 'publish-social', title: 'Publish: Social', body: async ({ page, step }) => {
    await step('open-social', 'Publish > Social: choose a video', async () => { await openTab(page, 'Publish'); await sleep(2500); await glide(page, sub(page, 'Social')); await sleep(2500); });
    await step('choose-source', 'Your exports, your media pool or ready-made template videos', async () => { await glide(page, H(page, 'publish social source templates')); await sleep(2500); });
    await step('filter-by-shape', 'Filter by shape: landscape, portrait or square', async () => { const a = H(page, 'publish social aspect').filter({ visible: true }).first(); await point(page, a, { pause: 500 }); const opts = await a.locator('option').allInnerTexts(); const want = opts.find((o) => o.includes('9:16')) || opts[1]; await a.selectOption({ label: want }); await sleep(2200); await a.selectOption({ label: opts[0] }); await sleep(1200); });
    await step('pick-a-video', 'Press a video card to hand it to the social publishing screen', async () => { await glide(page, H(page, 'publish social video')); await sleep(5000); });
    await step('stop-before-posting', 'Networks, caption and thumbnail are chosen on the next screen. We stop before posting anything', async () => { await sleep(2500); });
  } },

  { id: 'publish-contacts', title: 'Publish: Contacts', body: async ({ page, step }) => {
    await step('open-contacts', 'Publish > Contacts: everyone you can reach, in one list', async () => { await openTab(page, 'Publish'); await sleep(2500); await glide(page, sub(page, 'Contacts')); await sleep(2500); });
    await step('import-csv', 'Import CSV: a file with an Email column (name and company are optional)', async () => {
      const chooser = page.waitForEvent('filechooser', { timeout: 10000 });
      await glide(page, H(page, 'publish contacts import')); await (await chooser).setFiles(`${dir}/sample-contacts-b.csv`); await sleep(2500);
    });
    await step('filter-by-source', 'Filter by where each contact came from', async () => {
      for (const k of ['imported', 'leads', 'all']) { await glide(page, H(page, `publish contacts source ${k}`)); await sleep(1500); }
    });
    await step('search', 'Search by name, email or company', async () => { await typeInto(page, H(page, 'publish contacts search'), 'chen'); await sleep(1800); await H(page, 'publish contacts search').first().fill(''); });
    await step('download-csv', 'Download CSV saves the contacts you are looking at', async () => { await download(page, H(page, 'publish contacts export'), 'contacts.csv'); await sleep(900); });
  } },

  { id: 'publish-email', title: 'Publish: Email (MailerLite)', body: async ({ page, step }) => {
    await step('open-email', 'Publish > Email: add your contacts to MailerLite', async () => { await openTab(page, 'Publish'); await sleep(2500); await glide(page, sub(page, 'Email')); await sleep(2500); });
    await step('step-1-connect', 'Step 1 needs your own MailerLite API token (Integrations > API). Not entered in this video', async () => { await point(page, H(page, 'publish email token'), { pause: 2500 }); });
    await step('step-2-who', 'Step 2: choose who gets it. Only contacts with an email are used', async () => { for (const k of ['imported', 'all']) { await point(page, H(page, `publish email audience ${k}`), { pause: 1500 }); } });
    await step('step-3-link', 'Step 3: the video link saved on each contact. It must start with https://', async () => { await point(page, H(page, 'publish email link'), { pause: 2500 }); });
    await step('step-4-add', 'Step 4 adds the contacts to MailerLite once connected. It never sends an email; you send the campaign in MailerLite', async () => { await point(page, H(page, 'publish email send'), { pause: 3000 }); });
  } },

  { id: 'leads-table', title: 'The Leads table', body: async ({ page, step, api }) => {
    await step('open-leads', 'Publish > Share & Leads: the leads this video collected', async () => { await openTab(page, 'Publish'); await sleep(2000); await glide(page, sub(page, 'Share & Leads')); await sleep(3500); await scrollDown(page, 240); await sleep(1200); });
    await step('totals-and-chart', 'Totals, sign-up rate and leads per day', async () => { await point(page, H(page, 'leads kpi total'), { pause: 1200 }); await point(page, H(page, 'leads chart'), { pause: 1200 }); });
    await step('filter-by-form', 'Filter by form', async () => { await glide(page, H(page, 'leads form chip').last()); await sleep(1500); await glide(page, H(page, 'leads form chip').first()); });
    await step('filter-by-status', 'Filter by follow-up status', async () => { await glide(page, H(page, 'leads status chip').nth(1)); await sleep(1500); await glide(page, H(page, 'leads status chip').first()); });
    await step('sort-by-score', 'Score sorts high to low, then low to high, then newest first', async () => { for (let i = 0; i < 3; i += 1) { await glide(page, H(page, 'leads sort score')); await sleep(1400); } });
    await step('search-leads', 'Search the answers', async () => { await typeInto(page, H(page, 'leads search'), 'riley'); await sleep(1800); await H(page, 'leads search').first().fill(''); await sleep(600); });
    await step('set-status', 'Mark each lead New, Contacted, Qualified, Won or Lost', async () => { await selectBy(page, H(page, 'leads status').first(), 'Contacted'); await sleep(1800); });
    await step('add-a-tag', 'Tag a lead with a short word. Only you see tags', async () => { const t = H(page, 'leads tag add').first(); await typeInto(page, t, 'webinar'); await t.press('Enter'); await sleep(1800); });
    await step('write-a-note', 'A private note on the lead', async () => {
      await glide(page, H(page, 'leads note').first()); await sleep(900);
      await typeInto(page, H(page, 'leads note text'), 'Asked about pricing, call on Friday'); await sleep(900); await glide(page, H(page, 'leads note save')); await sleep(1500);
    });
    await step('merge-repeats', 'Merge repeat sign-ups shows one row per email per form', async () => { const m = H(page, 'leads merge'); if (!(await m.count())) throw new Error('no repeat sign-ups, so the merge switch is not offered'); await glide(page, m); await sleep(1500); });
    await step('download-buttons', 'Download the list as CSV or Excel (local files)', async () => { await point(page, H(page, 'leads csv'), { pause: 1200 }); await download(page, H(page, 'leads csv'), 'leads.csv'); await sleep(900); await download(page, H(page, 'leads xlsx'), 'leads.xlsx'); await sleep(900); });
  } },

  { id: 'personal-links', title: 'Personal links', body: async ({ page, step }) => {
    // Personal links are made from the contact profiles of the Personalize screens (a separate list from the Contacts tab).
    // The test browser gets the three sample contacts as profiles (browser storage only; nothing is sent anywhere).
    await page.evaluate((rows) => {
      const now = new Date().toISOString();
      const profiles = rows.map(([name, email, company], i) => ({ id: `help-demo-${i + 1}`, name, contact: { name, email, company }, company: { name: company }, createdAt: now, updatedAt: now }));
      localStorage.setItem('remix_contact_profiles', JSON.stringify(profiles));
    }, CONTACTS);
    await step('open-personal-links', 'Publish > Share & Leads > Personal links: one link per contact', async () => { await openTab(page, 'Publish'); await sleep(2000); await glide(page, sub(page, 'Share & Leads')); await sleep(3500); await scrollDown(page, 900); await sleep(1500); });
    await step('create-links', 'Create a link for each contact: each link opens the video filled with that person’s details', async () => { await glide(page, H(page, 'personal links sync')); await sleep(4000); });
    await step('copy-a-link', 'Copy link, then paste it into your message', async () => { await glide(page, H(page, 'personal links copy').first()); await sleep(1500); });
    await step('edit-a-link', 'Edit changes what this one link shows', async () => {
      await glide(page, H(page, 'personal links edit').first()); await sleep(1500);
      const f = page.locator('[data-help^="personal links"] input[type=text], input[data-personal-field]').filter({ visible: true }).first();
      if (await f.count()) await typeInto(page, f, 'Alex at Rivera Studio');
      await sleep(900); await glide(page, H(page, 'personal links save')); await sleep(1800);
    });
    await step('new-address', 'New link gives the person a new address. The old one stops working', async () => { await glide(page, H(page, 'personal links new').first()); await sleep(1200); await glide(page, H(page, 'personal links new').first()); await sleep(2000); });
    await step('turn-off', 'Turn off: the person sees nothing. Turn it on again any time', async () => { await glide(page, H(page, 'personal links toggle').first()); await sleep(2000); });
  } },

  { id: 'alert-preferences', title: 'Alert preferences', body: async ({ page, step }) => {
    const form = page.locator('form[data-prefs], form').filter({ has: page.locator('input[name=threshold]') }).first();
    await step('open-alerts', 'Analytics > Alerts: the history, then your preferences for every video', async () => { await openTab(page, 'Analytics'); await sleep(2500); await analyticsView(page, 'alerts'); await sleep(2500); await scrollDown(page, 900); await sleep(1200); });
    await step('alert-and-push-per-type', 'Alert shows it in the app; Push also sends it to your devices', async () => {
      const a = H(page, 'alerts type alert').nth(3); await glide(page, a); await sleep(1200); await glide(page, a); await sleep(900);
    });
    await step('push-needs-a-device', 'Push stays grey until push is turned on for this device (below)', async () => { await point(page, H(page, 'alerts type push').first(), { pause: 2000 }); });
    await step('quiet-hours', 'Quiet hours hold pushes and emails. Pick From, Until and a time zone', async () => {
      await glide(page, H(page, 'alerts quiet enable')); await sleep(800);
      await typeInto(page, H(page, 'alerts quiet from'), '22:00'); await typeInto(page, H(page, 'alerts quiet until'), '07:00');
      await selectBy(page, H(page, 'alerts quiet zone'), 'Europe/London'); await sleep(1500);
    });
    await step('thresholds', 'High-interest threshold and Hot-prospect score: higher means fewer alerts', async () => { await typeInto(page, H(page, 'alerts interest threshold'), '80'); await typeInto(page, H(page, 'alerts hot prospect score'), '120'); await sleep(1200); });
    await step('digest', 'Digest: a daily or weekly summary', async () => { await selectBy(page, H(page, 'alerts digest'), 'Weekly'); await sleep(1500); });
    await step('save-preferences', 'Save preferences stores this for your whole account', async () => { await glide(page, H(page, 'alerts save')); await sleep(2500); });
    await step('push-switch', 'Push on this device is a separate switch. We leave it off here', async () => { await scrollDown(page, 900); await point(page, H(page, 'alerts push pref'), { pause: 2200 }); });
    await step('test-notification', 'Send test notification appears once push is on for this device', async () => { await sleep(1500); });
  } },
];

// ------------------------------------------------------------------------------------------------ runner
const chaptersFile = `${out}/chapters.json`; const stepsFile = `${out}/steps.json`;
const prior = { chapters: readJson(chaptersFile, { chapters: [] }).chapters, steps: readJson(stepsFile, { steps: [] }).steps };
const failures = [];
const resultChapters = new Map(prior.chapters.map((c) => [c.id, c]));
const resultSteps = new Map(); for (const s of prior.steps) { (resultSteps.get(s.chapter) || resultSteps.set(s.chapter, []).get(s.chapter)).push(s); }

async function resetState(api) {
  // Make every take start from the same data: lead follow-up fields, personal links, alert preferences.
  try { await rest(api, 'PATCH', `video_leads?project_id=eq.${encodeURIComponent(videoId)}`, { status: 'new', notes: '', tags: [] }, 'return=minimal'); } catch (e) { console.log('  (lead reset skipped:', e.message.slice(0, 80), ')'); }
  try { await rest(api, 'DELETE', `video_personalizations?video_id=eq.${encodeURIComponent(videoId)}`, undefined, 'return=minimal'); } catch (e) { console.log('  (personal links reset skipped:', e.message.slice(0, 80), ')'); }
  if (prefsBefore) { try { await rest(api, 'POST', 'retarget_preferences?on_conflict=clerk_user_id', prefsBefore, 'resolution=merge-duplicates,return=minimal'); } catch (e) { console.log('  (prefs reset skipped:', e.message.slice(0, 80), ')'); } }
}

for (const [index, chapter] of CHAPTERS.entries()) {
  if (only.length && !only.includes(chapter.id)) continue;
  const nn = String(index + 1).padStart(2, '0');
  const name = `${nn}-${chapter.id}`;
  console.log(`\n== ${name}`);
  fs.rmSync(`${out}/raw/${name}`, { recursive: true, force: true });
  const ctx = await browser.newContext({ viewport: VIEW, storageState: `${dir}/world.json`, recordVideo: { dir: `${out}/raw/${name}`, size: VIEW }, acceptDownloads: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE }).catch(() => {});
  await ctx.addInitScript(OVERLAY);
  await installLeadListAuth(ctx);
  const page = await ctx.newPage();
  const api = captureRest(page);
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  const recStart = Date.now();
  // Prelude (cut from the clip): load the project and get past the welcome card.
  await page.goto(setup.project.url, { waitUntil: 'domcontentloaded' });
  await sleep(7000); await skipWelcome(page);
  await resetState(api);
  await sleep(500);

  let clipStart = null; const stepsOut = [];
  const step = async (stepName, say, fn) => {
    const began = Date.now();
    if (clipStart === null) clipStart = began;
    console.log(`  - ${stepName}`);
    stepsOut.push({ chapter: chapter.id, step: stepName, start: Math.round((began - clipStart) / 10) / 100 });
    if (say) await caption(page, say);
    try { await fn(); } catch (e) {
      const msg = String(e.message || e).split('\n')[0];
      failures.push(`${chapter.id}/${stepName}: ${msg}`);
      console.log(`    ! ${stepName} failed: ${msg}`);
      await page.screenshot({ path: `${out}/failures/${chapter.id}--${stepName}.png` }).catch(() => {});
      await page.keyboard.press('Escape').catch(() => {});
    }
    const spoken = durations[chapter.id]?.[stepName];
    await sleep(spoken ? Math.max(900, spoken * 1000 + 500 - (Date.now() - began)) : 900);
  };
  await caption(page, '');
  try { await chapter.body({ page, step, api }); } catch (e) { failures.push(`${chapter.id}: ${String(e.message).split('\n')[0]}`); console.log(`  chapter stopped: ${e.message.split('\n')[0]}`); }
  await sleep(600);
  const trim = Math.max(0, (clipStart ?? Date.now()) - recStart) / 1000;
  const video = await page.video().path();
  await ctx.close();
  if (chapter.id === 'alert-preferences' && prefsBefore) { // put the saved choices back right away; cleanup.mjs confirms it
    const b2 = await browser.newContext({ storageState: `${dir}/state.json` }); const p2 = await b2.newPage(); const api2 = captureRest(p2);
    await p2.goto(`${SITE}/timeline`, { waitUntil: 'domcontentloaded' }); await sleep(5000);
    await rest(api2, 'POST', 'retarget_preferences?on_conflict=clerk_user_id', prefsBefore, 'resolution=merge-duplicates,return=minimal').catch((e) => console.log('  prefs restore failed:', e.message)); await b2.close();
  }
  const clip = `${out}/clips/${name}.mp4`;
  fs.readdirSync(`${out}/clips`).filter((f) => f.endsWith(`-${chapter.id}.mp4`) && f !== `${name}.mp4`).forEach((f) => fs.rmSync(`${out}/clips/${f}`));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', trim.toFixed(2), '-i', video, '-an', '-vf', 'fps=30,scale=1920:1080,setsar=1', '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', clip]);
  const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', clip]).toString().trim());
  resultChapters.set(chapter.id, { id: chapter.id, title: chapter.title, start: 0, end: Math.round(seconds * 100) / 100 });
  resultSteps.set(chapter.id, stepsOut);
  console.log(`  clip ${name}.mp4 ${seconds.toFixed(1)} s`);
  const ordered = CHAPTERS.filter((c) => resultChapters.has(c.id));
  fs.writeFileSync(chaptersFile, JSON.stringify({ file: '', chapters: ordered.map((c) => resultChapters.get(c.id)) }, null, 1));
  fs.writeFileSync(stepsFile, JSON.stringify({ steps: ordered.flatMap((c) => resultSteps.get(c.id) || []) }, null, 1));
}
await browser.close();
console.log(failures.length ? `\n${failures.length} step(s) failed:\n${failures.join('\n')}` : '\nAll steps ran.');
