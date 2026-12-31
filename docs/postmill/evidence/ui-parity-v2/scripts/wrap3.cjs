const L = require('./lib.cjs'); const fs = require('fs');
(async () => {
  const b = await L.launch(); const out = { sweep: {}, candidates: {} };
  const meas = (p) => p.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((x) => /^Repeat/.test((x.innerText || '').trim()) && x.getBoundingClientRect().width > 0); if (!btn) return null;
    const tops = new Set(); const w2 = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT); let n2; while ((n2 = w2.nextNode())) { if (!n2.nodeValue.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n2); [...rg.getClientRects()].forEach((q) => { if (q.width > 0) tops.add(Math.round(q.top)); }); }
    const r = btn.getBoundingClientRect(); return { lines: tops.size, w: Math.round(r.width), h: Math.round(r.height) };
  });
  const ctx = await L.newCtx(b, {}); const p = await L.newPage(ctx);
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.goto(L.BASE + '/posts/post'); await L.settle(p, 1200);
  await p.getByRole('button', { name: 'Add channels' }).click(); await p.waitForTimeout(600); await p.getByText('Parity Bluesky', { exact: true }).first().click(); await p.getByRole('button', { name: 'Done', exact: true }).first().click(); await p.waitForTimeout(900);
  for (const w of [1281, 1300, 1366, 1400, 1440, 1500, 1536, 1600, 1680, 1760, 1850, 1920]) { await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(500); out.sweep[w] = await meas(p); }
  await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(500);
  if (L.TREE === 'patched' || process.env.TREE === 'patched') for (const cand of ['Repeat (planning only): Never','Repeat: Never','Repeat*: Never','Repeat (plan): Never','Repeat (info): Never','Repeat ⓘ: Never','Repeat: Never*','Repeat: Never (plan)']) {
    out.candidates[cand] = await p.evaluate((txt) => {
      const btn = [...document.querySelectorAll('button')].find((x) => /^Repeat/.test((x.innerText || '').trim()) && x.getBoundingClientRect().width > 0);
      const tn = []; const w = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) tn.push(n);
      const t = tn.find((x) => /Repeat|Never/.test(x.nodeValue)); const old = t.nodeValue; t.nodeValue = txt;
      const tops = new Set(); const w2 = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT); let n2; while ((n2 = w2.nextNode())) { if (!n2.nodeValue.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n2); [...rg.getClientRects()].forEach((q) => { if (q.width > 0) tops.add(Math.round(q.top)); }); }
      const r = btn.getBoundingClientRect(); const o = { lines: tops.size, w: Math.round(r.width), h: Math.round(r.height) }; t.nodeValue = old; return o; }, cand);
  }
  fs.writeFileSync(`${L.ROOT}/out/ui/wrap3-${process.env.TREE}.json`, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out));
  await b.close();
})();
