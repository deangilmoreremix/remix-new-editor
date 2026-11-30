/* global process, console, document, setTimeout */
// Records the Retarget demo as five scenes, one clip per scene plus one full cut:
//   01-attach          publish a real video with Retarget on and map its sections to interests
//   02-alert-level     choose when Retarget alerts you (High-interest threshold)
//   03-viewer          a signed-out viewer watches the whole video
//   04-stats           Analytics Overview, Engagement and the Retarget tab
//   05-alert-audience  the high-interest alert, then the Audience tab
// Usage: node tests/e2e/retarget-demo/record.mjs [workdir]   (see README.md; run signin.mjs first, cleanup.mjs after)
import fs from 'node:fs';
import { encodeAll } from './encode.mjs';
import { chromium, workDir, VIDEO, TITLE, SECTIONS, ALERT_THRESHOLD, sectionsText, durationSeconds } from './config.mjs';

const dir = workDir(process.argv[2]);
fs.mkdirSync(dir, { recursive: true });

// The real video that gets published (see config.mjs). Nothing is generated.
const clip = VIDEO;
if (!fs.existsSync(clip)) throw new Error(`Demo video not found: ${clip} (set RETARGET_DEMO_VIDEO)`);
const clipSeconds = durationSeconds(clip);
const out = `${dir}/out`;
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });

const VIEW = { width: 1920, height: 1080 };
const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Visible cursor + click ripple, injected on every navigation.
const OVERLAY = `(() => {
  const css = '.__cur{position:fixed;width:26px;height:26px;border-radius:50%;background:rgba(255,90,90,.45);border:2px solid rgba(255,40,40,.9);pointer-events:none;z-index:2147483647;transform:translate(-50%,-50%);left:-50px;top:-50px;transition:transform .08s}'
   + '.__cur.dn{transform:translate(-50%,-50%) scale(.75);background:rgba(255,40,40,.8)}'
   + '.__rip{position:fixed;width:44px;height:44px;border-radius:50%;background:rgba(234,88,12,.45);pointer-events:none;z-index:2147483646;transform:translate(-50%,-50%) scale(0);animation:__r .45s ease-out forwards}'
   + '@keyframes __r{to{transform:translate(-50%,-50%) scale(2.2);opacity:0}}'
   + '#__cap{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:1400px;padding:14px 28px;border-radius:14px;background:rgba(10,12,18,.88);border:1px solid rgba(200,255,0,.55);color:#fff;font:600 28px/1.3 Inter,system-ui,sans-serif;z-index:2147483647;pointer-events:none;text-align:center}';
  const init = () => {
    if (document.getElementById('__curstyle')) return;
    const st = document.createElement('style'); st.id = '__curstyle'; st.textContent = css; document.head.appendChild(st);
    const c = document.createElement('div'); c.className = '__cur'; c.id = '__cur'; document.body.appendChild(c);
  };
  window.addEventListener('mousemove', (e) => { init(); const c = document.getElementById('__cur'); if (c) { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; } }, true);
  window.addEventListener('mousedown', (e) => { init(); const c = document.getElementById('__cur'); c && c.classList.add('dn');
    const r = document.createElement('div'); r.className = '__rip'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.body.appendChild(r); setTimeout(() => r.remove(), 500); }, true);
  window.addEventListener('mouseup', () => { const c = document.getElementById('__cur'); c && c.classList.remove('dn'); }, true);
  document.addEventListener('DOMContentLoaded', init);
})();`;

const caption = (page, text) => page.evaluate((t) => {
  let el = document.getElementById('__cap');
  if (!el) { el = document.createElement('div'); el.id = '__cap'; document.body.appendChild(el); }
  el.textContent = t;
}, text).catch(() => {});

async function newScene(name, { signedIn }) {
  const ctx = await browser.newContext({
    viewport: VIEW,
    ...(signedIn ? { storageState: `${dir}/state.json` } : {}),
    recordVideo: { dir: `${out}/raw/${name}`, size: VIEW },
  });
  await ctx.addInitScript(OVERLAY);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  return { ctx, page };
}

// Glide the visible cursor to an element, then click it. Never clicks a control that can spend credits.
async function glide(page, locator, { pause = 450 } = {}) {
  const el = locator.filter({ visible: true }).first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  const label = ((await el.innerText().catch(() => '')) || '').trim();
  if (/create follow-up/i.test(label)) throw new Error('Refusing to click "Create follow-up": it can spend credits');
  const box = await el.boundingBox();
  if (!box) throw new Error('no bounding box for ' + locator);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 28 });
  await sleep(pause);
  await el.click();
}
// Scroll the Project Manager panel (it is shorter than the page) with the wheel.
async function wheel(page, total, x = 990, y = 800) {
  await page.mouse.move(x, y, { steps: 10 });
  const step = total < 0 ? -80 : 80;
  for (let d = 0; d < Math.abs(total); d += 80) { await page.mouse.wheel(0, step); await sleep(60); }
}
async function openPanel(page) {
  await page.goto('https://smartvid.app/timeline', { waitUntil: 'domcontentloaded' });
  await sleep(4500);
  const skip = page.getByRole('button', { name: /skip for now/i });
  if (await skip.isVisible().catch(() => false)) await skip.click();
}
// Published & analytics -> open the video (its tabs are Overview / Analytics / Audience / Retarget / Notifications ...), then go to `tab`.
// The card's primary button reads "Analytics", or "Retarget" once there are alerts to act on, so it is matched by class, not by name.
const CARD_OPEN = 'button.prj-primary';
async function openVideo(page, tab = 'Analytics') {
  await glide(page, page.getByText('Published & analytics', { exact: true }));
  await sleep(3000);
  await glide(page, page.locator(CARD_OPEN));
  await sleep(2500);
  await glide(page, page.getByText(tab, { exact: true }));
  await sleep(2500);
}

const results = {};
const scenes = [];
let watchUrl = null;

async function runScene(name, signedIn, fn) {
  const { ctx, page } = await newScene(name, { signedIn });
  const shot = (label) => page.screenshot({ path: `${out}/${name}-${label}.png` });
  let ok = true;
  try { await fn(page, shot); } catch (e) {
    ok = false; results[`${name}Error`] = String(e).slice(0, 300);
    await shot('error').catch(() => {});
  }
  const video = await page.video().path();
  await ctx.close();
  scenes.push({ name, video, ok });
  return ok;
}
const abort = async (why) => {
  results.aborted = why;
  console.log(JSON.stringify(results, null, 1));
  console.log('\nStopped early. Run cleanup.mjs to restore the alert threshold and delete the test project.');
  await browser.close();
  process.exit(2);
};

// ---------------- 01 attach: publish with Retarget on, map sections ----------------
await runScene('01-attach', true, async (page, shot) => {
  await openPanel(page);
  await caption(page, 'Step 1 · Publish a video with Retarget turned on');
  await sleep(1800);
  await glide(page, page.getByText('Published & analytics', { exact: true }));
  await sleep(1500);
  await glide(page, page.getByText('Add a video from elsewhere', { exact: true }));
  await sleep(1200);
  await glide(page, page.getByLabel('Title', { exact: true }));
  await page.getByLabel('Title', { exact: true }).pressSequentially(TITLE, { delay: 55 });
  await sleep(500);
  await page.getByLabel('Video file').setInputFiles(clip);
  await sleep(900);
  await glide(page, page.getByLabel('Sections'));
  await page.getByLabel('Sections').pressSequentially(sectionsText(), { delay: 22 });
  await sleep(1200);
  await caption(page, 'Sections tie parts of the video to interests Retarget can follow');
  await sleep(1800);
  await glide(page, page.getByRole('button', { name: 'Publish with Retarget' }));
  await page.getByText(/Published with Retarget on/).first().waitFor({ timeout: 90000 });
  await caption(page, 'Published with Retarget on. The video now has a public link');
  await sleep(2500);
  watchUrl = await page.locator('a[href*="/watch/"]').first().getAttribute('href');
  results.watchUrl = watchUrl;
  await shot('published');
  await caption(page, 'Open the video’s Retarget tab');
  await glide(page, page.locator(CARD_OPEN));
  await sleep(2500);
  await glide(page, page.getByText('Retarget', { exact: true }));
  await sleep(2500);
  await caption(page, 'Map each section to an interest Retarget can follow');
  await wheel(page, 900);
  await sleep(1500);
  for (const [i, sec] of SECTIONS.entries()) {
    const inp = page.locator(`input[data-label="${i}"]`);
    await glide(page, inp, { pause: 250 });
    await inp.pressSequentially(sec.label, { delay: 55 });
    await page.locator(`select[data-type="${i}"]`).selectOption(sec.type);
    await sleep(500);
  }
  await sleep(800);
  await glide(page, page.locator('[data-save-map]'));
  await sleep(2500);
  await shot('mapped');
});
if (!watchUrl) await abort('scene 01 did not publish the video');
if (watchUrl.startsWith('/')) watchUrl = 'https://smartvid.app' + watchUrl;

// ---------------- 02 alert level: when should Retarget alert you? ----------------
// The threshold is an ACCOUNT-WIDE setting. The previous value is saved to prefs-before.json so cleanup.mjs can restore it.
const ok2 = await runScene('02-alert-level', true, async (page, shot) => {
  await openPanel(page);
  await caption(page, 'Step 2 · Choose when Retarget alerts you');
  await openVideo(page, 'Notifications');
  await sleep(500);
  const form = page.locator('form[data-prefs]');
  if (await form.locator('input[name=email]').isChecked()) throw new Error('"Email alerts" is ON for this account; refusing to continue (no email may be sent)');
  const thr = form.locator('input[name=threshold]');
  const before = await thr.inputValue();
  fs.writeFileSync(`${dir}/prefs-before.json`, JSON.stringify({ interest_threshold: Number(before) }));
  await caption(page, `High-interest threshold: alert when a viewer’s interest score reaches ${ALERT_THRESHOLD} (default ${before})`);
  await glide(page, thr);
  await thr.press('Control+a');
  await thr.pressSequentially(String(ALERT_THRESHOLD), { delay: 150 });
  await sleep(1200);
  await glide(page, form.locator('button[type=submit]'));
  await page.waitForFunction(() => /saved/i.test(document.querySelector('[data-prefs-msg]')?.textContent || ''), null, { timeout: 20000 });
  results.thresholdSaved = { before: Number(before), after: ALERT_THRESHOLD };
  await sleep(2500);
  await shot('saved');
});
if (!ok2) await abort('scene 02 could not save the alert threshold');

// ---------------- 03 viewer: a signed-out viewer watches ----------------
await runScene('03-viewer', false, async (page, shot) => {
  const events = [];
  page.on('response', (r) => { if (/video-events/.test(r.url())) events.push(r.status()); });
  await page.goto(watchUrl, { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  await caption(page, 'Step 3 · A viewer opens the public link (no account needed)');
  await sleep(2500);
  await glide(page, page.getByRole('button', { name: 'Play video' }));
  await caption(page, 'Every play, watch and click is recorded for the owner');
  await sleep(Math.round((clipSeconds + 2.5) * 1000)); // the whole clip plays, then a short pause
  await shot('watched');
  // Stay on the page: the tracker ships the final watch time + completion on its normal 15s flush.
  try { await glide(page, page.getByText('What this page records', { exact: false }), { pause: 300 }); } catch { /* the disclosure is optional */ }
  await caption(page, 'The page is transparent about what it records');
  await sleep(17500);
  await shot('records');
  results.eventResponses = events;
});
await sleep(12000); // let the ingest function settle

// ---------------- 04 stats: Analytics + Retarget ----------------
await runScene('04-stats', true, async (page, shot) => {
  await openPanel(page);
  await caption(page, 'Step 4 · Back in the dashboard, the view shows up');
  await glide(page, page.getByText('Published & analytics', { exact: true }));
  await sleep(3500);
  await shot('panel');
  await glide(page, page.locator(CARD_OPEN));
  await sleep(2500);
  await glide(page, page.getByText('Analytics', { exact: true }));
  await sleep(3500);
  await caption(page, 'Overview: plays, unique viewers, completion, watch time');
  await wheel(page, 480);
  await sleep(2500);
  await shot('overview');
  await wheel(page, 480);
  await sleep(2000);
  await wheel(page, -960);
  await sleep(800);
  await caption(page, 'Engagement: where viewers stay');
  await glide(page, page.getByRole('button', { name: 'Engagement', exact: true }));
  await sleep(2500);
  await wheel(page, 480);
  await sleep(2500);
  await shot('engagement');
  await wheel(page, -480);
  await caption(page, 'Retarget: what this viewer was interested in');
  await glide(page, page.getByText('Retarget', { exact: true }));
  await sleep(3000);
  await shot('retarget');
  await wheel(page, 480);
  await sleep(2500);
});

// ---------------- 05 alert + audience ----------------
await runScene('05-alert-audience', true, async (page, shot) => {
  await openPanel(page);
  await caption(page, 'Step 5 · The viewing raised an alert');
  await openVideo(page, 'Notifications');
  const alert = page.getByText('High-interest viewers', { exact: true });
  // The alert is created on the viewer's final flush; if it is not listed yet, re-open the tab a few times.
  for (let i = 0; i < 4 && !(await alert.first().isVisible({ timeout: 4000 }).catch(() => false)); i += 1) {
    await page.getByText('Retarget', { exact: true }).filter({ visible: true }).first().click();
    await sleep(1500);
    await page.getByText('Notifications', { exact: true }).filter({ visible: true }).first().click();
  }
  await alert.first().waitFor({ timeout: 15000 });
  await caption(page, 'A high-interest alert with the viewer’s strongest interest and score');
  await sleep(3500);
  await shot('alert');
  await caption(page, 'Open the engagement view for this alert');
  await glide(page, page.getByRole('button', { name: 'View engagement' }));
  await page.getByText('Audience insights', { exact: true }).first().waitFor({ timeout: 20000 });
  await sleep(2500);
  await caption(page, 'Audience: viewer segments from the same viewing');
  await shot('audience');
  await wheel(page, 480);
  await sleep(2500);
  await caption(page, 'Interest in your topics: the sections mapped in Retarget');
  await shot('interests');
  await sleep(2500);
});

fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
await browser.close();

// ---------------- Encode one clip per scene, then join them into the full cut (see encode.mjs) ----------------
const failed = scenes.filter((s) => !s.ok);
if (failed.length) {
  console.log(JSON.stringify(results, null, 1));
  console.log(`\nScenes failed: ${failed.map((s) => s.name).join(', ')}. No clips were encoded. Run cleanup.mjs.`);
  process.exit(1);
}
Object.assign(results, encodeAll(out));
fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
console.log(JSON.stringify(results, null, 1));
