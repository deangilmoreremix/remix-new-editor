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
// Batch 5 (Edit tab chapters edit-*, Spaces chapter spaces-sidebar-workflows): OUT_NAME=out5. Edit chapters use two local fixtures (an mp3 cut from the demo video,
//   a 3-cue .srt) and a DejaVu font file for the caption font import; the mp3 is uploaded by addAudio() and removed again by cleanup2.mjs. Nothing runs a model: the mask
//   tool's Preview/Auto/frame click, Add translation, Follow subject's Start tracking, Download (local AI) and Install are only pointed at or never pressed. The guard also
//   covers edit-, spaces-, sets- and assistant- chapters (own GET /assets/* chunks are let through). edit-captions hides the floating Ask SmartVideo bubble because it
//   covers the Captions controls at the bottom of the inspector.
// Batch 6 (Spaces chapter spaces-music-composition): OUT_NAME=out6. Adds Music Prompt and Composition Plan nodes from the canvas palette and fills their fields; Write music direction is only pointed at.
// Batch 7 (chapters llm-skill-builder-more, edit-multicam-cut): OUT_NAME=out7. Local only: Blank skill, Copy SKILL.md (clipboard), Import SKILL.md (short typed text answers the paste box), Delete, and Cut to this camera.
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

// Batch 5 fixtures (Edit tab): a second take of the same sound (so Sync audio finds a real match), a tiny .srt and a free font to import. All local files.
const MP3 = `${dir}/inputs/Fashion shoot take 2.mp3`;
if (!fs.existsSync(MP3)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${dir}/inputs/Fashion shoot.mp4`, '-t', '12', '-vn', '-c:a', 'libmp3lame', '-b:a', '96k', MP3]);
const SRT = `${dir}/inputs/help-captions.srt`;
fs.writeFileSync(SRT, '1\n00:00:00,500 --> 00:00:02,500\nBackstage at the photoshoot\n\n2\n00:00:02,800 --> 00:00:05,000\nThe red dress is the hero of the day\n\n3\n00:00:05,300 --> 00:00:08,000\nLights, camera, action\n');
const FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf';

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

// Edit tab helpers (batch 5). Nothing here presses Generate, Transcribe, Add translation, Download, Install, Relink, Follow subject's Analyze, Preview or any render.
const editTab = async (page) => { await navTab(page, 'Edit').click(); await sleep(2500); await page.locator('.clip-card').first().waitFor({ timeout: 20000 }).catch(() => {}); await sleep(800); };
const trackRow = (page, n) => page.locator('.track-row[data-track-id]').nth(n);
const clipOn = (page, n, i = 0) => trackRow(page, n).locator('.clip-card').nth(i);
const itemText = (page, text) => page.locator('.mp__asset-item[data-asset-id]').filter({ hasText: text });
/** Prelude (not in the clip): the second take of the sound goes into the media pool (an upload, removed again by cleanup2.mjs). */
async function addAudio(page) {
  await page.locator("button[title='Add video (upload, drag and drop, or link)']").click(); await sleep(1000);
  await page.locator('[data-testid="add-video-file"]').setInputFiles(MP3);
  await page.getByText(/file added to the media pool/i).first().waitFor({ timeout: 60000 }); await sleep(1500);
  await page.locator('button.element-modal__close').click(); await sleep(1500);
}
/** Real right-click with the visible cursor on it. */
const rightClick = async (page, loc) => {
  const el = loc.filter({ visible: true }).first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  const box = await el.boundingBox({ timeout: 4000 });
  if (!box) throw new Error('nothing to right-click: ' + loc);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 24 }); await sleep(450);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' }); await sleep(700);
};
/** Click with Ctrl held (select several items). */
const ctrlClick = async (page, loc) => {
  const el = loc.filter({ visible: true }).first();
  const box = await el.boundingBox({ timeout: 4000 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 24 }); await sleep(400);
  await page.keyboard.down('Control'); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await page.keyboard.up('Control');
};
const menuItem = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true });
/** A range slider: scroll it into view first (the inspector scrolls), then click at a fraction of its width. */
/** Scroll an inspector control to the middle of the panel (the Ask SmartVideo bubble sits over the bottom right corner and would swallow a click there). */
const centre = (loc) => loc.filter({ visible: true }).first().evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
const pointC = async (page, loc, o) => { await centre(loc); await sleep(250); return point(page, loc, o); };
const pressC = async (page, loc, opts) => { await centre(loc); await sleep(300); return press(page, loc, opts); };
const slideEdit = async (page, loc, frac) => { await centre(loc); await sleep(300); await slideTo(page, loc, frac); };
const openInspector = async (page) => { const b = page.locator("button[title='Show inspector']"); if (await b.isVisible().catch(() => false)) await press(page, b); await sleep(1200); };
const scrollInspector = (page, to) => page.evaluate((t) => { const e = document.querySelector('.clip-properties-panel'); if (e) e.scrollTop = t === 'end' ? e.scrollHeight : t; }, to);
/** Playhead to a pixel on the ruler (2.5 s = 125 px at the default zoom; 0 s is at x = 432). */
const rulerAt = async (page, x) => { await page.mouse.click(x, 551); await sleep(300); };
/** Prelude: In at 10 s, Out at 15 s, Extract, so the clip is cut in two with spare footage on both sides of the cut (a transition needs that). */
async function cutOutMiddle(page) {
  await rulerAt(page, 930); await page.keyboard.press('i'); await sleep(300);
  await rulerAt(page, 1180); await page.keyboard.press('o'); await sleep(300);
  await page.locator('button', { hasText: /^Extract$/ }).click(); await sleep(1500);
  await rulerAt(page, 700);
}
/** Prelude: the same video a second time on V2 (another camera over the same stretch). Local only. */
async function secondCamera(page) {
  await page.locator('.mp__asset-item[data-asset-id]').first().dragTo(trackRow(page, 0).locator('.track-row__clips').first(), { targetPosition: { x: 5, y: 10 }, timeout: 20000 });
  await sleep(2500);
}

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

  // ---------------------------------------------------------------------------------------------- batch 5: Edit tab
  { id: 'edit-media-pool', title: 'Edit: the media pool (search, sort, folders, rename, menu)', prep: async (page) => { await editTab(page); await addAudio(page); }, body: async ({ page, step }) => {
    const search = page.getByPlaceholder('Search assets...');
    await step('search', async () => { await typeIn(page, search, 'take', { delay: 90 }); await sleep(1200); });
    await step('clear-search', async () => {
      const x = H(page, 'edit media clear search');
      if (await x.first().isVisible().catch(() => false)) await press(page, x); else { await search.press('Control+a'); await search.press('Backspace'); }
      await sleep(1000);
    });
    await step('sort', async () => {
      await press(page, page.locator("button[title='Sort by']")); await sleep(600);
      await pressMenuItem(page, menuItem(page, 'Name')); await sleep(1200);
      await press(page, page.locator("button[title='Sort by']")); await sleep(600);
      await pressMenuItem(page, menuItem(page, 'Type')); await sleep(1200);
    });
    await step('new-folder', async () => { await press(page, page.locator("button[title='New folder']")); await sleep(600); await page.keyboard.type('Takes', { delay: 120 }); await page.keyboard.press('Enter'); await sleep(1000); });
    await step('rename', async () => {
      await rightClick(page, itemText(page, 'Fashion shoot.mp4'));
      await pressMenuItem(page, menuItem(page, 'Rename')); await sleep(600);
      await page.keyboard.press('Control+a'); await page.keyboard.type('Fashion shoot A', { delay: 70 }); await page.keyboard.press('Enter'); await sleep(900);
    });
    await step('move', async () => {
      await rightClick(page, itemText(page, 'Fashion shoot A'));
      await point(page, menuItem(page, 'Move to folder'), { pause: 700 });
      const takes = page.locator('.mp__ctx-item', { hasText: /^Takes$/ }); await point(page, takes, { pause: 700 }); await takes.click(); await sleep(1500);
    });
    await step('open-folder', async () => {
      const folder = page.locator('.mp__folder-tile', { hasText: 'Takes' });
      await point(page, folder, { pause: 500 }); const fb = await folder.first().boundingBox(); await page.mouse.dblclick(fb.x + fb.width / 2, fb.y + fb.height / 2); await sleep(2000);
      await press(page, H(page, 'edit media go up')); await sleep(1200);
    });
    await step('transcribe-menu', async () => {
      await rightClick(page, itemText(page, 'take 2'));
      await point(page, menuItem(page, 'On your device (Whisper)'), { pause: 1500 });
      await page.keyboard.press('Escape'); await page.mouse.click(120, 700); await sleep(500);
    });
    await step('list-view', async () => { await press(page, page.locator("button[title='List view']")); await sleep(1500); await press(page, page.locator("button[title='Grid view']")); await sleep(600); });
  } },

  { id: 'edit-sync-audio', title: 'Edit: Sync audio and batch sync', prep: async (page) => { await editTab(page); await addAudio(page); }, body: async ({ page, step }) => {
    await step('open-menu', async () => { await rightClick(page, clipOn(page, 1)); await point(page, menuItem(page, 'Sync Audio...'), { pause: 900 }); });
    await step('open-sync', async () => { await pressMenuItem(page, menuItem(page, 'Sync Audio...')); await sleep(1200); });
    await step('pick-audio', async () => { await selectBy(page, H(page, 'edit sync audio pick'), 'Fashion shoot take 2.mp3'); await page.getByText('WAVEFORM').first().waitFor({ timeout: 20000 }); await sleep(600); });
    await step('result', async () => { await point(page, page.locator('.sync-dialog__result'), { pause: 1500 }); });
    await step('nudge', async () => {
      await press(page, H(page, 'edit sync nudge').nth(3)); await press(page, H(page, 'edit sync nudge').nth(3)); await sleep(500);
      await press(page, H(page, 'edit sync nudge').nth(1)); await sleep(700);
      await press(page, H(page, 'edit sync nudge reset')); await sleep(600);
    });
    await step('scratch', async () => { await press(page, H(page, 'edit sync scratch keep')); await sleep(900); await press(page, H(page, 'edit sync scratch replace')); await sleep(600); });
    await step('apply', async () => { await press(page, H(page, 'edit sync apply')); await sleep(2500); });
  } },

  { id: 'edit-batch-sync', title: 'Edit: batch sync (Create Timeline with Synced Audio)', prep: async (page) => { await editTab(page); await addAudio(page); }, body: async ({ page, step }) => {
    await step('select-both', async () => {
      await press(page, itemText(page, 'Fashion shoot.mp4')); await sleep(500);
      await ctrlClick(page, itemText(page, 'take 2')); await sleep(600);
    });
    await step('batch-menu', async () => { await rightClick(page, itemText(page, 'take 2')); await point(page, menuItem(page, 'Create Timeline with Synced Audio'), { pause: 1200 }); await menuItem(page, 'Create Timeline with Synced Audio').first().click(); await sleep(3500); });
    await step('batch-dialog', async () => { await point(page, H(page, 'edit batch sync audio pick').first(), { pause: 1500 }); await typeIn(page, H(page, 'edit batch sync name'), 'Take 2 synced', { delay: 60 }); });
    await step('batch-create', async () => { await press(page, H(page, 'edit batch sync create')); await sleep(3000); });
  } },

  { id: 'edit-mask-tool', title: 'Edit: Mask tool (describe, settings; Preview not pressed)', prep: async (page) => { await editTab(page); }, body: async ({ page, step }) => {
    await step('pick-tool', async () => { await press(page, page.locator("button[title='Mask Tool (X)']")); await sleep(900); });
    await step('open-clip', async () => { const b = await clipOn(page, 1).boundingBox(); await page.mouse.move(b.x + 400, b.y + 30, { steps: 24 }); await sleep(400); await page.mouse.dblclick(b.x + 400, b.y + 30); await sleep(3000); });
    await step('backend', async () => { await point(page, page.locator("button[title='On-device SAM (runs in your browser)']"), { pause: 1500 }); await point(page, page.locator("button[title='Local SAM 3 (on-device frame preview + clip tracking)']"), { pause: 1000 }); });
    await step('describe', async () => { await typeIn(page, H(page, 'edit mask text prompt'), 'the red dress', { delay: 70 }); });
    await step('modes', async () => { await press(page, page.locator("button[title='Click to select']")); await sleep(1000); await press(page, page.locator("button[title='Box selection']")); await sleep(1000); await press(page, page.locator("button[title='Text prompt']")); await sleep(600); });
    await step('settings', async () => {
      await press(page, page.locator("button[title='Mask cutoff and edge settings']")); await sleep(900);
      await slideEdit(page, H(page, 'edit mask cutoff'), 0.6); await sleep(500);
      await slideEdit(page, H(page, 'edit mask edge blur'), 0.3); await sleep(500);
      await slideEdit(page, H(page, 'edit mask edge feather'), 0.4); await sleep(800);
    });
    await step('src-mask', async () => { await point(page, H(page, 'edit mask view source'), { pause: 700 }); await point(page, H(page, 'edit mask view mask'), { pause: 1500 }); });
    await step('preview', async () => { await point(page, page.locator('button', { hasText: /^Preview$/ }), { pause: 2500 }); });
  } },

  { id: 'edit-clip-properties', title: 'Edit: clip properties (speed, opacity, fade, volume, transform, crop)', prep: async (page) => {
    await editTab(page); await addAudio(page);
    // the second take of the sound goes on A2 as a clip of its own, so it has a Volume control (the video's own sound is linked to the picture)
    await itemText(page, 'take 2').first().dragTo(trackRow(page, 3).locator('.track-row__clips').first(), { targetPosition: { x: 5, y: 10 }, timeout: 20000 }); await sleep(2500);
    await rulerAt(page, 600); // playhead inside the clip, so the fade does not leave the viewer black
  }, body: async ({ page, step }) => {
    await step('select-clip', async () => { await press(page, clipOn(page, 1)); await sleep(500); await openInspector(page); });
    await step('speed', async () => { await slideEdit(page, H(page, 'edit clip speed rate'), 0.22); await sleep(800); });
    await step('opacity', async () => { await slideEdit(page, H(page, 'edit clip opacity level'), 0.8); await sleep(800); });
    await step('fade', async () => { await slideEdit(page, H(page, 'edit clip fade').nth(0), 0.25); await slideEdit(page, H(page, 'edit clip fade').nth(1), 0.25); await sleep(600); });
    await step('transform', async () => { await slideEdit(page, H(page, 'edit transform slider').nth(0), 0.62); await slideEdit(page, H(page, 'edit transform slider').nth(2), 0.4); await sleep(800); });
    await step('fill', async () => { await pressC(page, page.locator('[data-testid="transform-fill"]')); await sleep(1200); });
    await step('fit', async () => { await selectBy(page, H(page, 'edit transform fit'), 'Cover (fill frame)'); await sleep(800); });
    await step('crop', async () => { await slideEdit(page, H(page, 'edit transform crop').nth(0), 0.25); await slideEdit(page, H(page, 'edit transform crop').nth(1), 0.25); await sleep(800); });
    await step('keyframe', async () => { await pressC(page, page.locator('[data-testid="transform-key"]')); await sleep(1000); await pressC(page, H(page, 'edit transform clear keys')); await sleep(1000); });
    await step('volume', async () => { await press(page, clipOn(page, 3)); await sleep(1200); await slideEdit(page, H(page, 'edit clip volume level'), 0.4); await sleep(800); });
  } },

  { id: 'edit-transitions-zoom', title: 'Edit: transitions, zoom and Follow subject', prep: async (page) => {
    await editTab(page); await cutOutMiddle(page);
    await clipOn(page, 1, 0).click(); await sleep(500); await openInspector(page);
  }, body: async ({ page, step }) => {
    const idxSelect = async (loc, i) => { await point(page, loc, { pause: 500 }); await loc.filter({ visible: true }).first().selectOption({ index: i }); await page.mouse.move(1500, 800, { steps: 12 }); await sleep(400); };
    await step('select-clip', async () => { await press(page, clipOn(page, 1, 0)); await sleep(600); await scrollInspector(page, 'end'); await sleep(600); await point(page, page.locator('[data-testid="clip-transition"]'), { pause: 900 }); });
    await step('pick-transition', async () => { await press(page, page.locator('[data-testid="clip-transition"]').getByText('Dip to Black', { exact: true })); await sleep(900); });
    await step('length', async () => { await slideEdit(page, H(page, 'edit transition length'), 0.75); await sleep(800); });
    await step('add-transition', async () => { await press(page, H(page, 'edit transition add')); await sleep(1500); });
    await step('zoom-shape', async () => { await scrollInspector(page, 'end'); await sleep(500); await idxSelect(page.locator('select[aria-label="Zoom shape"]'), 1); await sleep(800); });
    await step('zoom-amount', async () => { await slideEdit(page, H(page, 'edit zoom amount'), 0.2); await sleep(800); });
    await step('zoom-focus', async () => { await slideEdit(page, H(page, 'edit zoom focus').nth(0), 0.7); await slideEdit(page, H(page, 'edit zoom focus').nth(1), 0.3); await sleep(800); });
    await step('follow-open', async () => { await press(page, page.getByRole('button', { name: 'Follow subject…' })); await sleep(2500); });
    await step('follow-box', async () => {
      const r = await page.locator('.cc-tracking-body main').boundingBox();
      const x0 = r.x + r.width * 0.42, y0 = r.y + r.height * 0.12, x1 = r.x + r.width * 0.68, y1 = r.y + r.height * 0.62;
      await page.mouse.move(x0, y0, { steps: 20 }); await sleep(400); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 30 }); await page.mouse.up(); await sleep(1000);
      await slideTo(page, H(page, 'edit follow zoom amount'), 0.4); await sleep(800);
    });
    await step('follow-close', async () => { await press(page, page.locator('.cc-tracking-header button')); await sleep(1500); });
  } },

  { id: 'edit-captions', title: 'Edit: captions (import .srt, look, font, export)', prep: async (page) => {
    await editTab(page); await clipOn(page, 1).click(); await sleep(500); await openInspector(page);
    await page.addStyleTag({ content: '[aria-label="Ask SmartVideo"]{visibility:hidden!important}' }); // the floating help bubble sits over the Captions controls at the bottom of the inspector
  }, body: async ({ page, step }) => {
    page.removeAllListeners('dialog'); page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('Bold serif') : d.dismiss()).catch(() => {})); // "Name this caption look" is a browser prompt
    await step('open-captions', async () => { await scrollInspector(page, 'end'); await sleep(400); const hb = await page.getByText(/^Captions$/i).filter({ visible: true }).last().boundingBox({ timeout: 5000 }); await page.mouse.move(hb.x + 6, hb.y + hb.height / 2, { steps: 24 }); await sleep(500); await page.mouse.click(hb.x + 6, hb.y + hb.height / 2); await sleep(1200); await scrollInspector(page, 'end'); await sleep(600); }); /* the header sits next to the Ask SmartVideo bubble: click its left end */
    await step('import-srt', async () => {
      const chooser = page.waitForEvent('filechooser', { timeout: 8000 }); chooser.catch(() => {});
      await pressC(page, page.getByRole('button', { name: 'Import .srt' }));
      await (await chooser).setFiles(SRT); await sleep(2000);
    });
    await step('cues', async () => { await pointC(page, page.locator('[data-testid="caption-cue-editor"]'), { pause: 2500 }); });
    await step('style', async () => { const sel = page.locator('select[aria-label="Caption style"]'); await pointC(page, sel, { pause: 500 }); await sel.selectOption({ index: 3 }); await page.mouse.move(1500, 800, { steps: 12 }); await sleep(900); });
    await step('translation', async () => { await pointC(page, H(page, 'edit caption add translation'), { pause: 2500 }); });
    await step('save-look', async () => { await pressC(page, H(page, 'edit caption save look').first()); await sleep(1500); await pointC(page, page.locator('[data-testid="caption-preset"]'), { pause: 1200 }); });
    await step('import-font', async () => {
      const chooser = page.waitForEvent('filechooser', { timeout: 8000 }); chooser.catch(() => {});
      await pressC(page, page.getByRole('button', { name: 'Import font…' }));
      await (await chooser).setFiles(FONT); await sleep(2000);
      const sel = page.locator('[data-testid="caption-font"]'); await pointC(page, sel, { pause: 500 });
      await sel.selectOption({ label: 'DejaVu Serif (imported)' }).catch(async () => { await sel.selectOption({ index: 1 }); }); await page.mouse.move(1500, 800, { steps: 12 }); await sleep(800);
    });
    await step('export', async () => {
      for (const t of ['caption-export-srt', 'caption-export-vtt']) { await pressC(page, page.locator(`[data-testid="${t}"]`)); await sleep(900); }
      await pressC(page, H(page, 'edit caption export txt')); await sleep(1200);
    });
  } },

  { id: 'edit-multicam', title: 'Edit: multicam (cut to this camera, group, ungroup)', prep: async (page) => {
    await editTab(page); await secondCamera(page);
    await clipOn(page, 0).click().catch(() => {}); await sleep(500); await openInspector(page);
  }, body: async ({ page, step }) => {
    await step('two-cameras', async () => { await point(page, clipOn(page, 0), { pause: 800 }); await point(page, clipOn(page, 1), { pause: 1200 }); });
    await step('select', async () => { await press(page, clipOn(page, 0)); await sleep(600); await scrollInspector(page, 'end'); await sleep(500); await point(page, page.locator('[data-testid="clip-multicam"]'), { pause: 900 }); });
    await step('length', async () => { await slideEdit(page, H(page, 'edit multicam length'), 0.3); await sleep(800); });
    await step('group', async () => { await scrollInspector(page, 'end'); await press(page, page.locator('[data-testid="create-multicam-group"]')); await sleep(2500); });
    await step('group-panel', async () => { await press(page, clipOn(page, 0)); await sleep(1000); await scrollInspector(page, 'end'); await sleep(700); await point(page, H(page, 'edit multicam ungroup').first(), { pause: 1200 }); const cams = page.locator('.clip-properties-panel button').filter({ hasText: /^Fashion shoot\.mp4$/ }); await press(page, cams.nth(1)); await sleep(1500); });
    await step('ungroup', async () => { await press(page, clipOn(page, 1)); await sleep(900); await scrollInspector(page, 'end'); await sleep(600); await press(page, H(page, 'edit multicam ungroup').first()); await sleep(2000); });
  } },

  { id: 'edit-packs-health', title: 'Edit: plugin packs, media health and local AI models', prep: async (page) => { await editTab(page); }, body: async ({ page, step }) => {
    await step('open-library', async () => { await point(page, clipOn(page, 1), { pause: 600 }); await press(page, clipOn(page, 1)); await sleep(600); await openInspector(page); await pressC(page, page.getByRole('button', { name: /Browse library/ })); await sleep(2500); });
    await step('extensions', async () => { await press(page, page.getByRole('tab', { name: /^Extensions/ })); await sleep(1500); });
    await step('install-fields', async () => {
      await point(page, H(page, 'edit pack file').last(), { pause: 900 });
      await typeIn(page, H(page, 'edit pack url'), 'https://example.com/my-pack.json', { delay: 45 });
      await point(page, H(page, 'edit pack install url'), { pause: 1800 });
    });
    await step('close-library', async () => { await page.keyboard.press('Escape'); await sleep(800); if (await H(page, 'edit pack url').first().isVisible().catch(() => false)) await press(page, page.getByRole('button', { name: /^(Close|×)$/ })); await sleep(800); });
    await step('media-health', async () => { await press(page, page.getByText('Media tools', { exact: true })); await sleep(800); await press(page, page.locator('button', { hasText: /^Media health$/ })); await sleep(1800); });
    await step('check-media', async () => { await press(page, H(page, 'edit health check')); await sleep(2500); await point(page, H(page, 'edit health relink all'), { pause: 1500 }); });
    await step('local-ai', async () => { await press(page, page.locator('button', { hasText: /^Local AI$/ })); await sleep(2000); await point(page, page.getByRole('button', { name: /^Download/ }).first(), { pause: 2500 }); });
  } },

  { id: 'edit-track-controls', title: 'Edit: track controls, track height and zoom, In/Out and Loop', prep: async (page) => { await editTab(page); }, body: async ({ page, step }) => {
    const label = () => trackRow(page, 0).locator('.track-row__label');
    await step('rename-track', async () => { await rightClick(page, label()); await pressMenuItem(page, menuItem(page, 'Rename Track')); await sleep(600); await page.keyboard.press('Control+a'); await page.keyboard.type('B-roll', { delay: 90 }); await page.keyboard.press('Enter'); await sleep(900); });
    await step('track-colour', async () => { await rightClick(page, label()); await point(page, menuItem(page, 'Track Color'), { pause: 900 }); await press(page, H(page, 'edit track color swatch').nth(3)); await sleep(1200); await page.keyboard.press('Escape'); await page.mouse.click(1100, 640); await sleep(500); });
    await step('track-height', async () => { await slideEdit(page, H(page, 'edit timeline track height'), 0.85); await sleep(1000); });
    await step('timeline-zoom', async () => { await slideEdit(page, H(page, 'edit timeline zoom'), 0.9); await sleep(1000); });
    await step('set-in', async () => { await rulerAt(page, 640); await press(page, page.locator('button', { hasText: /^In$/ })); await sleep(700); });
    await step('set-out', async () => { await rulerAt(page, 1100); await press(page, page.locator('button', { hasText: /^Out$/ })); await sleep(900); });
    await step('loop', async () => { await press(page, H(page, 'edit range loop')); await sleep(900); await press(page, H(page, 'edit range clear')); await sleep(900); });
    await step('delete-empty', async () => { await rightClick(page, label()); await press(page, menuItem(page, 'Delete Empty Tracks')); await sleep(1500); });
  } },

  { id: 'edit-overlay-settings', title: 'Edit: overlay settings (start, end, position, extend, delete)', prep: async (page) => { await editTab(page); }, body: async ({ page, step }) => {
    await step('open-library', async () => { await press(page, page.locator('button', { hasText: /^Library$/ })); await sleep(2500); await press(page, page.locator('button', { hasText: /^Headlines/ }).first()); await sleep(1500); });
    await step('add-overlay', async () => { await point(page, page.locator('button[aria-label*="Add"], button[title*="Add"]').nth(0), { pause: 500 }); const b = await page.locator('button:has-text("+")').filter({ visible: true }).first().boundingBox(); if (!b) throw new Error('no visible + button to add the overlay'); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sleep(3500); });
    await step('start-end', async () => { await typeIn(page, H(page, 'edit overlay start'), '1', { delay: 90 }); await page.keyboard.press('Tab'); await typeIn(page, H(page, 'edit overlay end'), '5', { delay: 90 }); await page.keyboard.press('Tab'); await sleep(900); });
    await step('position', async () => { await point(page, page.locator('.overlay-settings-panel, [data-testid="overlay-settings"]').first().or(H(page, 'edit overlay reset position')), { pause: 600 }); await press(page, H(page, 'edit overlay reset position')); await sleep(900); });
    await step('extend', async () => { await press(page, H(page, 'edit overlay extend end')); await sleep(1500); });
    await step('delete', async () => { await press(page, H(page, 'edit overlay delete')); await sleep(1800); });
  } },
  { id: 'spaces-sidebar-workflows', title: 'Spaces: spaces list, models panel, workflows', prep: async (page) => { await page.locator('button.top-nav__tab').filter({ hasText: /^\s*Spaces\s*$/i }).click(); await sleep(5500); }, body: async ({ page, step }) => {
    const tool = (n) => H(page, 'spaces sidebar tool').nth(n);
    await step('new-space', async () => { await press(page, H(page, 'spaces new space')); await sleep(1500); });
    await step('rename', async () => { const t = H(page, 'spaces space tab').last(); await point(page, t, { pause: 500 }); await t.dblclick(); await sleep(600); await page.keyboard.press('Control+a'); await page.keyboard.type('Product shots', { delay: 80 }); await page.keyboard.press('Enter'); await sleep(1200); });
    await step('models', async () => { await press(page, tool(1)); await sleep(1500); });
    await step('search', async () => { await typeIn(page, H(page, 'spaces panel search models'), 'flux 2 dev', { delay: 90 }); await page.mouse.move(1000, 600, { steps: 14 }); await sleep(1500); });
    await step('add-node', async () => { await press(page, H(page, 'spaces panel model card').first()); await sleep(2500); });
    await step('workflows', async () => { await press(page, tool(0)); await sleep(1500); });
    await step('save-workflow', async () => { await press(page, H(page, 'spaces workflow save')); await sleep(1200); await page.keyboard.press('Control+a'); await page.keyboard.type('Flux still', { delay: 90 }); await page.keyboard.press('Enter'); await sleep(1500); });
    await step('load-workflow', async () => { await rightClick(page, page.getByText('Flux still', { exact: true }).first()); await press(page, H(page, 'spaces workflow load').first()); await sleep(3000); });
    await step('close-panel', async () => { await press(page, H(page, 'spaces close side panel')); await sleep(1200); });
  } },
  // Batch 6: Spaces / Music prompt and Composition plan nodes. Both are utility nodes added from the canvas palette (Space bar); only text fields, a length list and
  // section buttons are used. "Write music direction" (an LLM call) is only pointed at, never pressed; the node has no Run button of its own.
  { id: 'spaces-music-composition', title: 'Spaces: Music prompt and Composition plan nodes', prep: async (page) => { await page.locator('button.top-nav__tab').filter({ hasText: /^\s*Spaces\s*$/i }).click(); await sleep(5500); }, body: async ({ page, step }) => {
    const addNode = async (label, x, y) => { await page.mouse.move(x, y, { steps: 20 }); await page.mouse.click(x, y); await sleep(500); await page.keyboard.press('Space'); await sleep(900); await typeIn(page, H(page, 'spaces palette search'), label, { delay: 80 }); await sleep(600); await press(page, page.locator('.np__item', { hasText: label }).first()); await sleep(1800); await page.mouse.move(1000, 900, { steps: 12 }); };
    await step('add-music-node', async () => { await addNode('Music Prompt', 600, 170); });
    await step('genre-mood', async () => { await typeIn(page, H(page, 'spaces node music genre'), 'cinematic', { delay: 70 }); await typeIn(page, H(page, 'spaces node music mood'), 'hopeful', { delay: 70 }); });
    await step('style-tempo', async () => { await typeIn(page, H(page, 'spaces node music style'), 'orchestral', { delay: 70 }); await typeIn(page, H(page, 'spaces node music tempo'), '92 bpm', { delay: 70 }); });
    await step('direction', async () => { await typeIn(page, H(page, 'spaces node music notes'), 'Soft strings build to a warm finish', { delay: 60 }); });
    await step('write-button', async () => { await point(page, H(page, 'spaces node music write'), { pause: 900 }); });
    await step('add-plan-node', async () => { await addNode('Composition Plan', 1250, 170); });
    await step('global-styles', async () => { await typeIn(page, H(page, 'spaces node plan global styles'), 'orchestral, cinematic', { delay: 70 }); await typeIn(page, H(page, 'spaces node plan avoid styles'), 'electronic', { delay: 70 }); });
    await step('first-section', async () => { await typeIn(page, H(page, 'spaces node plan section styles'), 'quiet, mysterious', { delay: 70 }); await selectBy(page, H(page, 'spaces node plan section length'), '10s'); });
    await step('add-section', async () => { await press(page, H(page, 'spaces node plan add section')); await sleep(900); await press(page, H(page, 'spaces node plan add section')); await sleep(1200); });
    await step('remove-section', async () => { await press(page, H(page, 'spaces node plan remove section').last()); await sleep(1500); });
  } },

  // Batch 7: the Skill builder items batch 3 did not show (Blank skill, Copy SKILL.md, Import SKILL.md, Delete) and Multicam's Cut to this camera.
  // Everything is local: the skill list lives in the browser, Copy SKILL.md only fills the clipboard, and Import SKILL.md reads a short SKILL.md typed into the browser's own paste box.
  { id: 'llm-skill-builder-more', title: 'Skill builder: blank skill, copy, import and delete', prep: async (page) => { await llmTab(page); }, body: async ({ page, step }) => {
    await step('open-skills', async () => { await llmTab(page); await press(page, page.locator('button').filter({ hasText: /^\s*Skills\s*$/ }), { pause: 300 }); await sleep(900); await press(page, H(page, 'llm new skill'), { pause: 250 }); });
    await step('blank-skill', async () => { await press(page, H(page, 'llm blank skill'), { pause: 400 }); await sleep(1200); });
    await step('fill-blank', async () => {
      await typeIn(page, H(page, 'llm skill name'), 'quick-gap-check', { delay: 30 });
      await typeIn(page, H(page, 'llm skill description'), 'Looks for gaps in the timeline. Use before a final export.', { delay: 12 });
      await press(page, H(page, 'llm save skill'), { pause: 250 });
    });
    await step('copy-skill', async () => { await press(page, H(page, 'llm copy skill md'), { pause: 450 }); await sleep(900); });
    await step('import-skill', async () => {
      // window.prompt is the app's own paste box; it is not part of the page, so it is answered here with a short local SKILL.md.
      // Only a prompt is answered; any other dialog is dismissed. The handler is removed when the step ends.
      const SKILL_MD = '---\nname: caption-check\ndescription: Checks that every caption fits on screen. Use before export.\n---\n# Caption check\n\nList the captions that run past the frame.';
      const onDialog = (d) => (d.type() === 'prompt' ? d.accept(SKILL_MD) : d.dismiss()).catch(() => {});
      page.removeAllListeners('dialog'); page.on('dialog', onDialog);
      try {
        await press(page, H(page, 'llm import skill'), { pause: 450 }); await sleep(1800);
      } finally { page.off('dialog', onDialog); }
      // the imported skill must now be in the skills list (the app selects it and shows its name)
      const imported = H(page, 'llm skill list item').filter({ hasText: 'caption-check' });
      if (!(await imported.first().isVisible().catch(() => false))) throw new Error('import-skill: "caption-check" is not in the skills list after Import SKILL.md');
      await sleep(700);
    });
    await step('delete-skill', async () => {
      // Select the custom skill made in this run (not a built-in) first, then press Delete. A custom skill is deleted without a confirmation;
      // if a confirmation does appear it is accepted only when it asks to delete, otherwise dismissed. The handler is removed afterwards.
      const item = H(page, 'llm skill list item').filter({ hasText: 'caption-check' });
      const onDialog = (d) => (d.type() === 'confirm' && /delete/i.test(d.message()) ? d.accept() : d.dismiss()).catch(() => {});
      page.removeAllListeners('dialog'); page.on('dialog', onDialog);
      try {
        await press(page, item.first(), { pause: 700 }); await sleep(900);
        if (!(await H(page, 'llm skill name').first().inputValue().then((v) => v === 'caption-check').catch(() => false))) throw new Error('delete-skill: the custom skill caption-check is not the selected skill');
        await press(page, H(page, 'llm delete skill'), { pause: 450 }); await sleep(1500);
      } finally { page.off('dialog', onDialog); }
      if (await H(page, 'llm skill list item').filter({ hasText: 'caption-check' }).count()) throw new Error('delete-skill: "caption-check" is still in the skills list after Delete');
      await sleep(1200);
    });
  } },

  { id: 'edit-multicam-cut', title: 'Edit: multicam, Cut to this camera', prep: async (page) => {
    await editTab(page); await secondCamera(page);
    await clipOn(page, 0).click().catch(() => {}); await sleep(500); await openInspector(page);
  }, body: async ({ page, step }) => {
    await step('two-cameras', async () => { await point(page, clipOn(page, 0), { pause: 800 }); await point(page, clipOn(page, 1), { pause: 1200 }); });
    await step('select', async () => { await press(page, clipOn(page, 0)); await sleep(600); await scrollInspector(page, 'end'); await sleep(500); await point(page, page.locator('[data-testid="clip-multicam"]'), { pause: 900 }); });
    await step('length', async () => { await slideEdit(page, H(page, 'edit multicam length'), 0.3); await sleep(800); });
    await step('cut', async () => { await scrollInspector(page, 'end'); await press(page, H(page, 'edit multicam cut to camera')); await sleep(2000); });
    await step('result', async () => { await point(page, clipOn(page, 1), { pause: 1500 }); });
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
  if (chapter.id.startsWith('director-') || chapter.id === 'llm-skill-builder-more') await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE }); // Copy Claude prompt only fills the clipboard
  if ((/^(director|edit|sets|spaces|assistant)-/.test(chapter.id) || chapter.id === 'llm-skill-builder-more')) await ctx.route(/\/functions\/v1\/|api\.openai\.com|api\.anthropic\.com|fal\.(run|ai)|muapi|runpod|higgsfield|elevenlabs|replicate\.com|generativelanguage\.googleapis/i, (route) => { const u = new URL(route.request().url()); if (u.host === new URL(SITE).host && route.request().method() === 'GET' && /^\/assets\//.test(u.pathname)) return route.continue(); /* the app's own script chunks (some have "muapi" in their file name) are not provider calls */ console.log(`    BLOCKED ${route.request().method()} ${u.host}${u.pathname.slice(0, 60)}`); return route.abort(); });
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
