const L = require('./lib.cjs');
const { routeStates } = require('./states.cjs');
(async () => {
  const b = await L.launch();
  const sels = { logo60: 'svg[viewBox="0 0 60 60"]', wm: 'svg[viewBox="0 0 2048 741"]', lt: 'svg[viewBox="0 0 101 33"]', ss: 'img[src*="/smartsocial/"]', pm: 'img[src*="postmill"]', lg: 'img[src*="logo"]', span: 'span[role=img][aria-label="SmartSocial"]', svgl: 'svg[role=img][aria-label="Postmill"]' };
  const tot = {}; const srcs = new Set();
  const states = routeStates().filter((s, i) => i % 1 === 0);
  const ctx = await L.newCtx(b, {});
  for (const st of states) {
    const p = await L.newPage(await L.newCtx(b, { auth: st.auth }));
    try { await p.goto(L.BASE + st.url, { waitUntil: 'domcontentloaded', timeout: 30000 }); await L.settle(p, 300);
      const r = await p.evaluate((sels) => { const o = {}; const s = []; for (const [k, v] of Object.entries(sels)) { const els = document.querySelectorAll(v); o[k] = els.length; if (k === 'lg' || k === 'pm') els.forEach(e => s.push(k + ':' + e.getAttribute('src'))); } return { o, s }; }, sels);
      for (const [k, v] of Object.entries(r.o)) tot[k] = (tot[k] || 0) + (v ? 1 : 0);
      r.s.forEach((x) => srcs.add(x));
    } catch (e) {}
    await p.context().close();
  }
  console.log('pages with matches per selector', JSON.stringify(tot)); console.log([...srcs].slice(0, 30));
  await b.close();
})();
