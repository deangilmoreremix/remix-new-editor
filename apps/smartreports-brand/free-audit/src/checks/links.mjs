import { abs, baseOf, clip, finding as f, pathAndQuery, readable, result, sameSite } from '../util.mjs';

const BLOCKS_BOTS = new Set([401, 403, 429, 999]); // answers that mean "I won't tell a robot", not "this is broken"
// A request that timed out or failed on our side says nothing about the link, so it is reported as "could not be verified" and never counted as broken.
const UNVERIFIED = new Set(['TIMEOUT', 'ERROR', 'DECODE_FAILED']);

/** Broken links, and whether a made-up address gets a proper "not found" page. */
export async function links(ctx) {
  const { pages, home } = ctx;
  const found = new Map(); // address -> first page it was seen on
  for (const p of pages.filter(readable)) { // links on an error or refusal page (a challenge page's own links, say) are not the site's links
    const base = baseOf(p);
    p.$('a[href]').each((_, el) => {
      const href = (p.$(el).attr('href') || '').trim();
      if (!href || /^(mailto:|tel:|javascript:|sms:|#)/i.test(href)) return;
      const u = abs(href, base);
      if (u && !found.has(u)) found.set(u, p.url);
    });
  }
  const all = [...found.entries()];
  const internal = all.filter(([u]) => sameSite(u, home.url));
  const external = all.filter(([u]) => !sameSite(u, home.url));
  const crawled = new Set(pages.map((p) => p.url));
  // The site's robots.txt applies to these probes just as it did to the crawl: a page it asks crawlers to stay out of is not requested here either.
  const allowed = ([u]) => { try { return ctx.robots?.rules?.allows ? ctx.robots.rules.allows(pathAndQuery(u)) : true; } catch { return true; } };
  const queue = [...internal.filter(([u]) => !crawled.has(u) && allowed([u])), ...external].slice(0, ctx.linkLimit || 45);

  const broken = [];
  const unverified = [];
  // A page can be both crawled (under its final address) and probed (under the address that was linked, before a redirect), so count by a normalized key.
  const blockedKeys = new Set();
  const noteBlocked = (u) => blockedKeys.add(String(u).replace(/#.*$/, '').replace(/\/+$/, ''));
  let next = 0;
  let answeredOk = 0; // links that really answered with a page (not blocked, not timed out)
  const probe = async (u) => {
    const base = { timeoutMs: 8000, maxBytes: 30_000, followRedirects: true, maxRedirects: 4 };
    try {
      let r = await ctx.fetch(u, { ...base, method: 'HEAD' });
      if ([403, 404, 405, 501].includes(r.status)) r = await ctx.fetch(u, { ...base, method: 'GET' }); // many servers answer HEAD wrongly
      return r.status;
    } catch (e) { return e.code === 'BLOCKED_ADDRESS' || e.code === 'BLOCKED_PORT' ? 'skipped' : e.code || 'ERROR'; }
  };
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < queue.length) {
      const [u, from] = queue[next++];
      const s = await probe(u);
      const at = new Date((ctx.now || Date.now)()).toISOString(); // when this link was tried
      if (s === 'skipped') continue;
      if (typeof s === 'number' && s < 400) answeredOk += 1;
      if (typeof s === 'number' && BLOCKS_BOTS.has(s)) noteBlocked(u);
      else if (UNVERIFIED.has(s)) unverified.push({ url: u, from, reason: s, at });
      else if (typeof s !== 'number' || s >= 400) broken.push({ url: u, status: s, from, internal: sameSite(u, home.url), at });
    }
  }));
  for (const p of pages) {
    if (p.status >= 400 || p.error) {
      // A crawled page gets the same benefit of the doubt as a probed link: "I won't tell a robot" is not "broken".
      if (BLOCKS_BOTS.has(p.status)) noteBlocked(p.url);
      else if (UNVERIFIED.has(p.error)) unverified.push({ url: p.url, from: home.url, reason: p.error, at: p.fetchedAt });
      else broken.push({ url: p.url, status: p.status || p.error, from: home.url, internal: true, at: p.fetchedAt });
    }
  }

  const out = [];
  // "No broken links" is only a finding when some link was really verified; if every probe timed out or was refused, nothing was verified and nothing is scored.
  if (!broken.length && queue.length && !answeredOk) out.push(f('info', `None of the ${queue.length} link${queue.length > 1 ? 's' : ''} checked could be verified, so broken links could not be ruled out.`));
  else if (!broken.length) out.push(f('pass', `No broken links found (${queue.length} checked${all.length > queue.length ? ` of ${all.length}` : ''}).`, undefined, 3));
  else {
    out.push({ ...f(broken.length > 3 ? 'fail' : 'warn', `${broken.length} broken link${broken.length > 1 ? 's' : ''} found.`, 'Fix or remove each broken link; they cost visitors’ trust and search ranking.', 3, broken[0].from), ...(broken[0].at ? { collectedAt: broken[0].at } : {}) });
    for (const b of broken.slice(0, 8)) out.push({ ...f('info', `${b.internal ? 'Internal' : 'External'} link ${clip(b.url, 90)} answers ${b.status} (found on ${clip(b.from, 60)}).`, undefined, 1, b.from), ...(b.at ? { collectedAt: b.at } : {}) });
  }
  if (unverified.length) out.push({ ...f('info', `${unverified.length} link${unverified.length > 1 ? 's' : ''} did not answer in time (or the check failed), so ${unverified.length > 1 ? 'they were' : 'it was'} not counted as broken. Try again later to confirm.`, undefined, 1, unverified[0].from), ...(unverified[0].at ? { collectedAt: unverified[0].at } : {}) });
  if (blockedKeys.size) out.push(f('info', `${blockedKeys.size} link${blockedKeys.size > 1 ? 's' : ''} refuse automated checks (LinkedIn and some others always do), so could not be verified.`));

  try {
    const r = await ctx.fetch(`${ctx.origin}/smartreports-check-${Math.random().toString(36).slice(2, 10)}`, { timeoutMs: 8000, maxBytes: 50_000 });
    out.push(r.status === 404 || r.status === 410 ? f('pass', 'Unknown addresses return a proper “not found” page.') : r.status === 200 ? f('warn', 'Unknown addresses return a normal page (a “soft 404”), which confuses search engines.', 'Make missing pages answer with a 404 status.') : f('info', `Unknown addresses answer ${r.status}.`));
  } catch { /* skip */ }

  return result('links', 'Broken links', out, { checked: queue.length, found: all.length, broken, unverified: unverified.slice(0, 20), blocked: blockedKeys.size });
}
