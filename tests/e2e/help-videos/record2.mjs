/* global process, console, document */
// Batch 2 of the production help videos (Elements, Export, Settings, Workspace, Home), SILENT: on-screen captions only.
// Same method as record.mjs (one 1920x1080 browser context per chapter on production as the QA account, a visible cursor, captions,
// steps), with these differences:
//   - the project is the small "Help Clips Demo" project made by setup2.mjs (kept in <dir>/world2.json); every chapter starts from that
//     copy and nothing a chapter does is written back, so the browser state is the same for every take;
//   - no narration: captions.json holds each line, and a caption stays up for max(2.5 s, 60 ms per character) (hold.mjs);
//   - clips are written to <dir>/out2/clips/NN-<id>.mp4, with <dir>/out2/chapters.json for scripts/timeline-demo/publish-clips.mjs (SILENT=1).
// Nothing here generates, sends or posts: glide() refuses those controls (lib.mjs REFUSE) and the steps only point at them.
// Env: CHAPTERS=id1,id2 records only those. Usage: node tests/e2e/help-videos/record2.mjs   (setup2.mjs first, cleanup2.mjs after)
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium, dir, SITE } from './config.mjs';
import { VIEW, OVERLAY, sleep, caption, glide, point, skipWelcome, tab, readJson } from './lib.mjs';
import { captionHold } from './hold.mjs';

const setup = readJson(`${dir}/setup2.json`, null);
if (!setup?.project || !fs.existsSync(`${dir}/world2.json`)) { console.log('Run setup2.mjs first (setup2.json or world2.json is missing).'); process.exit(2); }
const captions = readJson(new URL('./captions.json', import.meta.url).pathname, {});
const only = (process.env.CHAPTERS || '').split(',').map((s) => s.trim()).filter(Boolean);
const out = `${dir}/out2`;
for (const d of ['clips', 'raw', 'failures', 'downloads']) fs.mkdirSync(`${out}/${d}`, { recursive: true });
const IMG = [`${dir}/inputs/ref1.jpg`, `${dir}/inputs/ref2.jpg`];
if (!IMG.every((f) => fs.existsSync(f))) {
  const src = `${dir}/inputs/Fashion shoot.mp4`;
  IMG.forEach((f, i) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(3 + i * 6), '-i', src, '-frames:v', '1', '-vf', 'scale=640:-2', f]));
}

const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const NARROW = { width: 760, height: 1080 };

const H = (page, key) => page.locator(`[data-help="${key}"]`);
const navTab = (page, name) => page.locator('button.top-nav__tab').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'i') });
/** Click with the real mouse at the centre (the hover help card can sit on top of a control, which stops Playwright's own click). */
const press = async (page, loc, opts = {}) => {
  for (let attempt = 1; ; attempt += 1) {
    try { await loc.filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 6000 }); return await glide(page, loc, { raw: true, ...opts }); } catch (e) { if (attempt >= 3 || /Refusing/.test(e.message)) throw e; await sleep(500); }
  }
};
/** Click a menu item without scrolling first: a context menu closes when anything scrolls. */
const pressMenuItem = async (page, loc) => {
  const el = loc.filter({ visible: true }).first();
  const box = await el.boundingBox({ timeout: 4000 });
  if (!box) throw new Error('menu item not found: ' + loc);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 24 }); await sleep(450);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};
/** Type into a field with the real mouse on it. (lib.typeInto clicks through Playwright, which the hover help card can block.) */
const typeIn = async (page, loc, text, { delay = 45 } = {}) => {
  await press(page, loc, { pause: 250 });
  const el = loc.filter({ visible: true }).first();
  await el.press('Control+a').catch(() => {});
  await el.pressSequentially(text, { delay });
};
// After the choice the cursor moves off to an empty area, so the app's own help card for the select does not hide the controls below it.
const selectBy = async (page, loc, label) => { await point(page, loc, { pause: 500 }); await loc.filter({ visible: true }).first().selectOption({ label }); await page.mouse.move(1500, 800, { steps: 12 }); await sleep(350); };
const openProject = async (page) => { await page.goto(setup.project.url, { waitUntil: 'domcontentloaded' }); await sleep(7000); await skipWelcome(page); };
const quietly = async (fn) => { try { await fn(); } catch { /* prelude helpers never stop a take */ } };
/** Prelude (not in the clip): an element in the library without pictures, so nothing is uploaded. */
async function makeElement(page, name = 'Help Demo Character', brief = 'A calm presenter in a red satin dress, shoulder-length dark hair.') {
  await navTab(page, 'Elements').click(); await sleep(1500);
  await H(page, 'elements new element').first().click(); await sleep(1000);
  await H(page, 'elements name').fill(name);
  await H(page, 'elements description').fill(brief);
  await H(page, 'elements save element').click(); await sleep(1500);
}
const openElementStudio = async (page) => { await press(page, H(page, 'elements card')); await sleep(1500); await press(page, H(page, 'elements continuity looks')); await sleep(1800); };
const studioStep = (page, n) => press(page, H(page, 'elements studio step').nth(n));

// ------------------------------------------------------------------------------------------------ chapter bodies
// Each body gets { page, step }. `prep` runs before the clip starts. `viewport` narrows the window (clip is padded to 1920x1080).
const CHAPTERS = [
  { id: 'elements-new-element', title: 'New element and the element window', capTop: true, body: async ({ page, step }) => {
    await step('open-elements', async () => { await navTab(page, 'Elements').click(); await sleep(1500); await point(page, H(page, 'elements new element'), { pause: 900 }); });
    await step('new-element', async () => { await press(page, H(page, 'elements new element')); await sleep(1200); });
    await step('name', async () => { await typeIn(page, H(page, 'elements name'), 'Help Demo Character'); });
    await step('type', async () => { await press(page, H(page, 'elements type button').nth(1)); await sleep(500); await press(page, H(page, 'elements type button').first()); });
    await step('description', async () => { await typeIn(page, H(page, 'elements description'), 'A calm presenter in a red satin dress, shoulder-length dark hair.', { delay: 25 }); });
    await step('upload-images', async () => {
      const chooser = page.waitForEvent('filechooser', { timeout: 8000 });
      await press(page, page.locator('div[data-help="elements upload images"]'));
      await (await chooser).setFiles(IMG); await sleep(2500);
    });
    await step('create', async () => { await press(page, H(page, 'elements save element')); await sleep(1500); await point(page, H(page, 'elements card'), { pause: 1200 }); });
  } },

  { id: 'elements-folders', title: 'Folders', prep: async (page) => { await makeElement(page); }, body: async ({ page, step }) => {
    await step('folder-bar', async () => { await point(page, H(page, 'elements folder'), { pause: 1500 }); });
    await step('new-folder', async () => { await press(page, page.getByRole('button', { name: 'New folder', exact: true })); await sleep(1200); });
    await step('rename-folder', async () => {
      const chip = H(page, 'elements folder').filter({ hasText: /New folder/ });
      await point(page, chip, { pause: 500 });
      await chip.filter({ visible: true }).first().dblclick(); await sleep(800);
      await page.keyboard.press('Control+a'); await page.keyboard.type('Cast', { delay: 120 }); await page.keyboard.press('Enter'); await sleep(1200);
    });
    await step('open-menu', async () => { await press(page, H(page, 'elements folder all')); await sleep(800); const card = H(page, 'elements card').first(); await point(page, card, { pause: 500 }); const bx = await card.boundingBox(); await page.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2, { button: 'right' }); await sleep(1200); });
    await step('move-to-folder', async () => { await pressMenuItem(page, H(page, 'elements move to folder').filter({ hasText: /Cast/ })); await sleep(1200); });
    await step('open-folder', async () => { await press(page, H(page, 'elements folder').filter({ hasText: /Cast/ })); await sleep(1500); await point(page, H(page, 'elements card'), { pause: 900 }); });
  } },

  { id: 'elements-llm-write', title: 'Write the description with an LLM (up to Send)', capTop: true, body: async ({ page, step }) => {
    await step('new-element', async () => { await navTab(page, 'Elements').click(); await sleep(1200); await press(page, H(page, 'elements new element')); await sleep(1200); await typeIn(page, H(page, 'elements name'), 'Detective Sarah'); });
    await step('open-assistant', async () => { await press(page, H(page, 'elements write with llm')); await sleep(1500); });
    await step('describe-idea', async () => { await typeIn(page, H(page, 'elements assistant message'), 'A tired detective in a grey coat, late forties, always carries an umbrella.', { delay: 30 }); });
    await step('point-at-send', async () => { await point(page, H(page, 'elements assistant send'), { pause: 1500 }); });
  } },

  { id: 'elements-casting-setup', title: 'Casting setup (up to Generate)', capTop: true, body: async ({ page, step }) => {
    await step('new-element', async () => { await navTab(page, 'Elements').click(); await sleep(1200); await press(page, H(page, 'elements new element')); await sleep(1200); await typeIn(page, H(page, 'elements name'), 'Detective Sarah'); await typeIn(page, H(page, 'elements description'), 'A tired detective in a grey coat, late forties.', { delay: 25 }); });
    // The "Generate" TAB only switches the panel (nothing is generated), but its label trips the Generate-button guard in lib.mjs, so it is clicked by hand.
    await step('generate-tab', async () => { const tabEl = H(page, 'elements generate tab').first(); await point(page, tabEl, { pause: 450 }); await tabEl.evaluate((el) => el.click()); await sleep(1500); });
    await step('character-steps', async () => { await point(page, H(page, 'elements character step').first(), { pause: 700 }); await point(page, H(page, 'elements character step').nth(1), { pause: 700 }); await point(page, H(page, 'elements character step').nth(2), { pause: 700 }); });
    await step('model', async () => { await point(page, H(page, 'elements provider'), { pause: 700 }); await point(page, H(page, 'elements image model'), { pause: 1000 }); });
    await step('option-count', async () => { await press(page, H(page, 'elements option count').filter({ hasText: /^3$/ })); await sleep(900); });
    await step('point-at-generate', async () => { await point(page, H(page, 'elements generate casting'), { pause: 1800 }); });
  } },

  { id: 'elements-continuity-looks', title: 'Continuity looks', capTop: true, prep: async (page) => { await makeElement(page); }, body: async ({ page, step }) => {
    await step('open-element', async () => { await press(page, H(page, 'elements card')); await sleep(1500); });
    await step('open-studio', async () => { await press(page, H(page, 'elements continuity looks')); await sleep(1800); });
    await step('open-looks', async () => { await studioStep(page, 2); await sleep(1200); });
    await step('add-look', async () => { await press(page, H(page, 'elements add scripted look')); await sleep(1000); await press(page, H(page, 'elements look kind').first()); });
    await step('name-and-story', async () => {
      await typeIn(page, H(page, 'elements new look name'), 'Rain coat');
      await typeIn(page, H(page, 'elements new look story'), 'Same presenter in a yellow raincoat on a wet street.', { delay: 25 });
    });
    await step('create-look', async () => { await press(page, H(page, 'elements create look')); await sleep(1500); });
    await step('references-stop', async () => { await point(page, H(page, 'elements generate button'), { pause: 1800 }); });
    await step('make-default', async () => { await studioStep(page, 2); await sleep(1000); await press(page, H(page, 'elements make default')); await sleep(1200); });
  } },

  { id: 'elements-voice', title: 'Voice direction and sample line (up to Design voices)', capTop: true, prep: async (page) => { await makeElement(page); }, body: async ({ page, step }) => {
    await step('open-studio', async () => { await press(page, H(page, 'elements card')); await sleep(1500); await press(page, H(page, 'elements continuity looks')); await sleep(1800); });
    await step('voice-direction', async () => { await typeIn(page, H(page, 'elements voice direction'), 'A warm, calm voice with a measured pace and a friendly tone.', { delay: 30 }); });
    await step('choose-voice', async () => { await press(page, H(page, 'elements voice create or choose')); await sleep(1200); });
    await step('sample-line', async () => { await typeIn(page, H(page, 'elements voice sample dialogue'), 'Welcome back. Tonight we start with the umbrella that was left on the train, and the story behind it.', { delay: 20 }); });
    await step('language', async () => { await selectBy(page, H(page, 'elements voice language'), 'Spanish'); await sleep(700); await selectBy(page, H(page, 'elements voice language'), 'English'); });
    await step('point-at-design', async () => { await point(page, H(page, 'elements voice design'), { pause: 1800 }); });
  } },

  { id: 'elements-web-kinds', title: 'List Builder designs as an element', body: async ({ page, step }) => {
    await step('open-elements', async () => { await navTab(page, 'Elements').click(); await sleep(1500); await point(page, H(page, 'elements web kind filter').first(), { pause: 900 }); });
    await step('pick-kind', async () => { await press(page, H(page, 'elements web kind filter').first()); await sleep(1500); });
    await step('colour', async () => { await press(page, H(page, 'elements web kind color').nth(3)); await sleep(900); await press(page, H(page, 'elements web kind color').nth(6)); await sleep(900); });
    await step('browse-designs', async () => { await point(page, H(page, 'elements web kind design').nth(1), { pause: 1500 }); });
    await step('add-design', async () => { await press(page, H(page, 'elements web kind design').nth(1)); await sleep(2000); });
  } },

  { id: 'export-format-fit-bitrate', title: 'Output format, picture fit and custom bitrate', body: async ({ page, step }) => {
    await step('open-export', async () => { await navTab(page, 'Export').click(); await sleep(2000); await point(page, H(page, 'output format'), { pause: 700 }); });
    await step('output-format', async () => { await selectBy(page, H(page, 'output format'), 'MOV video (H.264 + AAC)'); await sleep(1200); });
    await step('picture-fit', async () => { await selectBy(page, H(page, 'export picture fit'), 'Contain (whole picture)'); await sleep(1200); });
    await step('bitrate-presets', async () => { await selectBy(page, H(page, 'export video bitrate'), 'Compact (smaller file)'); await sleep(1500); await selectBy(page, H(page, 'export video bitrate'), 'High (larger file)'); });
    await step('custom-bitrate', async () => { await selectBy(page, H(page, 'export video bitrate'), 'Custom…'); await sleep(900); await typeIn(page, H(page, 'export custom bitrate'), '20'); await sleep(900); });
    await step('point-at-render', async () => { await point(page, H(page, 'export render'), { pause: 1800 }); });
  } },

  { id: 'export-fcpxml', title: 'Export FCPXML', body: async ({ page, step }) => {
    await step('open-export', async () => { await navTab(page, 'Export').click(); await sleep(2000); await point(page, H(page, 'export fcpxml'), { pause: 1500 }); });
    await step('press-export', async () => {
      const wait = page.waitForEvent('download', { timeout: 15000 });
      await press(page, H(page, 'export fcpxml'));
      const d = await wait; await d.saveAs(`${out}/downloads/${d.suggestedFilename()}`);
      await sleep(800);
    });
    await step('other-editors', async () => { await point(page, H(page, 'export fcpxml'), { pause: 1500 }); });
  } },

  { id: 'settings-api-keys', title: 'API keys and the two settings pages', body: async ({ page, step }) => {
    await step('open-settings', async () => { await press(page, page.locator('button[aria-label="Open app settings"]')); await sleep(1800); });
    await step('muapi-key', async () => { await point(page, H(page, 'settings muapi key'), { pause: 1500 }); });
    await step('reveal-key', async () => { await press(page, H(page, 'settings reveal key').first()); await sleep(1200); await press(page, H(page, 'settings reveal key').first()); });
    await step('openai-key', async () => { await point(page, H(page, 'settings openai key'), { pause: 1500 }); });
    await step('preferences', async () => { await press(page, H(page, 'settings category').filter({ hasText: /Preferences/ })); await sleep(1500); });
    await step('project-settings', async () => { await press(page, H(page, 'settings project tab')); await sleep(1800); });
    await step('back-to-app-settings', async () => { await press(page, H(page, 'settings app tab')); await sleep(1500); });
  } },

  { id: 'settings-project-defaults', title: 'Project defaults: resolution, frame rate, aspect ratio', body: async ({ page, step }) => {
    await step('open-project-settings', async () => { await press(page, page.locator('button[aria-label="Open app settings"]')); await sleep(1500); await press(page, H(page, 'settings project tab')); await sleep(1500); });
    await step('resolution', async () => { await press(page, H(page, 'settings resolution preset').filter({ hasText: /^HD/ })); await sleep(1200); await point(page, H(page, 'settings resolution width'), { pause: 900 }); });
    await step('frame-rate', async () => { await press(page, H(page, 'settings frame rate').filter({ hasText: /30/ })); await sleep(1200); });
    await step('aspect-ratio', async () => { await press(page, H(page, 'settings default aspect ratio').filter({ hasText: /9:16/ })); await sleep(1200); });
    await step('put-it-back', async () => {
      await press(page, H(page, 'settings resolution preset').filter({ hasText: /^Full HD/ })); await sleep(500);
      await press(page, H(page, 'settings frame rate').filter({ hasText: /24/ })); await sleep(500);
      await press(page, H(page, 'settings default aspect ratio').filter({ hasText: /16:9/ })); await sleep(800);
    });
  } },

  { id: 'workspace-menu-recovery', title: 'Page menu, Skill builder and crash recovery', viewport: NARROW, crash: true, body: async ({ page, step }) => {
    await step('recovery-banner', async () => { await point(page, page.getByTestId('crash-recovery-recover'), { pause: 1200 }); });
    await step('recover', async () => { await press(page, page.getByTestId('crash-recovery-recover')); await sleep(1500); });
    await step('page-menu', async () => { await press(page, H(page, 'workspace page menu')); await sleep(1500); });
    await step('pick-llm', async () => { await press(page, page.locator('#mobile-page-menu button, #mobile-page-menu [role=menuitem]').filter({ hasText: /^LLM/ })); await sleep(1800); });
    await step('page-menu-again', async () => { await press(page, H(page, 'workspace page menu')); await sleep(1200); });
    await step('skill-builder', async () => { await press(page, H(page, 'workspace skill builder')); await sleep(2000); });
  } },

  { id: 'home-published-import-export', title: 'Project manager: Published & analytics, Import and Export', home: true, body: async ({ page, step }) => {
    await step('project-grid', async () => { await point(page, page.getByText('Help Clips Demo', { exact: true }).first(), { pause: 1500 }); });
    await step('select-project', async () => { await press(page, page.getByText('Help Clips Demo', { exact: true }).first()); await sleep(1000); });
    await step('export-project', async () => {
      const wait = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
      await press(page, H(page, 'home export'));
      const d = await wait; if (d) await d.saveAs(`${out}/downloads/${d.suggestedFilename()}`);
      await sleep(800);
    });
    await step('import-button', async () => { await point(page, H(page, 'home import'), { pause: 1800 }); });
    await step('published-and-analytics', async () => { await press(page, H(page, 'home published and analytics')); await sleep(2500); });
    await step('scroll-stats', async () => { await page.mouse.move(960, 600); for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 120); await sleep(300); } await sleep(1200); });
    await step('back-to-projects', async () => { await press(page, H(page, 'home all projects')); await sleep(1500); });
  } },
];

// ------------------------------------------------------------------------------------------------ runner
const chaptersFile = `${out}/chapters.json`;
const prior = readJson(chaptersFile, { chapters: [] }).chapters;
const resultChapters = new Map(prior.map((c) => [c.id, c]));
const failures = [];

/** The crash: an edit that has not been saved when the tab goes away. Returns a storage-state file with the recovery snapshot in it. */
async function makeCrash() {
  const ctx = await browser.newContext({ viewport: VIEW, storageState: `${dir}/world2.json` });
  const page = await ctx.newPage(); page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await openProject(page);
  await navTab(page, 'Edit').click(); await sleep(2500);
  const clip = page.locator('.track-row[data-track-id]').nth(1).locator('.clip-card').first();
  const box = await clip.boundingBox();
  await page.keyboard.press('b'); await sleep(600);
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 10 }); await sleep(300);
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2); await sleep(150);
  await page.close({ runBeforeUnload: false }); // gone before the normal save: only the recovery snapshot has the cut
  await sleep(800);
  const file = `${out}/crash-state.json`;
  await ctx.storageState({ path: file, indexedDB: true });
  await ctx.close();
  return file;
}

for (const [index, chapter] of CHAPTERS.entries()) {
  if (only.length && !only.includes(chapter.id)) continue;
  const name = `${String(index + 1).padStart(2, '0')}-${chapter.id}`;
  console.log(`\n== ${name}`);
  fs.rmSync(`${out}/raw/${name}`, { recursive: true, force: true });
  const size = chapter.viewport || VIEW;
  const storageState = chapter.crash ? await makeCrash() : `${dir}/world2.json`;
  const ctx = await browser.newContext({ viewport: size, storageState, recordVideo: { dir: `${out}/raw/${name}`, size }, acceptDownloads: true });
  await ctx.addInitScript(OVERLAY);
  if (chapter.viewport) await ctx.addInitScript(() => { const s = document.createElement('style'); s.textContent = '#__cap{font-size:22px!important;max-width:92vw!important;padding:10px 16px!important;bottom:18px!important}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s)); });
  if (chapter.capTop) await ctx.addInitScript(() => { const s = document.createElement('style'); s.textContent = '#__cap{bottom:auto!important;top:6px!important}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s)); });
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  const recStart = Date.now();
  if (chapter.home) { await page.goto(`${SITE}/timeline`, { waitUntil: 'domcontentloaded' }); await sleep(6000); await skipWelcome(page); }
  else { await openProject(page); if (chapter.prep) await quietly(() => chapter.prep(page)); }
  await sleep(500);

  let clipStart = null; const lines = captions[chapter.id] || {};
  const step = async (stepName, fn) => {
    const began = Date.now();
    if (clipStart === null) clipStart = began;
    const say = lines[stepName];
    if (!say) failures.push(`${chapter.id}/${stepName}: no caption in captions.json`);
    console.log(`  - ${stepName}`);
    if (say) await caption(page, say);
    try { await fn(); } catch (e) {
      const msg = String(e.message || e).split('\n')[0];
      failures.push(`${chapter.id}/${stepName}: ${msg}`);
      console.log(`    ! ${stepName} failed: ${msg}`);
      await page.screenshot({ path: `${out}/failures/${chapter.id}--${stepName}.png` }).catch(() => {});
      await page.keyboard.press('Escape').catch(() => {});
    }
    const hold = say ? captionHold(say) : 0.9; // same rule as the voice-over runner: the step lasts at least as long as its line
    await sleep(Math.max(900, hold * 1000 - (Date.now() - began)));
  };
  await caption(page, '');
  try { await chapter.body({ page, step }); } catch (e) { failures.push(`${chapter.id}: ${String(e.message).split('\n')[0]}`); console.log(`  chapter stopped: ${e.message.split('\n')[0]}`); }
  await sleep(600);
  const trim = Math.max(0, (clipStart ?? Date.now()) - recStart) / 1000;
  const video = await page.video().path();
  await ctx.close();
  const clip = `${out}/clips/${name}.mp4`;
  fs.readdirSync(`${out}/clips`).filter((f) => f.endsWith(`-${chapter.id}.mp4`) && f !== `${name}.mp4`).forEach((f) => fs.rmSync(`${out}/clips/${f}`));
  const vf = chapter.viewport ? 'fps=30,scale=-2:1080,pad=1920:1080:(ow-iw)/2:0:color=0x0b0d12,setsar=1' : 'fps=30,scale=1920:1080,setsar=1';
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', trim.toFixed(2), '-i', video, '-an', '-vf', vf, '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', clip]);
  const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', clip]).toString().trim());
  resultChapters.set(chapter.id, { id: chapter.id, title: chapter.title, start: 0, end: Math.round(seconds * 100) / 100 });
  console.log(`  clip ${name}.mp4 ${seconds.toFixed(1)} s`);
  const ordered = CHAPTERS.filter((c) => resultChapters.has(c.id));
  fs.writeFileSync(chaptersFile, JSON.stringify({ file: '', chapters: ordered.map((c) => resultChapters.get(c.id)) }, null, 1));
}
await browser.close();
console.log(failures.length ? `\n${failures.length} step(s) failed:\n${failures.join('\n')}` : '\nAll steps ran.');
