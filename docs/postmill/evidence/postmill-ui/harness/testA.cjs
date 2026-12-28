// PM-16 evidence: ORIGINAL static PNG path of the patched upstream Bulk Create dialog, in real Chromium.
const fs = require('fs');
const { launch, shots, newDesign, addText, openBulk } = require('./lib2.cjs');
const { spawn } = require('child_process');
const out = { runs: [] };
async function run(page, label, file, remap) {
  const reqs = [];
  const onReq = (r) => { const u = r.url(); if (u.includes(':3000/media/designs')) reqs.push({ method: r.method(), url: u.replace('http://localhost:3000', ''), body: r.postData() }); };
  page.on('request', onReq);
  await openBulk(page);
  const dlg = page.getByRole('dialog', { name: 'Bulk Create' });
  // The patched dialog must default to the ORIGINAL output
  const pngChecked = await dlg.locator('input[name=bulk-output][value=png]').isChecked();
  await page.screenshot({ path: `${shots}/A-${label}-1-dialog-default-png.png` });
  await dlg.locator('input[type=file]').setInputFiles(file);
  await page.waitForTimeout(800);
  if (remap) await dlg.getByLabel('Column for headline').selectOption(remap);
  const loaded = await dlg.getByText(/data rows loaded/).innerText();
  const mapping = { business_name: await dlg.getByLabel('Column for business_name').inputValue(), headline: await dlg.getByLabel('Column for headline').inputValue() };
  await page.screenshot({ path: `${shots}/A-${label}-2-mapped.png` });
  // preview (original /media/designs/bulk-generate)
  await dlg.getByRole('button', { name: 'Preview first row' }).click();
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${shots}/A-${label}-3-preview.png` });
  const start = dlg.getByRole('button', { name: /^Create \d+ variations$/ });
  const startText = await start.innerText();
  const respP = page.waitForResponse((r) => r.url().endsWith('/media/designs/bulk-create') && r.request().method() === 'POST');
  await start.click();
  const created = await (await respP).json();
  // Local rig has Inngest off, so nothing picks the queued job up: run the service method the Inngest function calls.
  const h = spawn('pnpm', ['exec', 'dotenv', '-e', '../../.env', '--', 'node', '--experimental-require-module', 'process-bulk.cjs', created.id], { cwd: '/tmp/postmill-run/postmill/apps/backend', stdio: 'ignore' });
  let finalText = 'timeout';
  for (let i = 0; i < 45; i++) {
    await page.waitForTimeout(2000);
    const t = await dlg.innerText();
    if (/Bulk Create complete/.test(t)) { finalText = 'complete'; break; }
    if (/Bulk Create failed/.test(t)) { finalText = 'failed'; break; }
  }
  await page.screenshot({ path: `${shots}/A-${label}-4-result.png` });
  const resultText = (await dlg.innerText()).slice(0, 600);
  page.off('request', onReq);
  const create = reqs.find((r) => r.method === 'POST' && r.url === '/media/designs/bulk-create');
  const body = create ? JSON.parse(create.body) : null;
  const entry = {
    label, file, pngDefaultChecked: pngChecked, loaded, startButton: startText, mapping,
    requests: reqs.map((r) => `${r.method} ${r.url}`),
    createBodyKeys: body && Object.keys(body), createRowCount: body && body.rows.length,
    createRowKeys: body && Object.keys(body.rows[0]), firstRow: body && body.rows[0], lastRow: body && body.rows.at(-1),
    nameBase: body && body.nameBase, sourceName: body && body.sourceName,
    docHasVarText: body && JSON.stringify(body.doc).includes('{{business_name}}'),
    jobId: created.id, createResponseKeys: Object.keys(created), finalState: finalText, resultText,
  };
  out.runs.push(entry);
  console.log(JSON.stringify(entry, null, 1));
  return finalText;
}
(async () => {
  const { browser, ctx } = await launch();
  const page = await ctx.newPage();
  await newDesign(page);
  await addText(page, '{{business_name}}', 700, 330);
  await addText(page, '{{headline}}', 700, 520);
  await page.screenshot({ path: `${shots}/A-0-design-with-text-variables.png` });
  const s1 = await run(page, 'csv', '/tmp/rh-assets/businesses.csv', null);
  await page.keyboard.press('Escape');
  // close dialog and start again with TSV
  await page.getByRole('dialog', { name: 'Bulk Create' }).getByRole('button', { name: 'Close', exact: true }).last().click().catch(() => {});
  await page.waitForTimeout(500);
  await run(page, 'tsv', '/tmp/postmill-run/data/businesses.tsv', 'offer');
  fs.writeFileSync('/tmp/postmill-run/e2e/testA.json', JSON.stringify(out, null, 2));
  await browser.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
