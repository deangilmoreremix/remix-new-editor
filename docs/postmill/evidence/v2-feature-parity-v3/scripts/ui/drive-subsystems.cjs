// PM-03: basic flows of the creative subsystems, run identically against upstream v2.0.0 and the final patched build (local fakes only, nothing is generated or published).
// usage: TREE=<upstream|patched> PARITY_ROOT=... node drive-subsystems.cjs <out.json>
const fs = require('fs'); const path = require('path');
const L = require('./lib.cjs');
const T = { timeout: 12000 };
const out = { tree: process.env.TREE, steps: [] };
const snap = async (page) => { const e = await L.extract(page); return { n_controls: e.controls.length, names: e.controls.map((c) => c.name).filter(Boolean).slice(0, 400), text: e.text.slice(0, 400) }; };
async function step(page, name, fn, expect) {
  const rec = { name };
  try { await fn(); await L.settle(page, 700); const s = await snap(page); rec.ok = true; rec.n_controls = s.n_controls; rec.names = s.names; rec.expect = {}; for (const [k, rx] of Object.entries(expect || {})) rec.expect[k] = s.text.concat(s.names).some((t) => new RegExp(rx, 'i').test(t)); }
  catch (e) { rec.ok = false; rec.error = String(e.message).split('\n')[0].slice(0, 160); }
  out.steps.push(rec); process.stdout.write(`${rec.ok ? 'ok ' : 'ERR'} ${name} ${rec.error || JSON.stringify(rec.expect)}\n`);
}
(async () => {
  const browser = await L.launch();
  const ctx = await L.newCtx(browser, { vp: 'desktop' });
  await ctx.addCookies([{ name: 'csrf_token', value: 'fixture-csrf-token-0001', url: L.BASE }]);
  const page = await L.newPage(ctx);
  const go = async (u) => { await page.goto(L.BASE + u, { waitUntil: 'domcontentloaded' }); await L.settle(page, 1200); };
  // Designer: photo
  await go('/media/designer');
  await step(page, 'designer: landing offers New Photo / New Video / templates', async () => {}, { photo: '^New Photo$', video: '^New Video$', templates: 'Templates' });
  await step(page, 'designer photo: choose Instagram Post and create', async () => { await page.getByText('New Photo', { exact: true }).click(T); await page.waitForTimeout(600); await page.locator('.z-400').getByText('Instagram Post', { exact: true }).click(T); await page.locator('.z-400 button').filter({ hasText: /^Create/ }).last().click(T); await page.waitForTimeout(1800); }, { menus: '^File$', layers: '^Layers$', inspector: '^Inspector$', zoom: '^Fit$' });
  await step(page, 'designer photo: Insert menu lists Text', async () => { await page.getByText('Insert', { exact: true }).first().click(T); await page.waitForTimeout(500); }, { text: '^Text' });
  await step(page, 'designer photo: insert a text layer', async () => { await page.getByText(/^Text/).first().click(T); await page.waitForTimeout(900); }, { layersPanel: '^Layers$' });
  await step(page, 'designer photo: File menu has Export and Bulk Create', async () => { await page.getByText('File', { exact: true }).first().click(T); await page.waitForTimeout(500); }, { exportItem: '^Export', bulk: '^Bulk Create' });
  await step(page, 'designer photo: Bulk Create dialog accepts a CSV (3 rows) and previews', async () => { await page.getByText(/^Bulk Create/).first().click(T); await page.waitForTimeout(900); const fc = page.waitForEvent('filechooser', T); await page.getByText(/Choose CSV/).first().click(T); (await fc).setFiles(path.join(__dirname, 'bulk-sample.csv')); await page.waitForTimeout(1500); }, { rows: '3 data rows loaded', create: 'Create 3 variations' });
  // Designer: video / native timeline editor
  await go('/media/designer');
  await step(page, 'designer video: New Video opens the preset dialog', async () => { await page.getByText('New Video', { exact: true }).click(T); await page.waitForTimeout(700); }, { dialog: 'Create|Video|Reel|Story|Shorts' });
  await step(page, 'designer video: create from the first preset opens the timeline editor', async () => { const dlg = page.locator('.z-400'); const first = dlg.locator('button, [role=button]').filter({ hasText: /\d+\s*[×x]\s*\d+/ }).first(); await first.click(T).catch(() => {}); await dlg.locator('button').filter({ hasText: /^Create/ }).last().click(T); await page.waitForTimeout(2500); }, { timeline: 'Timeline|Play|Add clip|Scene|00:0', layers: '^Layers$' });
  // AI Designer
  await go('/media/ai-designer');
  await step(page, 'ai designer: Output type switches to Video and back to Image', async () => { await page.getByText('Video', { exact: true }).first().click(T); await page.waitForTimeout(500); await page.getByText('Image', { exact: true }).first().click(T); await page.waitForTimeout(400); }, { image: '^Image$', video: '^Video$', size: 'Instagram Post' });
  await step(page, 'ai designer: pick the Instagram Post size; the Create button and the chat connection state are present (nothing is submitted: the agent needs the customer key)', async () => { await page.locator('button').filter({ hasText: /^Instagram Post/ }).first().click({ force: true, timeout: 12000 }); await page.waitForTimeout(500); }, { create: 'Create', chat: 'Connecting|Retry|Chat' });
  // Media tools landing and a provider studio
  await go('/media');
  await step(page, 'media landing: Designer, AI Designer, free assets', async () => {}, { designer: 'Open Designer', ai: 'Describe a design', assets: 'Browse free assets' });
  await go('/media/openai');
  await step(page, 'provider studio (OpenAI): opens with its generate form (no key set, nothing generated)', async () => {}, { form: 'Generate|Prompt|API key|connect' });
  await go('/media/queue');
  await step(page, 'render queue opens', async () => {}, { queue: 'Render queue|queue' });
  out.errs = { http: page._errs.http.slice(0, 20), console: page._errs.console.slice(0, 20) };
  fs.mkdirSync(path.dirname(process.argv[2]), { recursive: true }); fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
  await browser.close();
})();
