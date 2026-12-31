// Real-Chromium checks for patches 0013 (agent threads), 0014 (calendar share UI) and 0015 (Repeat label fit).
// usage: TREE=patched2 PHASE=off|on node browser13.cjs   (TREE=upstream PHASE=measure for the upstream composer measurements)
// Local rig only: forged session for the throwaway fixture user, outbound network blocked, no LLM. Output: OUTDIR (screenshots) + JSON on stdout.
const L = require('./lib13.cjs'); const fs = require('fs');
const OUT = process.env.OUTDIR || '/tmp/claude-0/s/590833020237/scratchpad/p13/shots'; fs.mkdirSync(OUT, { recursive: true });
const PHASE = process.env.PHASE || 'off'; const TREE = process.env.TREE || 'patched2';
const res = { tree: TREE, phase: PHASE };
const shot = async (p, name, opts = {}) => { await p.screenshot({ path: `${OUT}/${TREE}-${name}.png`, ...opts }); };

// Lines and overflow of every button in the composer's bottom bar (the row that holds the Repeat button).
const measureBar = (p) => p.evaluate(() => {
  const lineCount = (el) => { const tops = new Set(); const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n; let minTop = 1e9, maxBottom = -1e9, minLeft = 1e9, maxRight = -1e9;
    while ((n = w.nextNode())) { if (!n.nodeValue.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n); for (const q of rg.getClientRects()) { if (q.width > 0) { tops.add(Math.round(q.top)); minTop = Math.min(minTop, q.top); maxBottom = Math.max(maxBottom, q.bottom); minLeft = Math.min(minLeft, q.left); maxRight = Math.max(maxRight, q.right); } } }
    return { lines: tops.size, minTop, maxBottom, minLeft, maxRight }; };
  const repeat = [...document.querySelectorAll('button')].find((x) => /^Repeat/.test((x.innerText || '').trim()) && x.getBoundingClientRect().width > 0);
  if (!repeat) return { found: false };
  const rr = repeat.getBoundingClientRect(); const cy = rr.top + rr.height / 2;
  const buttons = [...document.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && Math.abs((r.top + r.height / 2) - cy) < 70 && (b.innerText || '').trim(); });
  const rows = buttons.map((b) => { const r = b.getBoundingClientRect(); const m = lineCount(b); const box = b.parentElement && /Repeat/.test(b.innerText) ? b.parentElement.getBoundingClientRect() : r;
    return { text: (b.innerText || '').trim().replace(/\s+/g, ' '), lines: m.lines, box: { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) }, textH: Math.round((m.maxBottom - m.minTop) * 10) / 10,
      overflowY: Math.round(Math.max(0, box.top - m.minTop, m.maxBottom - box.bottom) * 10) / 10, overflowX: Math.round(Math.max(0, box.left - m.minLeft, m.maxRight - box.right) * 10) / 10 }; });
  const m = lineCount(repeat);
  return { found: true, repeat: { text: (repeat.innerText || '').trim(), aria: repeat.getAttribute('aria-label'), title: repeat.getAttribute('title'), lines: m.lines, btn: { w: Math.round(rr.width), h: Math.round(rr.height) }, parentH: Math.round(repeat.parentElement.getBoundingClientRect().height) }, row: rows };
});

async function openComposer(p) {
  await p.goto(L.BASE + '/posts/post'); await L.settle(p, 1200);
  await p.getByRole('button', { name: 'Add channels' }).click(); await p.waitForTimeout(600);
  await p.getByText('Parity Bluesky', { exact: true }).first().click();
  await p.getByRole('button', { name: 'Done', exact: true }).first().click(); await p.waitForTimeout(900);
}

(async () => {
  const b = await L.launch();
  if (PHASE === 'measure' || PHASE === 'off') {
    // ---- U3: composer Repeat label at several widths (desktop) and 390 (mobile)
    const ctx = await L.newCtx(b, {}); const p = await L.newPage(ctx); await p.setViewportSize({ width: 1440, height: 900 }); await openComposer(p);
    res.repeat = {};
    for (const w of [1440, 1536, 1600]) { await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(600); res.repeat[w] = await measureBar(p); const r = res.repeat[w]; if (r.found) await shot(p, `composer-${w}`, { clip: { x: 0, y: 900 - 160, width: w, height: 160 } }); await shot(p, `composer-full-${w}`); }
    await ctx.close();
    const mctx = await L.newCtx(b, { vp: 'mobile' }); const mp = await L.newPage(mctx);
    try { await openComposer(mp); res.repeat[390] = await measureBar(mp); await shot(mp, 'composer-390'); } catch (e) { res.repeat[390] = { error: String(e).slice(0, 200) }; await shot(mp, 'composer-390-error'); }
    await mctx.close();
  }
  if (PHASE === 'off' || PHASE === 'on') {
    const ctx = await L.newCtx(b, {}); const p = await L.newPage(ctx);
    // ---- U1: agent thread list
    const lists = []; p.on('response', (r) => { if (/\/copilot\/list/.test(r.url())) lists.push(r.status()); });
    await p.goto(L.BASE + '/agents'); await L.settle(p, 1800);
    const body = await p.evaluate(() => document.body.innerText);
    res.agents = { copilotListStatuses: lists, showsThread: /P13 renamed/.test(body), textSample: body.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 40) };
    await shot(p, `agents-${PHASE}`);
    // ---- U2: calendar header
    const api = []; p.on('response', (r) => { if (/calendar-share/.test(r.url())) api.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
    await p.goto(L.BASE + '/posts'); await L.settle(p, 1800);
    const btn = p.getByRole('button', { name: 'Share with client' });
    res.posts = { shareButtonCount: await btn.count(), textHasShare: /Share with client/.test(await p.evaluate(() => document.body.innerText)) };
    await shot(p, `posts-${PHASE}`);
    if (PHASE === 'on' && res.posts.shareButtonCount) {
      await btn.first().click(); await p.waitForTimeout(1200); await L.settle(p, 600);
      // An organization with an existing share (as upstream's own fixture has) shows the link form. With NO share row the GET answers 200 with an EMPTY body
      // and the modal says "unavailable" on pristine upstream v2.0.0 too (finding U5, see the report); this run uses the fixture row inserted in the scratch DB.
      const hasLink = await p.getByLabel('Client link').count();
      res.modal = { unavailableTextShown: (await p.evaluate(() => document.body.innerText)).includes('Client sharing is unavailable'), clientLinkInput: hasLink, expiryField: await p.getByLabel('Expiry date').count(), saveSettings: await p.getByRole('button', { name: 'Save settings' }).count(), disableLink: await p.getByRole('button', { name: 'Disable link' }).count(), copyButton: await p.getByRole('button', { name: /copy link|copied/i }).count() };
      await shot(p, 'share-modal-form');
      const link = hasLink ? await p.getByLabel('Client link').inputValue() : '';
      res.modal.linkPath = link ? new URL(link).pathname.replace(/\/[^/]+$/, '/<token>') : '';
      if (res.modal.saveSettings) { const put = []; p.on('response', (r) => { if (r.request().method() === 'PUT' && /calendar-share/.test(r.url())) put.push(r.status()); }); await p.getByRole('button', { name: 'Save settings' }).click(); await p.waitForTimeout(1500); res.modal.savePutStatuses = put; await shot(p, 'share-modal-saved'); }
      if (link) { const tok = new URL(link).pathname.split('/').pop(); const pctx = await L.newCtx(b, { auth: false }); const pp = await pctx.newPage(); const st = []; pp.on('response', (r) => { if (/public\/calendar-share/.test(r.url())) st.push(`${r.status()} ${new URL(r.url()).pathname.replace(tok, '<token>')}`); }); await pp.goto(L.BASE + '/share/calendar/' + tok); await pp.waitForTimeout(3000); const t = await pp.evaluate(() => document.body.innerText); res.publicReal = { api: st, viewOnly: /View-only calendar/.test(t), unavailable: /unavailable or has expired/.test(t) }; await pp.screenshot({ path: `${OUT}/${TREE}-public-real-on.png` }); }
    }
    res.calendarShareApi = api;
    // public page with a bogus token (no login)
    const actx = await L.newCtx(b, { auth: false }); const ap = await actx.newPage(); const st = []; ap.on('response', (r) => { if (/public\/calendar-share/.test(r.url())) st.push(`${r.status()} ${new URL(r.url()).pathname.replace('bogus-token-123', '<token>')}`); }); const cerr = []; ap.on('pageerror', (e) => cerr.push(String(e).slice(0, 160)));
    await ap.goto(L.BASE + '/share/calendar/bogus-token-123'); await ap.waitForTimeout(2500);
    const t = await ap.evaluate(() => document.body.innerText);
    res.publicBogus = { api: st, unavailableText: /unavailable or has expired/.test(t), retryButton: await ap.getByRole('button', { name: 'Retry' }).count(), pageErrors: cerr, text: t.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 8) };
    await ap.screenshot({ path: `${OUT}/${TREE}-public-bogus-${PHASE}.png` });
    await ctx.close();
  }
  console.log(JSON.stringify(res, null, 1));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
