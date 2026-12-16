/* global process, console, document */
// Batch 2 of the production help videos (Elements, Export, Settings, Workspace, Home), SILENT: on-screen captions only.
// Same method as record.mjs (one 1920x1080 browser context per chapter on production as the QA account, a visible cursor, captions,
// steps), with these differences:
//   - the project is the small "Help Clips Demo" project made by setup2.mjs (kept in <dir>/world2.json); every chapter starts from that
//     copy and nothing a chapter does is written back, so the browser state is the same for every take;
//   - no narration: captions.json holds each line, and a caption stays up for max(2.5 s, 60 ms per character) (hold.mjs);
//   - clips are written to <dir>/out2/clips/NN-<id>.mp4, with <dir>/out2/chapters.json for scripts/timeline-demo/publish-clips.mjs (SILENT=1).
// Nothing here generates, sends or posts: glide() refuses those controls (lib.mjs REFUSE) and the steps only point at them.
// Batch 4 (Director tab, chapters director-*): OUT_NAME=out4. The Director tab calls a paid provider from Run breakdown, Shotlist, the script assistant, Draft it / Brainstorm,
//   Generate, storyboard frames and Rewrite with LLM, and its Auto-sync runs breakdown + shotlist by itself after a script edit. So those chapters switch Auto-sync OFF
//   before any script exists, only ever point at those controls, and run behind a guard that aborts (and prints) any request to a function or LLM/generation host.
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
const out = `${dir}/${process.env.OUT_NAME || 'out2'}`; // OUT_NAME=out3 keeps a later batch (the LLM clips) apart from batch 2's chapters.json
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
const quietly = async (fn) => { try { await fn(); } catch (e) { console.log(`  (prelude: ${String(e.message || e).split('\n')[0]})`); } };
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

// LLM tab helpers. Nothing here presses Send, Enhance Prompt, Analyze entire project, Generate variants or Build with AI: they are only pointed at.
const llmTab = async (page) => { await navTab(page, 'LLM').click(); await sleep(2500); };
/** Click a range slider at a fraction of its width with the real mouse. */
const slideTo = async (page, loc, frac) => {
  const el = loc.filter({ visible: true }).first();
  const box = await el.boundingBox({ timeout: 4000 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 24 }); await sleep(450);
  await page.mouse.click(box.x + box.width * frac, box.y + box.height / 2);
};
const sendButton = (page) => page.locator('button[aria-label="Send message"]');

// Director tab helpers (batch 4). Nothing here presses Run breakdown, Shotlist, Send, Draft it, Brainstorm, Generate, Apply notes or Rewrite with LLM.
const dirTab = async (page) => { await navTab(page, 'Director').click(); await sleep(2500); };
const dirStage = (page, name) => H(page, 'director stage tab').filter({ hasText: new RegExp(`^\\s*${name}`) });
/** Auto-sync is ON by default and re-runs breakdown + shotlist (LLM) 2.5 s after a script edit: switch it OFF first, while the show is still empty. */
const autoSyncOff = async (page) => {
  const box = H(page, 'director auto sync').first();
  if (await box.isChecked()) await box.evaluate((el) => el.click());
  await sleep(500);
  if (await box.isChecked()) throw new Error('Auto-sync is still on: stopping before any script is typed');
};
/** Click with the real mouse without the label guard in lib.mjs. Only for Send, which in the idea box just moves to the next question (script-empty-state.tsx: setStep(2)). */
const pressUnguarded = async (page, loc) => {
  const el = loc.filter({ visible: true }).first();
  const box = await el.boundingBox({ timeout: 4000 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 28 }); await sleep(450);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};
/** Prelude (not in the clip): Auto-sync off, then a four-line sample screenplay in the app's own editor. The lines go in at once (insertText): the editor drops a still-empty line after 400 ms. Local text only. */
async function seedScript(page) {
  await dirTab(page); await autoSyncOff(page);
  await H(page, 'director start screenplay').click(); await sleep(1200);
  const flow = await page.locator('.dse-flowcontent').boundingBox();
  await page.mouse.click(flow.x + 100, flow.y + 20);
  const kb = page.keyboard;
  await kb.insertText('INT. NEWSROOM - NIGHT'); await kb.press('Enter');
  await kb.insertText('MAYA, a tired reporter in a grey coat, stares at a glowing monitor. An umbrella leans against the desk.'); await kb.press('Enter');
  await kb.press('Tab'); await kb.insertText('MAYA'); await kb.press('Enter');
  await kb.insertText('The story was never about the umbrella.');
  await page.locator('body').click({ position: { x: 300, y: 700 } }); await sleep(1500);
  if ((await page.locator('.dse-el').count()) !== 4) throw new Error('the sample script did not land');
  await page.mouse.move(1500, 800, { steps: 6 });
}
/** Centre of a word inside a scope, for a real double-click on it. */
const wordCentre = (page, scope, word) => page.evaluate(([s, w]) => {
  const root = document.querySelector(s); if (!root) return null;
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (tw.nextNode()) { const n = tw.currentNode; const i = n.textContent.indexOf(w); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; } }
  return null;
}, [scope, word]);
const tagWord = async (page, word, kind) => {
  const c = await wordCentre(page, '.dbk-scriptwrap .dse-el--action', word);
  if (!c) throw new Error(`word not found: ${word}`);
  await page.mouse.move(c.x, c.y, { steps: 24 }); await sleep(500); await page.mouse.dblclick(c.x, c.y); await sleep(900);
  return c;
};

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

  { id: 'llm-composer', title: 'Chat composer: @ and / mentions and skills (up to Send)', prep: async (page) => { await makeElement(page); }, body: async ({ page, step }) => {
    await step('open-llm', async () => { await llmTab(page); await point(page, H(page, 'llm message box'), { pause: 1000 }); });
    await step('type-request', async () => { await press(page, H(page, 'llm message box')); await page.keyboard.type('Cut a 30-second teaser. Keep the red dress from ', { delay: 40 }); });
    await step('mention-element', async () => {
      await page.keyboard.type('@', { delay: 60 }); await sleep(1400); await page.mouse.move(1500, 800, { steps: 8 }); await sleep(1200);
      await pressMenuItem(page, H(page, 'llm mention item').first()); await sleep(900);
    });
    await step('mention-clip', async () => {
      await page.keyboard.type(' and use ', { delay: 40 }); await page.keyboard.type('/', { delay: 60 }); await sleep(1400); await page.mouse.move(1500, 800, { steps: 8 }); await sleep(1200);
      await pressMenuItem(page, H(page, 'llm mention item').nth(1)); await sleep(900);
    });
    await step('skill-picker', async () => {
      await page.keyboard.press('Shift+Space'); await sleep(1500); await page.mouse.move(1500, 800, { steps: 8 }); await sleep(1500);
      await pressMenuItem(page, H(page, 'llm mention item').filter({ hasText: /editorial-brief/ })); await sleep(1000);
    });
    await step('point-at-send', async () => { await point(page, sendButton(page), { pause: 2200 }); });
  } },

  { id: 'llm-enhance-prompt', title: 'Enhance Prompt (up to the button)', body: async ({ page, step }) => {
    await step('open-llm', async () => { await llmTab(page); await point(page, H(page, 'llm enhance prompt'), { pause: 1200 }); });
    await step('type-rough', async () => { await press(page, H(page, 'llm message box')); await page.keyboard.type('make my video shorter and punchier for instagram', { delay: 40 }); await page.mouse.move(1500, 800, { steps: 8 }); });
    await step('choose-model', async () => {
      const picker = H(page, 'llm model picker').first(); await point(page, picker, { pause: 700 });
      const labels = await picker.locator('option').allTextContents(); const pick = labels.find((l) => /qwen|llama|gemma|mistral|phi/i.test(l));
      if (!pick) throw new Error('no local model in the picker: ' + labels.join(' | ').slice(0, 120));
      await picker.selectOption({ label: pick }); await page.mouse.move(1500, 800, { steps: 8 }); await sleep(900);
    });
    await step('point-at-enhance', async () => { await point(page, H(page, 'llm enhance prompt'), { pause: 2500 }); });
  } },

  { id: 'llm-model-settings', title: 'Model picker and chat Settings', body: async ({ page, step }) => {
    await step('point-at-picker', async () => { await llmTab(page); await point(page, H(page, 'llm model picker').first(), { pause: 900 }); });
    await step('open-settings', async () => { await press(page, page.getByRole('button', { name: /^Settings$/ })); await sleep(900); });
    await step('backend', async () => {
      const toggle = page.locator('.copilot__backend-toggle button');
      await press(page, toggle.filter({ hasText: /^\s*Local\s*$/ })); await sleep(1000);
      await press(page, toggle.filter({ hasText: /^\s*Cloud\s*$/ }), { pause: 250 });
    });
    await step('system-prompt', async () => { await point(page, H(page, 'llm system prompt'), { pause: 600 }); });
    await step('sliders', async () => { await slideTo(page, H(page, 'llm max tokens'), 0.6); await sleep(500); await slideTo(page, H(page, 'llm temperature'), 0.25); });
    await step('close-settings', async () => { await press(page, H(page, 'llm close settings'), { pause: 250 }); });
  } },

  { id: 'llm-skill-builder', title: 'Skill builder: from a template, edit, save, use in chat', body: async ({ page, step }) => {
    await step('open-skills', async () => { await llmTab(page); await press(page, page.locator('button').filter({ hasText: /^\s*Skills\s*$/ }), { pause: 300 }); await sleep(900); await press(page, H(page, 'llm new skill'), { pause: 250 }); });
    await step('describe-idea', async () => { await typeIn(page, H(page, 'llm skill idea'), 'Check my timeline for gaps before export', { delay: 25 }); await point(page, H(page, 'llm build skill with ai'), { pause: 500 }); });
    await step('from-template', async () => {
      await press(page, page.getByRole('button', { name: 'Cancel', exact: true }), { pause: 250 }); await sleep(500);
      const sel = H(page, 'llm skill template').first(); await point(page, sel, { pause: 300 });
      const labels = await sel.locator('option').allTextContents(); const i = labels.findIndex((l) => /delivery-prep/.test(l));
      if (i < 0) throw new Error('no delivery-prep template option in the skill picker');
      await sel.selectOption({ index: i }); await page.mouse.move(1500, 700, { steps: 10 });
    });
    await step('edit-skill', async () => {
      await typeIn(page, H(page, 'llm skill name'), 'my-delivery-check', { delay: 30 });
      await typeIn(page, H(page, 'llm skill description'), 'Checks gaps and loudness before I export. Use for a final check.', { delay: 12 });
    });
    await step('save-skill', async () => { await press(page, H(page, 'llm save skill'), { pause: 250 }); });
    await step('use-in-chat', async () => { await press(page, H(page, 'llm use skill in chat'), { pause: 250 }); await sleep(800); });
  } },

  { id: 'llm-chat-history', title: 'Chat list: collapse, open and New chat', body: async ({ page, step }) => {
    await step('chat-list', async () => { await llmTab(page); await point(page, page.locator('.copilot__sidebar-list'), { pause: 1800 }); });
    await step('collapse-list', async () => { await press(page, page.locator('button.copilot__sidebar-collapse')); await sleep(1500); });
    await step('open-list', async () => { await press(page, H(page, 'llm open chat history')); await sleep(1500); });
    await step('new-chat', async () => { await press(page, page.locator('button.copilot__sidebar-new')); await sleep(1500); });
  } },
  { id: 'director-stages', title: 'Director: the five stages and Auto-sync', prep: async (page) => { await seedScript(page); }, body: async ({ page, step }) => {
    await step('script-stage', async () => { await point(page, dirStage(page, 'Script'), { pause: 1500 }); });
    await step('breakdown-stage', async () => { await press(page, dirStage(page, 'Breakdown')); await sleep(1500); });
    await step('shotlist-stage', async () => { await press(page, dirStage(page, 'Shotlist')); await sleep(1500); });
    await step('storyboard-stage', async () => { await press(page, dirStage(page, 'Storyboard')); await sleep(1500); });
    // The Generate STAGE TAB only switches the panel (nothing is generated), but its label trips the Generate-button guard in lib.mjs, so it is clicked by hand.
    await step('generate-stage', async () => { const tabEl = dirStage(page, 'Generate').first(); await point(page, tabEl, { pause: 450 }); await tabEl.evaluate((el) => el.click()); await sleep(1500); });
    await step('auto-sync', async () => { await point(page, page.locator('label.dtog'), { pause: 2000 }); });
  } },

  { id: 'director-start-script', title: 'Director: start a script (up to Draft it / Brainstorm)', prep: async (page) => { await dirTab(page); await autoSyncOff(page); }, body: async ({ page, step }) => {
    await step('start-options', async () => { await point(page, H(page, 'director start screenplay'), { pause: 900 }); await point(page, H(page, 'director start beat sheet'), { pause: 900 }); await point(page, H(page, 'director start upload'), { pause: 1200 }); });
    await step('type-idea', async () => {
      await press(page, page.locator('.des-prow .director-tab__chip').first(), { pause: 300 }); await sleep(500);
      await press(page, H(page, 'director idea box'), { pause: 200 }); await page.keyboard.press('Control+End');
      await page.keyboard.type('a reporter and a lost umbrella', { delay: 45 });
    });
    await step('choose-start', async () => {
      await pressUnguarded(page, H(page, 'director send idea')); await sleep(1000);
      await press(page, H(page, 'director draft kind').filter({ hasText: /Beat Sheet/ }), { pause: 400 }); await sleep(500);
      await point(page, page.locator('.des-opt').first(), { pause: 900 }); await point(page, page.locator('.des-opt').nth(1), { pause: 900 });
    });
    await step('back', async () => { await press(page, H(page, 'director back')); await sleep(1200); });
    await step('new-beat-sheet', async () => { await press(page, H(page, 'director start beat sheet')); await sleep(1500); await press(page, H(page, 'director add beat')); await sleep(1000); });
    await step('fill-beat', async () => {
      await typeIn(page, H(page, 'director beat location'), 'INT. NEWSROOM - NIGHT', { delay: 30 });
      await typeIn(page, H(page, 'director beat action'), 'Maya finds the umbrella on the desk.', { delay: 25 });
      await typeIn(page, H(page, 'director beat shot'), 'Close-up', { delay: 40 });
      await typeIn(page, H(page, 'director beat mood'), 'Tense', { delay: 40 });
    });
  } },

  { id: 'director-script-assistant', title: 'Director: script assistant (up to Send)', prep: async (page) => { await seedScript(page); }, body: async ({ page, step }) => {
    await step('script-page', async () => { await point(page, H(page, 'director jump to scene').first(), { pause: 900 }); await point(page, page.locator('.dch-empty__title, .dch-empty'), { pause: 1200 }); });
    await step('select-lines', async () => {
      const a = await wordCentre(page, '.dse-flowcontent', 'MAYA, a tired'); const z = await wordCentre(page, '.dse-flowcontent', 'The story was never');
      await page.mouse.move(a.x - 40, a.y, { steps: 20 }); await sleep(400);
      await page.mouse.down(); await page.mouse.move(z.x + 120, z.y, { steps: 40 }); await page.mouse.up(); await sleep(1500);
    });
    await step('clear-selection', async () => { await press(page, H(page, 'director clear selection')); await sleep(1000); });
    await step('type-request', async () => { await press(page, H(page, 'director chat message')); await page.keyboard.type("Make Maya's last line shorter and more bitter", { delay: 40 }); });
    await step('point-at-send', async () => { await point(page, page.locator('button.dch-send'), { pause: 2200 }); });
  } },

  { id: 'director-tag-as', title: 'Director: tag words by hand (Run breakdown only pointed at)', prep: async (page) => { await seedScript(page); }, body: async ({ page, step }) => {
    await step('run-breakdown', async () => { await point(page, H(page, 'director run breakdown'), { pause: 2000 }); });
    await step('open-breakdown', async () => { await press(page, dirStage(page, 'Breakdown')); await sleep(1500); });
    await step('select-word', async () => { await tagWord(page, 'umbrella'); });
    await step('tag-prop', async () => { await press(page, H(page, 'director tag as').filter({ hasText: /^Prop$/ })); await sleep(1500); });
    await step('tag-character', async () => { await tagWord(page, 'MAYA'); await press(page, H(page, 'director tag as').filter({ hasText: /^Character$/ })); await sleep(1500); });
    await step('filter-kinds', async () => { await press(page, H(page, 'director breakdown filter').filter({ hasText: /^Characters/ })); await sleep(1500); await press(page, H(page, 'director breakdown filter').filter({ hasText: /^All/ })); await sleep(900); });
  } },

  { id: 'director-breakdown-cards', title: 'Director: breakdown cards, assign or create an element', prep: async (page) => {
    await makeElement(page, 'Maya Reyes', 'A tired reporter in a grey coat, late thirties.');
    await seedScript(page); await press(page, dirStage(page, 'Breakdown')); await sleep(1200);
    await tagWord(page, 'umbrella'); await press(page, H(page, 'director tag as').filter({ hasText: /^Prop$/ })); await sleep(900);
    await tagWord(page, 'MAYA'); await press(page, H(page, 'director tag as').filter({ hasText: /^Character$/ })); await sleep(900);
    await press(page, H(page, 'director breakdown filter').filter({ hasText: /^All/ })); await page.mouse.move(1500, 800, { steps: 6 }); await sleep(600);
  }, body: async ({ page, step }) => {
    await step('cards', async () => { await point(page, page.locator('.dbk-assets'), { pause: 1500 }); });
    await step('assign', async () => {
      await press(page, H(page, 'director assign element').first()); await sleep(900);
      await press(page, H(page, 'director element candidate').first()); await sleep(1200);
    });
    await step('linked', async () => { await point(page, H(page, 'director element reference').first(), { pause: 1800 }); });
    await step('create-new', async () => {
      // The element window takes a few seconds to open: press once, and only press again if it has not appeared after 8 s.
      for (let i = 0; i < 2; i += 1) {
        await press(page, H(page, 'director create element').first());
        if (await H(page, 'elements studio step').first().waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)) break;
      }
      await point(page, H(page, 'elements studio next'), { pause: 1200 });
    });
    // The window's next steps build reference pictures with AI (a generation), so the clip closes it with Cancel.
    await step('cancel-window', async () => { await press(page, page.getByRole('button', { name: 'Cancel', exact: true })); await sleep(1500); });
  } },

  { id: 'director-scene-coverage', title: 'Director: scene notes, coverage and camera (Shotlist only pointed at)', prep: async (page) => { await seedScript(page); }, body: async ({ page, step }) => {
    await step('open-shotlist', async () => { await press(page, dirStage(page, 'Shotlist')); await sleep(1200); await point(page, H(page, 'director shotlist show'), { pause: 700 }); await point(page, H(page, 'director shotlist scene'), { pause: 1200 }); });
    await step('scene-event', async () => { await typeIn(page, H(page, 'director scene event'), 'Maya realises the story is about her', { delay: 30 }); });
    await step('physical-action', async () => { await typeIn(page, H(page, 'director scene physical action'), 'Typing, then going very still', { delay: 30 }); });
    await step('coverage', async () => {
      await press(page, H(page, 'director section coverage').first()); await sleep(1000);
      await press(page, H(page, 'director coverage kind').filter({ hasText: /Singles/ })); await sleep(500);
      await press(page, H(page, 'director coverage kind').filter({ hasText: /Two-shot/ })); await sleep(900);
    });
    await step('line-of-action', async () => { await typeIn(page, H(page, 'director line of action'), 'Maya camera-left of the monitor', { delay: 30 }); });
    await step('camera-move', async () => {
      await press(page, H(page, 'director camera move').filter({ hasText: /^\s*Dolly in\s*$/ })); await sleep(700);
      await slideTo(page, H(page, 'director camera life'), 0.35); await sleep(900);
    });
    await step('point-at-shotlist', async () => { await point(page, H(page, 'director shotlist scene'), { pause: 2200 }); });
  } },

  { id: 'director-import-json', title: 'Director: Import Claude JSON (up to pasting)', prep: async (page) => { await seedScript(page); }, body: async ({ page, step }) => {
    await step('open-shotlist', async () => { await press(page, dirStage(page, 'Shotlist')); await sleep(1200); await point(page, H(page, 'director import claude json'), { pause: 1500 }); });
    await step('open-import', async () => { await press(page, H(page, 'director import claude json')); await sleep(1500); });
    await step('copy-prompt', async () => { await press(page, H(page, 'director copy claude prompt')); await sleep(900); });
    await step('paste-area', async () => { await point(page, H(page, 'director json text'), { pause: 500 }); await point(page, H(page, 'director choose json'), { pause: 700 }); });
    await step('import-check', async () => { await point(page, page.locator('.dsl-import__check'), { pause: 500 }); await point(page, H(page, 'director run import'), { pause: 700 }); });
    await step('cancel', async () => { await press(page, page.getByRole('button', { name: 'Cancel', exact: true })); await sleep(1200); });
  } },

  { id: 'director-look-bible', title: 'Director: look bible (Rewrite with LLM only pointed at)', prep: async (page) => { await dirTab(page); await autoSyncOff(page); }, body: async ({ page, step }) => {
    await step('open-look-bible', async () => { await press(page, H(page, 'director look bible drawer')); await sleep(1500); });
    await step('genre', async () => { await press(page, H(page, 'director genre').filter({ hasText: /^Noir$/ })); await sleep(1500); });
    await step('film-reference', async () => { await typeIn(page, H(page, 'director film reference input'), 'Blade Runner', { delay: 55 }); await press(page, H(page, 'director add film reference')); await sleep(1000); });
    await step('mood-still', async () => {
      const chooser = page.waitForEvent('filechooser', { timeout: 8000 });
      await press(page, H(page, 'director upload mood still'));
      await (await chooser).setFiles(IMG[0]); await sleep(3000);
    });
    await step('edit-notes', async () => { const n = H(page, 'director look notes'); await press(page, n); await page.keyboard.press('Control+End'); await page.keyboard.type(' Keep the newsroom cold and blue.', { delay: 35 }); await sleep(600); });
    await step('rewrite', async () => { await point(page, H(page, 'director rewrite look notes'), { pause: 2200 }); });
  } },

  { id: 'director-setup', title: 'Director: Setup drawer', prep: async (page) => { await dirTab(page); await autoSyncOff(page); }, body: async ({ page, step }) => {
    await step('open-setup', async () => { await press(page, H(page, 'director setup drawer')); await sleep(1500); });
    await step('clip-length', async () => { await press(page, H(page, 'director setup option').filter({ hasText: /^15s$/ })); await sleep(1000); });
    await step('aspect', async () => { await press(page, H(page, 'director setup option').filter({ hasText: /^9:16$/ })); await sleep(1000); });
    await step('resolution', async () => { await press(page, H(page, 'director resolution option').filter({ hasText: /^1080p$/ })); await sleep(1000); });
    // The Generate audio SWITCH only sets a flag on the show (nothing is generated), but its label trips the Generate-button guard in lib.mjs, so it is flipped by hand.
    await step('audio', async () => { await point(page, page.locator('label').filter({ has: H(page, 'director generate audio') }), { pause: 500 }); await H(page, 'director generate audio').first().evaluate((el) => el.click()); await sleep(1200); });
    await step('close-setup', async () => { await press(page, H(page, 'director setup drawer')); await sleep(1200); });
  } },

  { id: 'director-llm-picker', title: 'Director: the Director LLM picker', prep: async (page) => { await dirTab(page); await autoSyncOff(page); }, body: async ({ page, step }) => {
    await step('point-at-picker', async () => { await point(page, H(page, 'director llm picker').first(), { pause: 1500 }); });
    await step('open-picker', async () => { await press(page, H(page, 'director llm picker').first()); await sleep(1800); });
    await step('look-at-option', async () => { await point(page, H(page, 'director llm option').first(), { pause: 1800 }); });
    await step('close-picker', async () => { await page.keyboard.press('Escape'); await sleep(600); if (await H(page, 'director llm option').first().isVisible().catch(() => false)) await press(page, H(page, 'director llm picker').first()); await sleep(1000); });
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
  // Director chapters: abort (and say so) any request to a function or to an LLM / generation host. None is expected; this is the safety net.
  if (chapter.id.startsWith('director-')) await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE }); // Copy Claude prompt only fills the clipboard
  if (chapter.id.startsWith('director-')) await ctx.route(/\/functions\/v1\/|api\.openai\.com|api\.anthropic\.com|fal\.(run|ai)|muapi|runpod|higgsfield|elevenlabs|replicate\.com|generativelanguage\.googleapis/i, (route) => { console.log(`    BLOCKED ${route.request().method()} ${new URL(route.request().url()).host}${new URL(route.request().url()).pathname.slice(0, 60)}`); return route.abort(); });
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  if (process.env.LOG_NET) page.on('request', (r) => { if (r.method() !== 'GET' && r.method() !== 'OPTIONS') console.log(`    net ${r.method()} ${new URL(r.url()).host}${new URL(r.url()).pathname.slice(0, 60)}`); });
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
    if (process.env.LOG_NET) console.log(`    (${((Date.now() - began) / 1000).toFixed(1)} s of action, hold ${hold} s)`);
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
