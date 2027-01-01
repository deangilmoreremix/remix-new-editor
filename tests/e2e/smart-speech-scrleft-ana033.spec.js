// tests/e2e/smart-speech-scrleft-ana033.spec.js
// ANA-033 Template timeline metadata preferred: in the REAL Personalization Modal, step 1 offers catalog Motion templates; choosing one and pressing
// Analyze video must use the template's own timing/text ("template-metadata") with no frame analysis and no model download.
//   APP=http://127.0.0.1:3241 node scripts/speech-live/run-locked.mjs scrleft npx playwright test --config=playwright.w3.config.js   (W3_SPEC=smart-speech-scrleft-ana033)
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, warmDevServer } from './smart-speech-helpers.js';
import { openModalStep1 } from './wave3-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3241';
const OUT = path.join(process.cwd(), 'docs/evidence/smart-speech/scrleft/ana033');
test.setTimeout(20 * 60 * 1000);

test('catalog Motion template chosen in the real modal: Analyze video reads the template timeline, not frames', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const context = await chromium.launchPersistentContext('/tmp/ss-managed/scrleft-ana-profile', { viewport: { width: 1500, height: 1000 }, args: ['--no-sandbox', '--disable-gpu'], executablePath: process.env.PW_CHROMIUM_PATH || undefined, ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}) });
  const requests = [];
  try {
    await disableTours(context);
    await warmDevServer(context, APP);
    const page = await context.newPage();
    context.on('request', (r) => { if (/huggingface|\.onnx|tesseract|\.wasm/i.test(r.url()) && !/127\.0\.0\.1/.test(r.url())) requests.push(r.url().slice(0, 140)); });
    await openModalStep1(page, APP);
    const root = page.locator('#remix-personalization-root');
    await root.locator('#guided-business-name-step1').fill('Acme Dental');
    await root.getByRole('button', { name: /^continue/i }).first().click();
    await root.getByText(/^Motion Studio$/).first().waitFor({ timeout: 60000 }).catch(async () => { await page.screenshot({ path: path.join(OUT, 'probe.png') }); fs.writeFileSync(path.join(OUT, 'probe.txt'), (await root.innerText()).slice(0, 3000)); });
    await root.getByText(/^Motion Studio$/).first().click({ timeout: 60000 });
    const card = root.getByTestId('motion-template-card').filter({ has: page.locator('[data-testid="motion-template-use"]:not([disabled])') }).first();
    await card.scrollIntoViewIfNeeded({ timeout: 120000 });
    const templateId = await card.getAttribute('data-template-id');
    const reqBefore = requests.length;
    await card.getByTestId('motion-template-use').click();
    const panel = root.getByTestId('video-analyzer');
    await panel.waitFor({ timeout: 60000 });
    await panel.getByTestId('va-analyze').click();
    await panel.getByTestId('va-result').waitFor({ timeout: 120000 });
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, 'template-analysis-in-modal.png') });
    const resultText = (await panel.getByTestId('va-result').innerText()).replace(/\s+/g, ' ');
    const out = { templateId, scenes: await panel.getByTestId('va-scene').count(), summary: (await panel.getByTestId('va-summary').innerText()).replace(/\s+/g, ' '), resultText: resultText.slice(0, 600), consentShown: await panel.getByTestId('va-consent').count(), splitButtons: await panel.getByTestId('va-split').count(), modelRequestsDuringAnalysis: requests.slice(reqBefore) };
    fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(out, null, 2));
    expect(resultText).toContain('template-metadata');
    expect(out.consentShown).toBe(0);
    expect(out.splitButtons).toBe(0);
    expect(out.scenes).toBeGreaterThan(0);
    expect(out.modelRequestsDuringAnalysis).toEqual([]);
  } finally { await context.close().catch(() => {}); }
});
