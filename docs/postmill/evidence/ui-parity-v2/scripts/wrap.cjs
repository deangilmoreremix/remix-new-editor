// Composer bottom-bar "Repeat" label wrap measurement (desktop 1440x900 and a few widths). Read-only DOM experiments (innerText swap), nothing persisted.
const L = require('./lib.cjs');
const fs = require('fs');
(async () => {
  const b = await L.launch(); const out = {};
  for (const width of [1440, 1280, 1920, 1100, 390]) {
    const ctx = await b.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce', isMobile: width < 500, hasTouch: width < 500 });
    await ctx.addCookies([{ name: 'mode', value: 'dark', url: L.BASE }, { name: 'auth', value: L.authToken(), url: L.BASE }]);
    await ctx.addInitScript(() => localStorage.setItem('guided_tours_v1:3135cc02-6cd6-43d0-a1d8-f2e20a8537bc', '{"disabled":true,"seen":[]}'));
    const p = await L.newPage(ctx);
    await p.goto(L.BASE + '/posts/post'); await L.settle(p, 1200);
    try { await p.getByRole('button', { name: 'Add channels' }).click({ timeout: 8000 }); await p.waitForTimeout(600); await p.getByText('Parity Bluesky', { exact: true }).first().click(); await p.getByRole('button', { name: 'Done', exact: true }).first().click(); await p.waitForTimeout(900); } catch (e) { console.log('pick fail', e.message.slice(0,80)); }
    const m = await p.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((x) => /^Repeat/.test((x.innerText || '').trim()) && x.getBoundingClientRect().width > 0);
      if (!btn) return null;
      const lh = parseFloat(getComputedStyle(btn).lineHeight) || parseFloat(getComputedStyle(btn).fontSize) * 1.2;
      const r = btn.getBoundingClientRect();
      const bar = btn.parentElement; const pr = bar.getBoundingClientRect();
      const lines = (el) => { const tops = new Set(); const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (!n.nodeValue.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n); [...rg.getClientRects()].forEach((q) => { if (q.width > 0) tops.add(Math.round(q.top)); }); } return tops.size; };
      return { text: btn.innerText.trim(), x: r.x, y: r.y, w: r.width, h: r.height, lineHeight: lh, lines: lines(btn), font: getComputedStyle(btn).fontSize + ' ' + getComputedStyle(btn).fontFamily.slice(0, 30), whiteSpace: getComputedStyle(btn).whiteSpace, parentW: pr.width, parentFlex: getComputedStyle(bar).display + '/' + getComputedStyle(bar).flexWrap, siblings: [...bar.children].map((c) => ({ t: (c.innerText || '').trim().slice(0, 24), w: Math.round(c.getBoundingClientRect().width) })) };
    });
    out[width] = { measured: m };
    if (m) {
      await p.screenshot({ path: `${L.ROOT}/out/ui/wrap-${process.env.TREE}-${width}.png`, clip: { x: 0, y: Math.max(0, m.y - 120), width: Math.min(width, 1440), height: 260 } }).catch(() => {});
      // candidate labels (patched only matters): swap the button text in place and re-measure
      if (process.env.TREE === 'patched' && width === 1440) {
        out.candidates = {};
        for (const cand of ['Repeat (planning only): Never', 'Repeat (plan only): Never', 'Repeat (planning): Never', 'Repeat*: Never', 'Repeat: Never', 'Repeat (info): Never', 'Plan repeat: Never']) {
          out.candidates[cand] = await p.evaluate((txt) => {
            const btn = [...document.querySelectorAll('button')].find((x) => /^Repeat|^Plan repeat/.test((x.innerText || '').trim()) && x.getBoundingClientRect().width > 0);
            const tn = []; const w = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) tn.push(n);
            const t = tn.find((x) => /Repeat|Never/.test(x.nodeValue)); const old = t.nodeValue; t.nodeValue = txt;
            const tops = new Set(); const w2 = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT); let n2; while ((n2 = w2.nextNode())) { if (!n2.nodeValue.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n2); [...rg.getClientRects()].forEach((q) => { if (q.width > 0) tops.add(Math.round(q.top)); }); } const lines = tops.size;
            const r = btn.getBoundingClientRect(); const res = { lines, w: Math.round(r.width), h: Math.round(r.height) }; t.nodeValue = old; return res;
          }, cand);
        }
      }
    }
    await ctx.close();
  }
  await b.close();
  fs.writeFileSync(`${L.ROOT}/out/ui/wrap-${process.env.TREE}.json`, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1).slice(0, 3500));
})();
