/* global process, console, localStorage, URL */
// Records the three "before Retarget" scenes, one clip each plus one joined cut. They end where Retarget turns on,
// so no viewing sessions are created:
//   01-editor-scenes    Timeline Editor: new project, add a video, split it into scenes, publish, map the scenes
//   02-library-retarget Library: open a finished video and choose Retarget (a sample video stands in for a studio result)
//   03-video-page       Video Pages: upload a video, design and publish a page, turn Retarget on for its video
// Usage: node tests/e2e/retarget-demo/record-before.mjs [workdir]   (run signin.mjs first, cleanup-before.mjs after)
// Safe by construction: nothing is generated, "Write the page with AI" and the lead form are never touched, no email is sent.
import fs from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { encodeAll } from './encode.mjs';
import { launch, sleep, caption, glide, point, wheel, openPanel, createRecorder } from './lib.mjs';
import { workDir, VIDEO, BEFORE } from './config.mjs';

const dir = workDir(process.argv[2]);
const out = `${dir}/before-out`;
// RETARGET_BEFORE_ONLY=03 records just that scene and keeps the other scenes' recordings in <out>/raw (a retake).
const only = (process.env.RETARGET_BEFORE_ONLY || '').split(',').filter(Boolean);
const want = (n) => !only.length || only.includes(n);
if (!only.length) fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// Input clips cut from the demo video (kept in <workdir>/inputs; delete them to cut again).
// Distinct, descriptive names, because the editor titles every scene after its file name.
const EDITOR_CLIP = `${dir}/inputs/Fashion shoot.mp4`;   // 24 s
const PAGE_CLIP = `${dir}/inputs/Studio look.mp4`;       // 12 s, +faststart so the page can read its length quickly
fs.mkdirSync(`${dir}/inputs`, { recursive: true });
const cut = (dst, ss, t) => {
  if (fs.existsSync(dst)) return;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(ss), '-t', String(t), '-i', VIDEO,
    '-c:v', 'libx264', '-crf', '24', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', dst]);
};
cut(EDITOR_CLIP, 0, 24);
cut(PAGE_CLIP, 14, 12);

const browser = await launch();
const { results, scenes, runScene: record } = createRecorder({ browser, dir, out });
const runScene = (name, ...rest) => (want(name.slice(0, 2)) ? record(name, ...rest) : Promise.resolve(true));
const abort = async (why) => {
  results.aborted = why;
  console.log(JSON.stringify(results, null, 1));
  console.log('\nStopped early. Run cleanup-before.mjs to remove what this run created.');
  await browser.close();
  process.exit(2);
};
const tab = (page, name) => page.locator('button.top-nav__tab').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) });

// Run order matters on the live account: the Library's Retarget button only opens the video's Retarget tab while no other video is
// published, so the Library scene goes first and its test project is removed before the next scene publishes anything.
const removeLibraryProject = () => {
  for (let i = 0; i < 3; i += 1) {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('./cleanup.mjs', import.meta.url)), dir], { encoding: 'utf8', env: { ...process.env, RETARGET_DEMO_TITLE: BEFORE.libraryPrompt }, timeout: 180000 });
    if (/FOUND_CARDS 0/.test(`${r.stdout}`)) return;
  }
};
// ---------------- 02 library: a finished video -> Retarget ----------------
// The Library lists what studios generate. The QA account has no generation key, so one Library item is added to this browser
// (same shape a studio writes) pointing at a real hosted video. It is a stand-in for a finished studio result, and the video says so.
const ok2 = await runScene('02-library-retarget', true, async (page, shot) => {
  await page.goto('https://smartvid.app/library', { waitUntil: 'domcontentloaded' });
  await sleep(5000);
  const skip = page.getByRole('button', { name: /skip for now/i });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await caption(page, 'Before Retarget · Or start from a finished video in your Library');
  await sleep(2200);
  await glide(page, page.locator('[data-library-filter="videos"]'));
  await sleep(1800);
  await caption(page, 'A sample video stands in for a studio result here');
  await sleep(2200);
  await glide(page, page.locator('div.aspect-square.group.cursor-pointer'));
  await page.locator('button[data-action="retarget"]').first().waitFor({ timeout: 15000 });
  await sleep(1500);
  await caption(page, 'Open the video and choose Retarget');
  await point(page, page.locator('button[data-action="retarget"]'), { pause: 1200 });
  await shot('preview');
  await glide(page, page.locator('button[data-action="retarget"]'));
  // The app opens the video's Retarget tab by itself; if it only lands on the project list, open the video's card by hand.
  const followUps = page.getByText('Recommended follow-ups', { exact: true }).first();
  if (!(await followUps.waitFor({ timeout: 30000 }).then(() => true, () => false))) {
    await caption(page, 'Retarget is set up. Open the video from Published & analytics');
    await sleep(2000);
    const title = page.getByText(BEFORE.libraryPrompt, { exact: true }).first();
    await title.waitFor({ timeout: 30000 });
    await title.scrollIntoViewIfNeeded();
    await glide(page, title.locator('xpath=ancestor::*[.//button[contains(@class,"prj-primary")]][1]').locator('button.prj-primary'));
    await sleep(2500);
    await glide(page, page.getByText('Retarget', { exact: true }));
    await followUps.waitFor({ timeout: 30000 });
  }
  await sleep(2500);
  await caption(page, 'Retarget is set up for this video. It opens in Analytics');
  await sleep(2500);
  await shot('opened');
  await wheel(page, 900);
  await sleep(1500);
  await caption(page, 'A single clip has no scenes, so type its sections by time');
  const box = page.locator('textarea[data-sections-text]');
  await glide(page, box);
  await box.pressSequentially(BEFORE.librarySections, { delay: 22 });
  await sleep(1200);
  await glide(page, page.locator('[data-save-sections]'));
  await sleep(3000);
  await shot('sections');
}, {
  init: ({ url, prompt }) => { try { localStorage.setItem('video_history', JSON.stringify([{ id: 'sample-1', url, prompt, model: 'sample video', type: 'video', timestamp: new Date().toISOString() }])); } catch { /* ignore */ } },
  initArg: { url: BEFORE.libraryUrl, prompt: BEFORE.libraryPrompt },
});
if (!ok2) await abort('scene 02 failed');

if (want('02')) removeLibraryProject();

// ---------------- 01 editor: scenes, publish, map ----------------
const ok1 = await runScene('01-editor-scenes', true, async (page, shot) => {
  await openPanel(page);
  await caption(page, 'Before Retarget · Start in the Timeline Editor');
  await sleep(1800);
  await glide(page, page.locator('.pm-bottombar__btn', { hasText: 'New Project' }));
  const name = page.getByPlaceholder('Project name...');
  await name.waitFor({ timeout: 15000 });
  await name.pressSequentially(BEFORE.projectTitle, { delay: 55 });
  await sleep(500);
  await name.press('Enter');
  await page.waitForURL(/project=/, { timeout: 20000 });
  await sleep(4000);

  await caption(page, 'Add your video to the media pool');
  await glide(page, tab(page, 'Edit'));
  await sleep(2000);
  await glide(page, page.locator("button[title='Add video (upload, drag and drop, or link)']"), { raw: true });
  await sleep(1000);
  await page.locator('[data-testid="add-video-file"]').setInputFiles(EDITOR_CLIP);
  await page.getByText(/file added to the media pool/i).first().waitFor({ timeout: 60000 });
  await sleep(1500);
  await glide(page, page.locator('button.element-modal__close'));
  await sleep(1500);

  await caption(page, 'Drop it on the video track');
  const rows = page.locator('.track-row[data-track-id]'); // V2, V1, A1, A2: V1 is the second row
  const asset = page.locator('.mp__asset-item[data-asset-id]').first();
  await point(page, asset);
  await asset.dragTo(rows.nth(1).locator('.track-row__clips').first(), { targetPosition: { x: 5, y: 10 }, timeout: 20000 });
  await sleep(3000);
  if (!(await page.locator('.clip-card').count())) {
    await asset.dblclick(); await sleep(1500);
    await glide(page, page.locator('[data-testid="insert-edit"]'));
    await sleep(2500);
  }
  if (!(await page.locator('.clip-card').count())) throw new Error('the video did not land on the timeline');
  await shot('placed');

  // One clip is one scene, and Retarget needs two: the Publish tab says so.
  await caption(page, 'One clip is one scene. Retarget needs at least two');
  await glide(page, tab(page, 'Publish'));
  const hint = page.locator('[data-testid="retarget-scenes-hint"]');
  await hint.waitFor({ timeout: 15000 });
  await point(page, hint);
  await sleep(3500);
  await shot('hint');

  // Blade (B): click the clip twice to cut it into three scenes (each cut also splits the linked audio).
  await glide(page, tab(page, 'Edit'));
  await sleep(2000);
  await caption(page, 'Split it into scenes with the Blade tool (B)');
  const v1 = rows.nth(1).locator('.clip-card').first();
  const box = await v1.boundingBox();
  if (!box) throw new Error('no V1 clip to split');
  await page.keyboard.press('b');
  await sleep(900);
  for (const f of [0.66, 0.33]) { // right cut first, so the left cut's position is unchanged
    await page.mouse.move(box.x + box.width * f, box.y + box.height / 2, { steps: 24 });
    await sleep(500);
    await page.mouse.click(box.x + box.width * f, box.y + box.height / 2);
    await sleep(1200);
  }
  await page.keyboard.press('v');
  await sleep(1500);
  const scenesOnV1 = await rows.nth(1).locator('.clip-card').count();
  results.scenesOnV1 = scenesOnV1;
  if (scenesOnV1 < 3) throw new Error(`expected 3 scenes on V1 after two cuts, found ${scenesOnV1}`);
  await shot('split');
  await sleep(1500);

  await caption(page, 'With three scenes the hint is gone: publish with Retarget');
  await glide(page, tab(page, 'Publish'));
  await sleep(1500);
  if (await hint.count()) throw new Error('the two-scenes hint is still showing after the split');
  await glide(page, page.locator('[data-testid="publish-btn"]'));
  await page.locator('[data-testid="retarget-status"]').waitFor({ timeout: 90000 });
  await point(page, page.locator('[data-testid="retarget-status"]'));
  await caption(page, 'Published. Retarget is on for this video');
  await sleep(3000);
  await shot('published');

  await glide(page, page.locator('[data-testid="open-retarget"]'));
  await page.getByText('Map sections to interests', { exact: true }).first().waitFor({ timeout: 30000 });
  await sleep(2500);
  await caption(page, 'Each scene is a section. Name the part Retarget should follow in the Label');
  await wheel(page, 900);
  await sleep(2500);
  const rowsN = await page.locator('input[data-label]').count();
  results.mappingRows = rowsN;
  const labels = ['Red satin dress', 'Hair and makeup', 'Studio styling'];
  const types = ['product', 'service', 'topic'];
  for (let i = 0; i < Math.min(rowsN, 3); i += 1) {
    const inp = page.locator(`input[data-label="${i}"]`);
    await glide(page, inp, { pause: 250 });
    await inp.pressSequentially(labels[i], { delay: 55 });
    await page.locator(`select[data-type="${i}"]`).selectOption(types[i]);
    await sleep(500);
  }
  await shot('mapping');
  await glide(page, page.locator('[data-save-map]'));
  await sleep(2500);
  await shot('mapped');
});
if (!ok1) await abort('scene 01 failed');

// ---------------- 03 video page: choose a video, design, publish, Retarget on ----------------
await runScene('03-video-page', true, async (page, shot) => {
  // The one confirm() the app shows is "publish with sample content?": accept that, dismiss anything else.
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => { (/sample content/i.test(d.message()) ? d.accept() : d.dismiss()).catch(() => {}); });
  await page.goto('https://smartvid.app/library', { waitUntil: 'domcontentloaded' });
  await sleep(5000);
  const skip = page.getByRole('button', { name: /skip for now/i });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await caption(page, 'Before Retarget · Or put your video on a Video Page');
  await sleep(2000);
  await glide(page, page.locator('[data-testid="library-video-pages"]'));
  await sleep(2500);
  await glide(page, page.getByRole('button', { name: '+ New page' }));
  await sleep(2500);
  // The designs open first and say "No video yet"; the video is chosen next.
  await caption(page, 'The designs open first. Choose the video for the page');
  await sleep(2200);
  await glide(page, page.getByRole('button', { name: 'Choose a video' }));
  await sleep(2000);
  await caption(page, 'Upload a video');
  await page.locator('[data-video-chooser] input[type=file]').first().setInputFiles(PAGE_CLIP);
  await page.getByRole('button', { name: 'Change video' }).waitFor({ timeout: 60000 });
  await sleep(2500);
  await caption(page, 'Pick a design');
  await glide(page, page.getByText('Editable landing page', { exact: true }));
  await page.getByRole('button', { name: 'Save as my page' }).waitFor({ timeout: 30000 });
  await sleep(2500);
  await caption(page, 'Save it as your page');
  await glide(page, page.getByRole('button', { name: 'Save as my page' }));
  await page.getByRole('button', { name: 'Publish and copy link' }).waitFor({ timeout: 60000 });
  await sleep(2000);
  await caption(page, 'Publish it');
  await glide(page, page.getByRole('button', { name: 'Publish and copy link' }));
  await page.getByText(/attached and published/i).first().waitFor({ timeout: 60000 });
  await sleep(2500);
  await shot('published');

  // Reopen the list (right after publishing it still reads "No pages yet"), then edit the page.
  await glide(page, page.getByRole('button', { name: 'Done', exact: true }));
  await sleep(1500);
  // The My Video Pages window opened earlier is still under the picker, with a stale list: close it and open it again.
  await glide(page, page.locator('button[aria-label="Close"]'));
  await sleep(1200);
  await glide(page, page.locator('[data-testid="library-video-pages"]'));
  await page.getByText('Live', { exact: true }).first().waitFor({ timeout: 30000 });
  await sleep(1500);
  await glide(page, page.getByRole('button', { name: 'Edit', exact: true }));
  const turnOn = page.getByRole('button', { name: /Turn on Retarget/ });
  const isOn = page.getByText(/Retarget is on for this page/);
  await turnOn.or(isOn).first().waitFor({ timeout: 30000 });
  await caption(page, 'Turn on Retarget for the page\u2019s video');
  await sleep(1500);
  if (await turnOn.count()) {
    await glide(page, turnOn);
    await isOn.first().waitFor({ timeout: 60000 });
  }
  await caption(page, 'Retarget is on. Plays on the page are recorded');
  await sleep(3000);
  await shot('retarget-on');
  const close = page.locator('button[aria-label="Close"]:visible').last();
  if (await close.count()) await close.click().catch(() => {}); else await page.keyboard.press('Escape');
  await sleep(1000);

  await openPanel(page);
  await glide(page, page.getByText('Published & analytics', { exact: true }));
  await page.getByText(BEFORE.pageVideo, { exact: true }).first().waitFor({ timeout: 30000 });
  await caption(page, 'The page’s video is in Published & analytics, ready for Analytics and Retarget');
  await sleep(3500);
  await shot('card');
});

fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
await browser.close();
const failed = scenes.filter((s) => !s.ok);
if (failed.length) {
  console.log(JSON.stringify(results, null, 1));
  console.log(`\nScenes failed: ${failed.map((s) => s.name).join(', ')}. No clips were encoded. Run cleanup-before.mjs.`);
  process.exit(1);
}
Object.assign(results, encodeAll(out, 'before-full.mp4'));
fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
console.log(JSON.stringify(results, null, 1));

