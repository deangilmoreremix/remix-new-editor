// tests/e2e/video-analyzer-recognition.spec.js
//
// Analyze video, recognition rows (ANA-009..014, 025, 026, 028) in a real browser: the real worker reads six scenes of real footage,
// DETR finds objects, CLIP names product types / service settings / activities, Tesseract reads a headline and a caption and the layout
// decides which is which, a script line is matched to the scene pictures, and a scene is corrected by hand. No mocks; the models are
// downloaded after the consent step. Evidence goes to VA_REC_OUT (default docs/evidence/smart-speech/engana).
//
//   scripts/video-analyzer/make-recognition-clip.sh test-results/va-recognition/recognition.mp4
//   node node_modules/vite/bin/vite.js --config scripts/video-analyzer/harness/vite.config.mjs --port 5471 &
//   NODE_USE_ENV_PROXY=1 npx playwright test --config=playwright.video-analyzer.config.js video-analyzer-recognition
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const APP = process.env.APP || 'http://127.0.0.1:5471';
const OUT = process.env.VA_REC_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/engana');
const CLIP = '/@fs' + path.join(process.cwd(), 'test-results/va-recognition/recognition.mp4');
const PAID = /api\.openai\.com|api\.minimax|minimax\.io|elevenlabs|muapi|\/api\/agent-audio/i;

test.setTimeout(25 * 60 * 1000);

test('Analyze video: objects, product types, services, activities, headline vs caption, line-to-scene matching, manual correction', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1000, height: 2400 }, acceptDownloads: true });
  const paid = [];
  context.on('request', (r) => { if (PAID.test(r.url())) paid.push(r.url()); });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  const scene = (n) => page.getByTestId('va-scene').nth(n);

  await page.goto(`${APP}/?src=${encodeURIComponent(CLIP)}&business=Acme&cta=Book+your+visit`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('va-ocr').check();
  await page.getByTestId('va-visual').check();
  await page.getByTestId('va-analyze').click();
  const consent = page.getByTestId('va-consent');
  await consent.waitFor({ timeout: 120000 });
  await expect(consent).toContainText(/Object detector/);
  await expect(consent).toContainText(/CLIP/);
  await page.getByTestId('va-consent-yes').click();
  await page.getByTestId('va-result').waitFor({ timeout: 180000 });
  await expect(page.getByTestId('va-progress')).toHaveCount(0, { timeout: 20 * 60 * 1000 });
  await expect(page.getByTestId('va-error')).toHaveCount(0);
  expect(await page.getByTestId('va-scene').count()).toBeGreaterThanOrEqual(6);
  await expect(page.getByTestId('va-result')).toContainText('visual-recognition');

  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('va-download').click()]);
  await dl.saveAs(path.join(OUT, 'recognition.index.json'));
  const index = JSON.parse(fs.readFileSync(path.join(OUT, 'recognition.index.json'), 'utf8'));
  if (process.env.VA_EXPLORE) console.log(JSON.stringify(index.scenes.map((s) => ({ i: s.index, a: s.startSec, b: s.endSec, kind: s.kind, v: s.visual, t: s.onScreenText.map((x) => [x.text, x.kind, x.box && Math.round(x.box.y * 100)]) })), null, 1));
  // the six pieces of footage are at known times in the clip; a piece may be read as two scenes, so scenes are found by time
  const at = (sec) => index.scenes.find((s) => s.startSec <= sec && sec < s.endSec).index;
  // footage order and times: shampoo 0-3, gym 3-4.8, cooking 4.8-7.6, shop 7.6-10.1, ring box 10.1-12.2, espresso 12.2-15.2, card 15.2-18.2
  const SHAMPOO = at(1.5), GYM = at(3.9), COOK = at(6.2), SHOP = at(8.8), RING = at(11.1), COFFEE = at(13.7), CARD = at(16.8);
  expect(new Set([GYM, SHOP, COOK, RING, SHAMPOO, COFFEE, CARD]).size).toBe(7); // every piece of footage is its own scene
  await page.screenshot({ path: path.join(OUT, 'recognition-scenes.png'), fullPage: true });

  // objects (DETR, 80 COCO classes): people are found in the gym and the espresso scenes, with the score and the model named
  const labels = (i, g) => (index.scenes[i].visual?.[g] ?? []).map((t) => t.label);
  expect(labels(GYM, 'objects')).toContain('person');
  expect(labels(COFFEE, 'objects')).toContain('person');
  expect(index.scenes.some((sc) => sc.visual.objects.length > 1)).toBe(true);
  expect(index.scenes.every((sc) => sc.visual.objects.every((t) => t.source === 'detr' && t.score >= 0.7))).toBe(true);
  // service settings (CLIP): the hair-care scene looks like a salon
  expect(labels(SHAMPOO, 'services')).toContain('hair salon');
  // activities (CLIP, only when sure enough): cooking over a fire is named, the espresso scene has no activity above the bar
  expect(labels(COOK, 'activities')).toContain('person cooking');
  expect(index.scenes[COOK].visual.activities.find((t) => t.label === 'person cooking').score).toBeGreaterThanOrEqual(0.4);
  expect(labels(COFFEE, 'activities')).toEqual([]);
  // product types (CLIP): the bottle and the ring box, and the scene kind follows
  expect(labels(SHAMPOO, 'products')).toContain('hair care product bottle');
  expect(labels(RING, 'products')).toContain('ring or piece of jewellery');
  expect(index.scenes[SHAMPOO].kind).toBe('product');
  // each shown item says which model made it and how sure
  await expect(scene(SHAMPOO).getByTestId('va-service')).toContainText('CLIP');
  await expect(scene(GYM).getByTestId('va-object')).toContainText('DETR');
  // nothing is claimed for a plain card
  for (const g of ['products', 'services', 'activities']) expect(labels(CARD, g), `card ${g}`).toEqual([]);

  // headline and caption (OCR with positions; layout decides)
  const text = index.scenes[CARD].onScreenText;
  const head = text.find((t) => /Big News/i.test(t.text));
  const cap = text.find((t) => /next scene/i.test(t.text));
  expect(head?.kind).toBe('headline');
  expect(cap?.kind).toBe('caption');
  expect(head.box.y).toBeLessThan(cap.box.y);
  expect(head.box.h).toBeGreaterThan(cap.box.h);
  await expect(scene(CARD)).toContainText(/Big News.*headline/s);
  await expect(scene(CARD)).toContainText(/next scene.*caption/s);

  // line to scene matching and relevance
  const ask = async (q) => { await page.getByTestId('va-match-text').fill(q); await page.getByTestId('va-match-run').click(); await expect(page.getByTestId('va-match-result')).toContainText(`“${q}”`, { timeout: 120000 }); };
  const fits = async () => Promise.all(index.scenes.map((x) => x.index).map(async (i) => ({ i, rank: Number(await scene(i).getByTestId('va-fit').getAttribute('data-rank')), band: await scene(i).getByTestId('va-fit').getAttribute('data-band'), text: await scene(i).getByTestId('va-fit').innerText() })));
  const results = {};
  for (const [q, best] of [['a woman in a gym', GYM], ['cooking food over a campfire', COOK], ['a bottle of shampoo', SHAMPOO], ['a diamond ring in a small box', RING], ['a man making espresso with a coffee machine', COFFEE]]) {
    await ask(q);
    const f = await fits();
    results[q] = f;
    expect(f.find((x) => x.rank === 1).i, q).toBe(best);
    await expect(page.getByTestId('va-match-result')).toContainText(`best fit is scene ${best + 1}`);
    expect(f.find((x) => x.rank === 1).band).not.toBe('weak');
  }
  await ask('skiers on a snowy mountain at sunset');
  await expect(page.getByTestId('va-match-result')).toContainText('no scene looks like this line');
  results['skiers on a snowy mountain at sunset'] = await fits();
  expect((await fits()).every((x) => x.band === 'weak')).toBe(true);
  await page.screenshot({ path: path.join(OUT, 'recognition-matching.png'), fullPage: true });
  fs.writeFileSync(path.join(OUT, 'recognition-matching.json'), JSON.stringify(results, null, 2));

  // manual correction: the person fixes the type, the on-screen text and a wrong recognised item; the narration follows
  const SKIN = SHAMPOO;
  // the object detector is not perfect (it sees a horse in the hair-care scene): the person removes what is wrong
  const wrong = index.scenes[SKIN].visual.objects.find((t) => t.label === 'horse') ?? index.scenes[SKIN].visual.objects[0];
  await scene(SKIN).getByTestId('va-correct').locator('summary').click();
  await scene(SKIN).getByTestId('va-kind').selectOption('text');
  await expect(scene(SKIN)).toContainText('corrected by you');
  await scene(SKIN).getByTestId('va-fix-text').fill('Glow Serum Launch');
  await scene(SKIN).getByTestId('va-fix-save').click();
  await expect(scene(SKIN)).toContainText('Glow Serum Launch');
  await expect(scene(SKIN).getByTestId('va-script')).toHaveValue(/Glow Serum Launch/);
  if (wrong) {
    await scene(SKIN).locator(`[data-tag="${wrong.label}"] [data-testid="va-tag-remove"]`).click();
    await expect(scene(SKIN).locator(`[data-tag="${wrong.label}"]`)).toHaveCount(0);
  }
  await page.screenshot({ path: path.join(OUT, 'recognition-correction.png'), fullPage: true });
  // survives a reload (stored in the browser), and undo restores what was read
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('va-result').waitFor({ timeout: 60000 });
  await expect(scene(SKIN)).toContainText('Glow Serum Launch');
  await expect(scene(SKIN)).toContainText('corrected by you');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByTestId('va-download').click()]);
  await dl2.saveAs(path.join(OUT, 'recognition-corrected.index.json'));
  const fixed = JSON.parse(fs.readFileSync(path.join(OUT, 'recognition-corrected.index.json'), 'utf8'));
  expect(fixed.scenes[SKIN].corrected).toBe(true);
  expect(fixed.scenes[SKIN].kind).toBe('text');
  expect(fixed.scenes[SKIN].onScreenText[0]).toMatchObject({ text: 'Glow Serum Launch', manual: true });
  await scene(SKIN).getByTestId('va-correct').locator('summary').click();
  await scene(SKIN).getByTestId('va-fix-undo').click();
  await expect(scene(SKIN)).not.toContainText('corrected by you');
  await expect(scene(SKIN)).not.toContainText('Glow Serum Launch');

  expect(paid).toEqual([]);
  expect(errors).toEqual([]);
  await page.getByTestId('va-forget').click();
});
