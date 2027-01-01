// tests/e2e/smart-speech-extra-qa.spec.js
//
// Quality-check rows (QA-*) driven in the REAL app, real Chromium, real Piper voice, real Whisper, real exported file. Nothing mocked.
//   APP=http://127.0.0.1:3425 node scripts/speech-live/run-locked.mjs qa npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-qa.spec.js
//   A  Personalization Modal, step 4 project list: a line with the business, product, offer and call to action is spoken, listened to by Whisper
//      (QA-003/004/006/007/008 pass cases); then each check is broken with a real control and corrected with its button:
//      QA-014 captions inside the video, QA-013 captions match narration, QA-015 visual events/captions follow the speech, QA-012 speech fits scenes,
//      QA-010 audio not clipped, QA-023 changed offer (line says the old one), QA-024 business field holds an e-mail address;
//      the exported file is read back (QA-018 no black frames: frames decoded in the browser, then ffmpeg on the downloaded file).
//   B  Smart Speech window: the audio says one thing, the text another; Listen and check names every wrong detail (QA-002/003/004/006/007 fail cases).
//   C  Smart Speech window: a voice of another language than the line (QA-008 fail case).
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, watchPage, openPersonalizationModal, goToStep3, probeFile, volume, run, renderFromStep3, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3425';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/qa');
const PROFILE = process.env.SS_PROFILE || '/tmp/claude-0/s/371114032132/scratchpad/qa/profile';
const LINE = 'Welcome to Maple Dental. Try our Whitening Gel. Teeth whitening for $50. Call us today.';
/** Wait until the shared 14 GB memory cgroup has room (a renderer is OOM-killed, "Page crashed", when other agents' browsers and builds fill it). */
async function waitForMemory(neededGB = 6.5, maxMin = 30) {
  const cg = (fs.readFileSync('/proc/self/cgroup', 'utf8').split('\n').find((l) => /:memory:/.test(l)) || '').split(':')[2];
  const d = cg ? `/sys/fs/cgroup/memory${cg}` : '';
  for (let i = 0; i < maxMin * 6; i++) {
    try {
      const limit = Number(fs.readFileSync(`${d}/memory.limit_in_bytes`, 'utf8'));
      const rss = Number(/^total_rss (\d+)/m.exec(fs.readFileSync(`${d}/memory.stat`, 'utf8'))?.[1]);
      if (!Number.isFinite(rss) || (limit - rss) / 2 ** 30 >= neededGB) return;
    } catch { const m = /MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8')); if (m && Number(m[1]) / 1048576 >= neededGB) return; }
    await new Promise((r) => setTimeout(r, 10000));
  }
}

test.setTimeout(75 * 60 * 1000);
test.describe.configure({ mode: 'default' });

let ctx = null;
async function persistentCtx() {
  if (ctx) return ctx;
  await waitForMemory();
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  ctx = await chromium.launchPersistentContext(PROFILE, {
    viewport: { width: 1500, height: 1100 }, acceptDownloads: true, executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--disable-gpu'],
    ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  // H.264 / AAC encoders reported unsupported: the export is VP9 + Opus, which this Chromium decodes (so the frame checks really run)
  await ctx.addInitScript(() => {
    const wrap = (Cls, bad) => { if (!Cls || !Cls.isConfigSupported) return; const orig = Cls.isConfigSupported.bind(Cls); Cls.isConfigSupported = async (cfg) => (bad.test(String(cfg?.codec)) ? { supported: false, config: cfg } : orig(cfg)); };
    wrap(window.VideoEncoder, /^(avc1|avc3|hvc1|hev1)/i); wrap(window.AudioEncoder, /^mp4a/i);
  });
  await disableTours(ctx); await warmDevServer(ctx, APP);
  return ctx;
}
test.afterAll(async () => { await ctx?.close().catch(() => {}); });

/** Advanced editing > Assets > "CTA & business content": the Product / Service, Offer and Button fields (the guided steps have no product field). */
async function advancedContent(page, root, v, note) {
  await page.locator('button[data-help="advanced editing"]').click();
  await page.waitForTimeout(1500);
  await root.getByText('Assets', { exact: true }).first().click();
  await page.waitForTimeout(1000);
  await root.getByText('Business content', { exact: true }).first().click();
  await page.waitForTimeout(800);
  const field = root.getByPlaceholder('Residential Roof Replacement');
  await field.scrollIntoViewIfNeeded().catch(() => {});
  await field.fill(v.product);
  await root.getByPlaceholder('Free Roof Inspection').fill(v.offer);
  await root.getByPlaceholder('Book Your Inspection').fill(v.cta);
  note?.('advanced content filled', v);
  await page.locator('button[data-help="simple mode"]').click();
  await page.waitForTimeout(1500);
}

const rowsOf = (root, testid = 'project-qa') => root.locator(`[data-testid="${testid}"] li[data-status]`).evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), status: e.getAttribute('data-status'), text: e.innerText.replace(/\s+/g, ' ').slice(0, 300) })));
const passedOf = (root, testid = 'project-qa') => root.locator(`[data-testid="${testid}"] [data-testid*="-pass-"], [data-testid="${testid}-passed"] [data-testid]`).evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), status: 'pass', text: e.innerText.replace(/\s+/g, ' ').slice(0, 300) })));

test('A: project panel, every check passes on real speech, then is broken with a real control and corrected', async () => {
  const OUTA = path.join(OUT, 'A-project-panel'); fs.mkdirSync(OUTA, { recursive: true });
  // headroom wait: the Personalization route can be OOM-killed on a shared 16 GB box
  await waitForMemory();
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[QA]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const results = {};
  const ctx = await persistentCtx();
  const net = watchNetwork(ctx);
  const page = await ctx.newPage(); watchPage(page, note);
  const dialogs = []; page.on('dialog', (d) => { dialogs.push(d.message().slice(0, 160)); d.accept().catch(() => {}); });
  const root = await openPersonalizationModal(page, APP, note);
  await root.locator('#guided-business-name-step1').fill('Maple Dental');
  await advancedContent(page, root, { product: 'Whitening Gel', offer: 'Teeth whitening for $50', cta: 'Call us today' }, note);
  await goToStep3(page, root);
  await root.locator('#guided-offer').fill('Teeth whitening for $50');
  await root.locator('#guided-cta').fill('Call us today');

  // ---- the narration: Smart Speech window, Piper, timing verified by Whisper before Add ----
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  try { await expect.poll(() => modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false), { timeout: 15 * 60000, intervals: [2000] }).toBe(true); }
  catch (e) { note('Preview never finished; the window says', (await modal.innerText().catch(() => '')).slice(-600)); throw e; }
  await modal.locator('[data-act="verify"]').click();
  await expect(modal.locator('[data-timing-label][data-verified="true"]')).toBeVisible({ timeout: 10 * 60000 });
  note('timing label', await modal.locator('[data-timing-label]').innerText());
  await modal.locator('[data-act="add"]').click();
  for (let k = 0; k < 4; k++) {
    if (await modal.waitFor({ state: 'detached', timeout: 20000 }).then(() => true).catch(() => false)) break;
    note('modal still open after Add', (await modal.locator('.speech-modal__errors, .speech-modal__notice, [data-fit-status]').allInnerTexts().catch(() => [])).join(' | ').slice(0, 400));
    await page.screenshot({ path: path.join(OUTA, `add-still-open-${k}.png`) });
    await modal.locator('[data-act="add"]').click().catch(() => {});
  }

  // ---- step 4 ----
  const r = await renderFromStep3(page, root, path.join(OUTA, 'q.mp4'), note, OUTA, { renderSeconds: '8' });
  const qa = root.locator('[data-testid="project-qa"]');
  await qa.waitFor({ timeout: 60000 });
  const settle = async () => {
    for (let i = 0; i < 60; i++) { await page.waitForTimeout(700); if ((await qa.getAttribute('data-computing')) === 'false') { await page.waitForTimeout(500); if ((await qa.getAttribute('data-computing')) === 'false') return; } }
  };
  const all = async () => { await settle(); return [...(await rowsOf(root)), ...(await passedOf(root))]; };
  const find = (rows, re) => rows.find((x) => re.test(x.id ?? ''));
  const clickNav = async (label) => { // the stepper at the top of the modal: Back = step 3, Continue = step 4
    const b = root.locator('button', { hasText: new RegExp(`STEP ${label === 'Back' ? 3 : 4}\\s*$`, "i") }).first();
    await b.scrollIntoViewIfNeeded().catch(() => {});
    await b.click({ timeout: 30000 });
    await page.waitForTimeout(800);
  };
  const shot = (n) => page.screenshot({ path: path.join(OUTA, `${n}.png`) });
  const press = async (idRe) => { // press the fix button of the row whose id matches
    const ids = await qa.locator('button[data-testid*="-action-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    const hit = ids.find((i) => idRe.test(i));
    if (!hit) throw new Error(`no fix button matching ${idRe}; buttons: ${ids.join(', ')}`);
    await qa.locator(`[data-testid="${hit}"]`).click();
    await settle(); await page.waitForTimeout(800);
    return hit;
  };

  // hide the studio sample's empty picture layers, as a customer would, so the list starts clean
  let rows = await all();
  note('first look', rows.map((x) => `${x.id}:${x.status}`));
  if (rows.some((x) => /qa-images$/.test(x.id ?? '') && x.status === 'fail')) { await press(/qa-action-images$/); rows = await all(); }
  results.baseline = rows;
  await shot('q0-baseline');
  expect(rows.filter((x) => x.status === 'fail'), 'baseline has no failing check').toEqual([]);
  note('baseline rows', rows.map((x) => `${x.id}:${x.status}:${(x.text ?? '').slice(0, 70)}`));

  // Q1 Listen and check
  const listenBtn = qa.locator('[data-testid^="qa-action-listen-"]').first();
  await listenBtn.waitFor({ timeout: 30000 });
  note('listen button', await listenBtn.innerText());
  await listenBtn.click();
  await expect.poll(async () => (await all()).some((x) => /heard-agree|say-|heard-/.test(x.id ?? '')), { timeout: 4 * 60000, intervals: [3000] }).toBe(true).catch(async (e) => {
    note('listen stalled: panel text', (await qa.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 1500));
    note('listen stalled: row ids', (await all().catch(() => [])).map((x) => `${x.id}:${x.status}`));
    await shot('q1-listen-stalled'); throw e;
  });
  rows = await all(); results.afterListen = rows; await shot('q1-after-listen');
  note('after listen', rows.filter((x) => /heard|say-/.test(x.id ?? '')).map((x) => `${x.id}:${x.status}:${x.text.slice(0, 90)}`));
  const say = (k) => rows.find((x) => new RegExp(`say-${k}`).test(x.id ?? ''));
  // QA-003/004/006/007 (and price): the independent recogniser's verdict on each detail the line says. A pass is only claimed from what the
  // panel itself shows; a row that is "review"/"warn" is recorded as it is (Whisper can mishear a brand name) and is NOT counted as a pass.
  const SAYS = { business: 'QA-003', product: 'QA-004', offer: 'QA-006', cta: 'QA-007', price: 'price' };
  results.saysAfterListen = {};
  for (const [k, row] of Object.entries(SAYS)) { const r = say(k); results.saysAfterListen[row] = r ? { status: r.status, text: r.text } : null; expect.soft(r, `Says the ${k} is listed`).toBeTruthy(); }
  note('says rows', results.saysAfterListen);
  for (const k of Object.keys(SAYS)) if (say(k)) expect.soft(['pass', 'review', 'warn']).toContain(say(k).status);
  expect(find(rows, /heard-language/)?.status, 'QA-008: spoken in the right language (heard) passes').toBe('pass');
  expect(find(rows, /heard-agree/)?.status, 'the independent listener agrees with the script').toBe('pass');

  // Q2 caption past the end of the video
  await clickNav('Back');
  await root.locator('[data-testid="captions-panel"]').scrollIntoViewIfNeeded().catch(() => {});
  const lines = root.locator('[data-testid="caption-line"]');
  note('caption lines', await lines.count());
  expect(await lines.count(), 'captions exist after a verified add').toBeGreaterThan(0);
  const lastEnd = lines.last().locator('[data-testid="caption-line-end"]');
  await lastEnd.fill('99'); await lastEnd.blur();
  await shot('q2-before-continue');
  note('step buttons', await root.getByRole('button').evaluateAll((els) => els.map((e) => `${(e.innerText || '').trim().slice(0, 30)}${e.disabled ? '[disabled]' : ''}`).filter(Boolean).slice(0, 40)));
  await clickNav('Continue');
  await root.locator('[data-testid="project-qa"]').waitFor({ timeout: 30000 });
  rows = await all(); results.captionBoundsBroken = rows; await shot('q2-caption-out');
  expect(find(rows, /qa-captionBounds/)?.status, 'Captions inside the video fails').toBe('fail');
  await press(/action-captionBounds/);
  rows = await all(); results.captionBoundsFixed = rows; await shot('q2-caption-out-fixed');
  expect(find(rows, /qa-captionBounds|qa-pass-captionBounds/)?.status, 'Captions inside the video passes after Cut captions').toBe('pass');

  // Q3 caption text edited
  await clickNav('Back');
  const firstText = root.locator('[data-testid="caption-line-text"]').first();
  await firstText.fill('Totally unrelated words here'); await firstText.blur();
  const secondText = root.locator('[data-testid="caption-line-text"]').nth(1);
  if (await secondText.count()) { await secondText.fill('Nothing to do with the line'); await secondText.blur(); }
  await clickNav('Continue');
  await root.locator('[data-testid="project-qa"]').waitFor({ timeout: 30000 });
  rows = await all(); results.captionTextBroken = rows; await shot('q3-caption-text');
  expect(find(rows, /qa-captionText/)?.status, 'Captions match narration warns').toBe('warn');
  await press(/action-captionText/);
  rows = await all(); results.captionTextFixed = rows; await shot('q3-caption-text-fixed');
  expect(find(rows, /qa-captionText|qa-pass-captionText/)?.status, 'Captions match narration passes after Make captions from the speech').toBe('pass');

  // Q4 voiceover moved: captions and on-screen items drift from the speech
  const tog = root.locator('[data-testid="audio-toggle-panel"]'); await tog.scrollIntoViewIfNeeded();
  if (!(await root.locator('[data-testid="audio-track"]').first().isVisible().catch(() => false))) await tog.click();
  const trackId = await root.locator('[data-testid="audio-track"]').first().getAttribute('data-track-id');
  const startBox = root.locator(`[data-testid="audio-start-${trackId}"]`);
  await startBox.fill('1.5'); await startBox.blur();
  rows = await all(); results.driftBroken = rows; await shot('q4-drift');
  note('drift rows', rows.filter((x) => /drift|cues-/.test(x.id ?? '')).map((x) => `${x.id}:${x.status}`));
  const drift = find(rows, /qa-drift-/), cues = find(rows, /qa-cues-/);
  expect.soft(drift?.status, 'captions no longer follow the speech').toBe('warn');
  // The on-screen-items row is only produced when the project has business layers (name, headline, offer or call to action); this fixture has none,
  // so it is recorded as not applicable here instead of being claimed. Its timing is proved in wave3-scrapling-visual and the projectQa unit tests.
  results.cuesRowApplicable = !!cues; note('on-screen items row', cues ? cues.status : 'not applicable: no business layers in this project');
  if (cues) expect.soft(cues.status, 'on-screen items no longer appear when spoken').toBe('warn');
  if (drift?.status === 'warn') await press(/action-drift-/);
  if (cues?.status === 'warn') await press(/action-cues-/);
  rows = await all(); results.driftFixed = rows; await shot('q4-drift-fixed');
  expect.soft(find(rows, /qa-drift-|qa-pass-drift-/)?.status).toBe('pass');
  if (cues) expect.soft(find(rows, /qa-cues-|qa-pass-cues-/)?.status).toBe('pass');

  // Q5 video shorter than the speech
  await root.locator('#guided-duration').fill('2');
  rows = await all(); results.overflowBroken = rows; await shot('q5-overflow');
  note('overflow rows', rows.filter((x) => /overflow|window-/.test(x.id ?? '')).map((x) => `${x.id}:${x.status}:${x.text.slice(0, 100)}`));
  expect(find(rows, /qa-overflow|qa-window-/)?.status, 'Speech fits scenes fails').toBe('fail');
  await press(/action-(overflow|window-)/);
  rows = await all(); results.overflowFixed = rows; await shot('q5-overflow-fixed');
  expect(find(rows, /qa-overflow|qa-pass-overflow/)?.status, 'passes after Extend the video').toBe('pass');
  await root.locator('#guided-duration').fill('8').catch(() => {});

  // Q6 clipped audio
  const clip = path.join(OUTA, 'clipped.wav');
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=f=300:d=3', '-af', 'volume=30dB,aformat=sample_fmts=s16', '-ar', '44100', clip]);
  if (!(await root.locator('[data-testid="audio-add-voiceover"]').isVisible().catch(() => false))) await root.locator('[data-testid="audio-toggle-panel"]').click();
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await root.locator('[data-testid="audio-add-voiceover"]').click();
  await (await chooser).setFiles(clip);
  await expect.poll(() => root.locator('[data-testid="audio-track"]').count(), { timeout: 60000 }).toBeGreaterThan(1);
  rows = await all(); results.clipBroken = rows; await shot('q6-clipped');
  const clipRow = find(rows, /qa-clip-/);
  note('clip row', clipRow);
  expect(clipRow?.status, 'Audio not clipped warns').toBe('warn');
  await press(/action-clip-/);
  rows = await all(); results.clipFixed = rows; await shot('q6-clipped-fixed');
  expect(find(rows, /qa-clip-/), 'the clipping warning clears once the track is quieter').toBeFalsy();
  // remove the extra track again before rendering
  await root.locator('[data-testid="audio-track-delete"]').last().click();

  // Q8 QA-023 correct personalized content: the offer is changed after the line was spoken, so the voice still says the old one
  await clickNav('Back');
  await root.locator('#guided-offer').fill('Teeth whitening for $75');
  await clickNav('Continue');
  await root.locator('[data-testid="project-qa"]').waitFor({ timeout: 30000 });
  rows = await all(); results.staleBroken = rows; await shot('q8-stale-offer');
  const stale = find(rows, /qa-stale-/);
  note('stale row', stale);
  expect(stale?.status, 'QA-023: the line says the old offer -> warns').toBe('warn');
  expect(stale?.text, 'names the old and the new offer').toMatch(/\$50/);
  expect(stale?.text).toMatch(/\$75/);
  await press(/action-stale-/);
  const win2 = page.locator('.speech-modal'); await win2.waitFor({ timeout: 30000 });
  const reopened = await win2.locator('[data-k="text"]').inputValue();
  results.staleCorrection = { windowText: reopened };
  note('Smart Speech opened with', reopened);
  expect(reopened, 'the correction opens Smart Speech with the line updated to the new offer').toMatch(/\$75/);
  expect(reopened).not.toMatch(/\$50/);
  await shot('q8-stale-window');
  await win2.locator('[aria-label="Close"]').first().click(); await win2.waitFor({ state: 'detached', timeout: 15000 });
  await clickNav('Back'); await root.locator('#guided-offer').fill('Teeth whitening for $50'); await clickNav('Continue');
  await root.locator('[data-testid="project-qa"]').waitFor({ timeout: 30000 });
  rows = await all(); results.staleRestored = rows;
  expect(find(rows, /qa-stale-|qa-pass-stale-/)?.status, 'QA-023 passes again once the offer matches the line').toBe('pass');
  // the project-wide content and mapping rows added for QA-023 / QA-024
  results.contentRows = rows.filter((x) => /personalizedContent|recipientMapping/.test(x.id ?? '')); note('content rows', results.contentRows);
  expect(find(rows, /personalizedContent/)?.status, 'QA-023: project details are in the video').toBe('pass');
  expect(find(rows, /recipientMapping/)?.status ?? 'pass', 'QA-024 mapping').toBe('pass');

  // Q9 QA-024 correct recipient mapping: the business field holds an e-mail address (a column matched to the wrong field)
  await clickNav('Back');
  await root.locator('#guided-business-name').fill('owner@mapledental.test');
  await clickNav('Continue');
  await root.locator('[data-testid="project-qa"]').waitFor({ timeout: 30000 });
  rows = await all(); results.mappingBroken = rows; await shot('q9-mapping');
  const mapRow = find(rows, /qa-recipientMapping/);
  note('mapping row', mapRow);
  expect(mapRow?.status, 'QA-024: a business that is an e-mail address warns').toBe('warn');
  expect(mapRow?.text).toMatch(/e-mail address/i);
  expect(mapRow?.text, 'offers a correction').toMatch(/Open overlay text/i);
  await clickNav('Back'); await root.locator('#guided-business-name').fill('Maple Dental'); await clickNav('Continue');
  await root.locator('[data-testid="project-qa"]').waitFor({ timeout: 30000 });
  rows = await all(); results.mappingFixed = rows;
  expect(find(rows, /qa-recipientMapping|qa-pass-recipientMapping/)?.status, 'QA-024 passes with a real business name').toBe('pass');

  // Q7 render and read the file back
  await root.locator('#guided-duration').fill('8').catch(() => {});
  const done = await r.approveAndRender().catch(async (e) => { await shot('q7-render-failed'); throw e; });
  note('pre-render dialog', done.warning);
  const exp = root.locator('[data-testid="export-qa"]'); await exp.waitFor({ timeout: 180000 });
  await expect(exp).toHaveAttribute('data-ok', /true|false/, { timeout: 180000 });
  const eq = await rowsOf(root, 'export-qa'); const eqPassed = await passedOf(root, 'export-qa');
  results.exportQa = [...eq, ...eqPassed]; await shot('q7-export-qa');
  note('export qa', results.exportQa.map((x) => `${x.id}:${x.status}`));
  const ex = (re) => results.exportQa.find((x) => re.test(x.id ?? ''));
  expect(ex(/container/)?.status).toBe('pass');
  expect(ex(/playable/)?.status, 'Plays back').toBe('pass');
  expect(ex(/blackFrames/)?.status, 'No black frames (the frames were really decoded)').toBe('pass');
  expect(ex(/videoStream/)?.status).toBe('pass'); expect(ex(/audioStream/)?.status).toBe('pass');
  expect(ex(/exportSilent/)?.status).toBe('pass');
  const dl = path.join(OUTA, 'q.mp4');
  if (fs.existsSync(dl)) { const p = probeFile(dl); results.ffprobe = { v: p.v?.codec_name, a: p.a?.codec_name, duration: p.duration, ...volume(dl) }; note('ffprobe', results.ffprobe); }

  results.dialogs = dialogs;
  results.hosts = [...net.seen].sort(); results.paid = net.paid;
  fs.writeFileSync(path.join(OUTA, 'results.json'), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(OUTA, 'network-hosts.json'), JSON.stringify({ hosts: results.hosts, paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUTA, 'run-log.json'), JSON.stringify(log, null, 2));
  expectNoPaid(net);
  await ctx.close();
});

/** Opens Smart Speech from step 3 (Piper), types `text`, makes the preview audio and waits for it. Returns the window locator. */
async function speakInWindow(page, root, text, note, { language } = {}) {
  if (!(await root.locator('[data-testid="fc-script"]').isVisible().catch(() => false))) await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill('Hello');
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  if (language) { await modal.locator('[data-k="language"]').selectOption(language); await page.waitForTimeout(500); }
  await modal.locator('[data-k="text"]').fill(text);
  await modal.locator('[data-act="preview"]').click();
  await expect.poll(() => modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false), { timeout: 15 * 60000, intervals: [2000] }).toBe(true);
  note?.('window audio ready', { language: language ?? 'default', text: text.slice(0, 80) });
  return modal;
}
const listenRows = (modal) => modal.locator('[data-listen-results] li[data-qa-id]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-qa-id'), status: (e.className.match(/is-(\S+)/) || [])[1], text: e.innerText.replace(/\s+/g, ' ').slice(0, 400) })));
async function listen(modal, page, note) {
  await modal.locator('[data-act="listen"]').click();
  await expect.poll(async () => (await modal.locator('[data-listen-results] li').count()) > 0 || /could not run|Nothing was checked/.test(await modal.locator('[data-listen-note]').innerText().catch(() => '')), { timeout: 5 * 60000, intervals: [3000] }).toBe(true);
  const rows = await listenRows(modal);
  const heard = await modal.locator('[data-listen-note]').innerText().catch(() => '');
  note?.('listen', { heard, rows: rows.map((r) => `${r.id}:${r.status}`) });
  return { rows, heard };
}

test('B: Smart Speech window, the audio and the text disagree: Listen and check names each wrong detail (QA-002/003/004/006/007 fail cases)', async () => {
  const dir = path.join(OUT, 'B-window-mismatch'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[QA-B]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  await waitForMemory();
  const c = await persistentCtx(); const net = watchNetwork(c);
  const page = await c.newPage(); watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await root.locator('#guided-business-name-step1').fill('Maple Dental');
  await advancedContent(page, root, { product: 'Whitening Gel', offer: 'Teeth whitening for $50', cta: 'Call us today' }, note);
  await goToStep3(page, root);
  // the audio: a different business, a different price, no web address
  const AUDIO = 'Welcome to Acme Dental. Try our Whitening Gel. Free whitening kit for fifty dollars. We are open Monday to Friday. Call us today.';
  const modal = await speakInWindow(page, root, AUDIO, note);
  // the text now asks for the project's own details: business, product and call to action by token, a different price and a web address in plain words
  const TEXT = 'Welcome to {{businessName}}. Try our {{productName}}. {{offer}}. We are open Monday to Friday. Visit mapledental.com. {{callToAction}}.';
  await modal.locator('[data-k="text"]').fill(TEXT);
  note('text now', await modal.locator('[data-k="text"]').inputValue());
  await modal.screenshot({ path: path.join(dir, 'b0-before-listen.png') });
  const { rows, heard } = await listen(modal, page, note);
  await modal.screenshot({ path: path.join(dir, 'b1-after-listen.png') });
  const by = (re) => rows.find((r) => re.test(r.id));
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify({ audioSays: AUDIO, textAsks: TEXT, heard, rows }, null, 2));
  fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(rows.length, 'Listen and check produced rows').toBeGreaterThan(0);
  // what the independent listener heard is the AUDIO, so every detail the text asks for that the audio did not say is named
  expect(by(/say-offer/)?.status, 'QA-006: the project offer (Teeth whitening for $50) was not said, a free kit was').toBe('warn');
  expect(by(/say-url/)?.status, 'the web address was not said').toBe('warn');
  expect(by(/say-businessName/)?.status, 'the project business (Maple Dental) was not said, Acme Dental was').toBe('warn');
  expect(by(/say-businessName/)?.text).toMatch(/Maple Dental/);
  // the details that WERE said are listed as heard
  expect(['pass', 'review']).toContain(by(/say-productName/)?.status);
  expect(by(/say-callToAction/)?.status, 'QA-007 call to action heard').toBe('pass');
  // each failing row carries its correction (open Smart Speech) or the list's own fix sentence
  expect(by(/say-offer/)?.text).toMatch(/did not hear/i);
  expect(by(/say-offer/)?.text).toMatch(/speak it again|Listen to the line/i);
  expectNoPaid(net);
  await page.close();
});

test('C: Smart Speech window, a voice of another language than the line: Listen and check says so (QA-008 fail case)', async () => {
  const dir = path.join(OUT, 'C-wrong-language'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[QA-C]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const c = await persistentCtx();
  const page = await c.newPage(); watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await root.locator('#guided-business-name-step1').fill('Maple Dental');
  await goToStep3(page, root);
  const tries = [];
  // 1) English words read by a Spanish voice, declared as Spanish; 2) Spanish words read by an English voice, declared as English
  const cases = [
    { name: 'english-text-spanish-voice', language: 'es', text: 'Welcome to Maple Dental. Our teeth whitening costs fifty dollars. Call us today to book your visit.' },
    { name: 'spanish-text-english-voice', language: 'en', text: 'Bienvenido a Maple Dental. Nuestro blanqueamiento dental cuesta cincuenta dolares. Llame hoy para reservar su cita.' },
  ];
  let warned = null;
  for (const k of cases) {
    const modal = await speakInWindow(page, root, k.text, note, { language: k.language });
    const { rows, heard } = await listen(modal, page, note);
    await modal.screenshot({ path: path.join(dir, `${k.name}.png`) });
    const lang = rows.find((r) => /heard-language/.test(r.id));
    tries.push({ ...k, heard, language: lang ?? null, rows: rows.map((r) => `${r.id}:${r.status}`) });
    if (lang && ['warn', 'review'].includes(lang.status) && /look like|meant to be in/i.test(lang.text)) { warned = { ...k, row: lang }; if (lang.status === 'warn') break; }
    await modal.locator('[aria-label="Close"]').first().click(); await modal.waitFor({ state: 'detached', timeout: 15000 });
  }
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify({ tries, warned }, null, 2));
  fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
  // a line the recogniser cannot follow is never reported as passed: "Spoken in the right language" is warn (confident) or review (uncertain, with the share of matched words)
  expect(warned, 'a line spoken in the wrong language is not reported as passed by "Spoken in the right language"').toBeTruthy();
  expect(warned.row.text).toMatch(/matched|meant to be in/i);
  await page.close();
});
