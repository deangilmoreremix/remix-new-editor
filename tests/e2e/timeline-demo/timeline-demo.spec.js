// tests/e2e/timeline-demo/timeline-demo.spec.js
//
// Records a full, human-paced walkthrough of the live Timeline Editor (/timeline, the CineGen workspace):
// a base video is uploaded, then lower thirds, a lead generator, a list builder, other overlays, the library,
// clip properties and the export tab are used with real typing. Output (not committed):
//   node_modules/.cache/timeline-demo/master.mp4 + chapters.json
// scripts/timeline-demo/cut-clips.mjs then cuts clips/<chapter>.mp4 from the master.
//
//   1. npm run dev:ui-check                      (http://127.0.0.1:3100, no .env needed, dev auth bypass)
//   2. npm run capture:timeline-demo
//      CHAPTERS=lower-thirds,lead-generator ...  only those chapters (the base video is always set up first)
//   3. npm run cut:timeline-demo
//
// Nothing here generates (paid), exports, publishes or sends email: every chapter stops before such a button.
import { test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { closeApiModal } from '../guide-helpers.js';
import { VIEW, Recorder, installOverlay, caption, tag, click, hover, type, choose, sleep } from './human.js';

const ROOT = process.cwd();
const BASE = process.env.DEMO_BASE_URL || 'http://127.0.0.1:3100';
const OUT = process.env.TIMELINE_DEMO_DIR || path.join(ROOT, 'node_modules/.cache/timeline-demo');
const VIDEO = path.join(ROOT, 'scripts/guide-videos/media/sample-video.mp4');
const AUDIO = path.join(ROOT, 'scripts/guide-videos/media/sample-audio.mp3');
const only = (process.env.CHAPTERS || '').split(',').filter(Boolean);
const chromePath = process.env.PW_CHROMIUM_PATH || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);

test.use({
  viewport: VIEW,
  deviceScaleFactor: 1,
  bypassCSP: true,
  ...(chromePath ? { launchOptions: { executablePath: chromePath, args: ['--no-sandbox'] } } : {}),
});
test.setTimeout(30 * 60 * 1000);

test('timeline editor: full feature walkthrough', async ({ page }) => {
  const failures = [];
  const T = (id) => page.locator(`[data-testid="${id}"]`);
  const panel = page.locator('aside.addon-panel');
  const rec = new Recorder(page, OUT);

  // A step never stops the recording: a missing control is logged (with a screenshot) and the walkthrough goes on.
  const step = async (name, say, fn) => {
    console.log(`  - ${name}`);
    if (say) await caption(page, say);
    try { await fn(); } catch (e) {
      failures.push(`${name}: ${e.message.split('\n')[0]}`);
      console.log(`    ! ${name} failed: ${e.message.split('\n')[0]}`);
      fs.mkdirSync(path.join(OUT, 'failures'), { recursive: true });
      await page.screenshot({ path: path.join(OUT, 'failures', `${name.replace(/\W+/g, '-')}.png`) }).catch(() => {});
      await page.keyboard.press('Escape').catch(() => {});
    }
    await sleep(900);
  };
  const run = (id) => !only.length || only.includes(id);
  const chapter = async (id, title, fn) => {
    if (!run(id)) return;
    rec.chapter(id, title);
    await tag(page, title);
    await fn();
    await caption(page, '');
  };

  // ---- shared moves ----
  const openAddModal = () => click(page, T('overlay-lane').locator('button[aria-label="Add to timeline"]'));
  const modalTab = (name) => click(page, page.locator('[role=dialog] [role=tab], [role=tablist][aria-label="Categories"] [role=tab]').filter({ hasText: name }));
  const addOverlay = async (testId, tabName = 'Overlays & forms') => {
    await openAddModal();
    await sleep(900);
    await modalTab(tabName);
    await sleep(900);
    await click(page, T(testId));
    await sleep(1500);
  };
  const setTimes = async (start, end) => {
    const inputs = panel.locator('input[type=number]');
    if (await inputs.count() < 2) return;
    await type(page, inputs.nth(0), String(start), { delay: [90, 150] });
    await type(page, inputs.nth(1), String(end), { delay: [90, 150] });
    await page.keyboard.press('Tab');
  };
  const panelTab = (name) => click(page, panel.locator('button[data-addon-tab], button').filter({ hasText: new RegExp(`^${name}$`, 'i') }));
  // Types into the n-th visible text field of the settings panel (labels differ per add-on).
  const typeField = async (n, text) => {
    const fields = panel.locator('textarea, input[type=text]').filter({ visible: true });
    if (await fields.count() <= n) throw new Error(`panel has no text field #${n}`);
    await type(page, fields.nth(n), text);
  };
  const closePanel = () => click(page, panel.locator('button[aria-label="Close"]'));
  const playPreview = async (ms = 3500) => {
    await click(page, page.locator('button[aria-label="Play"], button[title^="Play"]').last()).catch(() => {});
    await sleep(ms);
    await page.keyboard.press('Space').catch(() => {});
  };

  // ---- setup (not recorded) ----
  await page.goto(`${BASE}/timeline?dev`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Project Manager').first().waitFor({ timeout: 90000 });
  await closeApiModal(page);
  await page.addStyleTag({ content: '#cinegen-editor-page > :first-child:not(:last-child),[data-ask-smartvideo],.ask-smartvideo-launcher,#ask-smartvideo-root{display:none!important}' });
  await installOverlay(page);
  await page.waitForTimeout(500);
  await rec.start();

  // ================= 1. Project and base video =================
  await chapter('project-and-media', 'New project + base video', async () => {
    await step('new-project', 'Start a new project', () => click(page, page.locator('button.pm-bottombar__btn:has-text("New Project")')));
    await step('name-project', 'Name it', () => type(page, page.locator('input[placeholder="Project name..."]'), 'Spring Launch Demo'));
    await step('create', 'Create and open the project', async () => {
      await click(page, page.locator('.pm-bottombar__btn--primary').first());
      await page.locator('button.top-nav__tab').first().waitFor({ timeout: 20000 });
      await sleep(1200);
    });
    await step('edit-tab', 'Open the Edit tab', () => click(page, page.locator('button.top-nav__tab', { hasText: /^Edit$/i })));
    await step('upload', 'Add the video: upload from your computer', async () => {
      await click(page, page.locator('button[title^="Add video"]'));
      await sleep(900);
      await page.locator('[data-testid="add-video-file"]').setInputFiles(VIDEO);
      await T('add-video-file').waitFor({ state: 'attached' });
      await page.getByText(/file added to the media pool/i).waitFor({ timeout: 30000 });
      await sleep(1200);
      await click(page, page.locator('[aria-label="Add video"] button').first());
    });
    await step('open-clip', 'Open the clip in the viewer', async () => {
      await page.locator('text=sample-video.mp4').first().dblclick();
      await sleep(1500);
    });
    await step('place-clip', 'Overwrite it onto the timeline', async () => {
      await click(page, page.getByRole('button', { name: 'Overwrite' }));
      await sleep(1500);
    });
  });

  // ================= 2. Timeline basics =================
  await chapter('timeline-basics', 'Timeline tools', async () => {
    await step('play', 'Play the clip from the start', async () => {
      await click(page, page.locator('button[title="Go to start"], button[aria-label="Go to start"]').last()).catch(() => {});
      await playPreview(3000);
    });
    for (const [title, say] of [['Blade Tool (B)', 'Blade: split a clip'], ['Ripple Trim (R)', 'Ripple trim'], ['Slip (Y)', 'Slip'], ['Slide (U)', 'Slide'], ['Selection Tool (V)', 'Back to the selection tool']]) {
      await step(`tool-${title}`, say, async () => { await click(page, page.locator(`.tool-sidebar button[title^="${title.split(' (')[0]}"]`)); await sleep(900); });
    }
    await step('zoom-fit', 'Fit the timeline to the view', () => click(page, page.locator('button[title="Fit timeline to view"]')));
    await step('add-track', 'Add a track', () => click(page, page.locator('button[title="Add Track"], button:has-text("Add Track")')));
  });

  // ================= 3. Lower thirds =================
  await chapter('lower-thirds', 'Lower thirds', async () => {
    await step('add-lower-third', 'Add a Lower Third overlay', () => addOverlay('add-overlay-lower-third'));
    await step('lt-timing', 'Set when it appears: start 1s, end 5s', () => setTimes(1, 5));
    await step('lt-template', 'Choose a lower-third template', async () => {
      const sel = panel.locator('select').first();
      const n = await sel.locator('option').count();
      for (let i = 1; i < Math.min(n, 4); i++) { await sel.selectOption({ index: i }); await sleep(1100); }
      await sel.selectOption({ index: 0 });
    });
    await step('lt-name', 'Type the speaker name', () => typeField(0, 'Alex Rivera'));
    await step('lt-title', 'Type the title', () => typeField(1, 'Head of Growth, Northwind'));
    await step('lt-style', 'Style: font, colours, animation', async () => {
      await panelTab('Style');
      await sleep(1500);
      const colors = panel.locator('input[type=color]');
      if (await colors.count()) { await hover(page, colors.first()); await sleep(700); }
      await panelTab('Basic');
    });
    await step('lt-preview', 'Play it back', async () => {
      await click(page, page.locator('button[title="Go to start"], button[aria-label="Go to start"]').last()).catch(() => {});
      await playPreview(6000);
    });
    await step('lt-animation-library', 'Animated titles also live in the Library', async () => {
      await closePanel().catch(() => {});
      await openAddModal();
      await modalTab('Animations');
      await sleep(900);
      await click(page, page.locator('button:has-text("Lower thirds")').first());
      await sleep(2500);
      await page.keyboard.press('Escape');
    });
  });

  // ================= 4. Lead generator =================
  await chapter('lead-generator', 'Lead generator', async () => {
    await step('open-designs', 'Browse lead-capture form designs', async () => {
      await openAddModal();
      await modalTab('Overlays & forms');
      await sleep(1500);
      await hover(page, T('design-lead-form-glass-split'));
      await sleep(1200);
      await hover(page, T('design-lead-form-neon-spotlight'));
      await sleep(1200);
    });
    await step('pick-design', 'Pick a design and place it', async () => {
      await click(page, T('design-lead-form-glass-split'));
      await sleep(1800);
    });
    await step('lead-timing', 'Show the form near the end of the video', () => setTimes(4, 6));
    await step('lead-design', 'Design: preview of the form', async () => { await panelTab('Design'); await sleep(1800); });
    await step('lead-styles', 'Styles: colours and fonts', async () => { await panelTab('Styles'); await sleep(1800); });
    await step('lead-text', 'Text: headline, sub-title and button', async () => {
      await panelTab('Text');
      await sleep(800);
      await typeField(0, 'Get the free growth checklist');
      await typeField(1, 'Enter your best email and we will send it');
      await typeField(2, 'Check your inbox!');
    });
    await step('lead-fields', 'Fields: what you ask for', async () => {
      await panelTab('Fields');
      await sleep(1000);
      await typeField(0, 'Work email');
    });
    await step('lead-integrations', 'Integrations: tracking pixels and where leads go', async () => {
      await panelTab('Integrations');
      await sleep(800);
      await typeField(0, '123456789012345');
    });
    await step('lead-leads-button', 'Collected leads live under Form Leads', async () => {
      await hover(page, page.locator('button:has-text("Leads")').first()).catch(() => {});
      await sleep(1500);
    });
  });

  // ================= 5. List builder =================
  await chapter('list-builder', 'List builder', async () => {
    await step('add-list-builder', 'Add a List Builder gate', () => addOverlay('add-list-builder'));
    await step('lb-text', 'Write the copy people will see', async () => {
      await panelTab('Text');
      await sleep(800);
      await typeField(0, 'Enter your email to watch the launch video');
    });
    await step('lb-button', 'Play button text', () => typeField(1, 'Watch now'));
    await step('lb-success', 'Success message', () => typeField(2, 'Thanks, enjoy the video!'));
    await step('lb-fields', 'Fields: ask for an email', async () => { await panelTab('Fields'); await sleep(1500); });
    await step('lb-styles', 'Styles: colours and layout', async () => { await panelTab('Styles'); await sleep(1800); });
    await step('lb-integrations', 'Integrations', async () => { await panelTab('Integrations'); await sleep(1800); });
  });

  // ================= 6. Other overlays and interactive add-ons =================
  await chapter('overlays-and-addons', 'Overlays and interactive add-ons', async () => {
    // [test id, caption, what to type: a list of [text-field index, text]; null = just show the panel]
    const more = [
      ['add-click-to-call', 'Call-to-action button', [[0, 'Book a free demo']]],
      ['add-overlay-text', 'Smart text overlay', 'smart-text'],
      ['add-overlay-sticker', 'Stickers', null],
      ['add-overlay-background', 'Wrapper / background', null],
      ['add-addon-pause', 'Pause the video', [[0, 'Ready to continue?']]],
      ['add-addon-hotspot', 'Clickable hotspot', [[0, 'Learn more']]],
      ['add-addon-path-choice', 'Choose-your-path question', [[0, 'What do you want to see next?'], [1, 'Pricing'], [2, 'Features']]],
    ];
    for (const [id, say, fill] of more) {
      await step(id, say, async () => {
        await addOverlay(id);
        if (fill === 'smart-text') {
          // The text box of Smart Text is a textarea or an editable block, not one of the generic fields.
          const box = panel.locator('textarea, [contenteditable="true"]').first();
          if (await box.count()) await type(page, box, 'Spring sale: 30% off this week');
        } else if (fill) {
          for (const [n, text] of fill) await typeField(n, text).catch(() => {});
        }
        await sleep(1200);
        await closePanel().catch(() => {});
      });
    }
  });

  // ================= 7. Library =================
  await chapter('library', 'Library: animations, effects, transitions, sounds', async () => {
    await step('open-library', 'Open the Library', () => click(page, T('open-library')));
    // Each category chip opens the big "Add to timeline" window on that category; look, hover a card, close.
    for (const [cat, say] of [['animations', 'Animations'], ['effects', 'Effects'], ['transitions', 'Transitions'], ['looks', 'Looks (colour LUTs)'], ['overlays', 'Overlays and forms'], ['sounds', 'Sounds'], ['stock', 'AI and stock media']]) {
      await step(`lib-${cat}`, say, async () => {
        await click(page, T(`library-cat-${cat}`));
        await sleep(1800);
        await hover(page, page.locator('[role=dialog] [role=button][aria-label]').nth(1)).catch(() => {});
        await sleep(1500);
        await page.keyboard.press('Escape');
        await sleep(600);
      });
    }
    await step('lib-search', 'Search the library', () => type(page, page.locator('input[aria-label="Search the library"]'), 'title'));
    await step('back-to-media', 'Back to the media pool', () => click(page, page.locator('[role=tab]', { hasText: /^Media$/ })));
  });

  // ================= 8. Clip properties =================
  await chapter('clip-properties', 'Clip properties: captions, effects, transitions', async () => {
    await step('select-clip', 'Select the video clip', () => click(page, page.locator('.clip-card--video').first()));
    await step('show-inspector', 'Open the inspector', async () => {
      if (!(await T('inspector-find').isVisible().catch(() => false))) await click(page, page.locator('button[title="Show inspector"]'));
      await sleep(1200);
    });
    await step('props-search', 'Find any setting', () => type(page, T('inspector-find'), 'caption'));
    await step('props-clear', 'Show all settings again', async () => { await type(page, T('inspector-find'), 'effect'); await sleep(900); await T('inspector-find').fill(''); await sleep(700); });
    for (const [sec, say] of [['clip-captions', 'Captions'], ['clip-effects', 'Effects and colour looks'], ['clip-transition', 'Transitions'], ['clip-animation', 'Animation keyframes'], ['clip-transform', 'Position, scale and rotation']]) {
      await step(sec, say, async () => {
        const el = T(sec).first();
        await el.scrollIntoViewIfNeeded();
        await hover(page, el);
        await sleep(1700);
      });
    }
  });

  // ================= 9. Export, Publish, Analytics =================
  await chapter('export-and-publish', 'Export, publish and analytics', async () => {
    await step('export-tab', 'Export settings', async () => { await click(page, page.locator('button.top-nav__tab', { hasText: /^Export$/i })); await sleep(2500); });
    await step('export-format', 'Format and aspect ratio', async () => { await hover(page, T('export-format')); await sleep(1500); await hover(page, T('export-aspect')); await sleep(1500); });
    await step('publish-tab', 'Publish: share and contacts', async () => { await click(page, page.locator('button.top-nav__tab', { hasText: /^Publish$/i })); await sleep(2500); });
    await step('analytics-tab', 'Analytics', async () => { await click(page, page.locator('button.top-nav__tab', { hasText: /^Analytics$/i })); await sleep(2500); });
    await step('back-to-edit', 'Back to the editor', async () => { await click(page, page.locator('button.top-nav__tab', { hasText: /^Edit$/i })); await sleep(1500); });
  });

  await caption(page, '');
  await sleep(1500);
  await rec.stop();
  fs.writeFileSync(path.join(OUT, 'failures.json'), JSON.stringify(failures, null, 2));
  console.log(`\nMaster: ${rec.file}\nSteps that did not find their control: ${failures.length}`);
  failures.forEach((f) => console.log(`  ! ${f}`));
});
