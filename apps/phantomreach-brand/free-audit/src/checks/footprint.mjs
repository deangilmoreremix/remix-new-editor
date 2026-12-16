// The business's public footprint beyond its own site, from free public sources that need no key: where it is on the map and who competes nearby
// (OpenStreetMap), whether it appears in public records (Wikidata, GLEIF, optionally SEC EDGAR), recent news (GDELT) and its public Bluesky and
// Mastodon profiles. Small businesses are often simply not in these; that is reported as normal, never as a failure.
import { clip, finding as f, hostOf, result } from '../util.mjs';
import { local } from './local.mjs';
import { market } from './market.mjs';
import { social } from './social.mjs';
import { nameMatch } from '../public/api.mjs';
import * as src from '../public/sources.mjs';

const settle = (p) => p.then((value) => ({ value }), (error) => ({ error: String((error && error.message) || error).slice(0, 100) }));
const within = (p, ms) => Promise.race([p, new Promise((_, rej) => { const t = setTimeout(() => rej(new Error('timed out')), ms); t.unref(); })]);
const km = (m) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);

// Mastodon has no fixed address, so an account is recognised by the link style https://<server>/@name, preferring links marked rel="me".
function mastodonLinks(ctx) {
  const found = [];
  for (const p of ctx.pages.slice(0, 4)) p.$('a[href]').each((_, el) => {
    let u; try { u = new URL(p.$(el).attr('href'), p.url); } catch { return; }
    const m = /^\/@([A-Za-z0-9_]{1,40})\/?$/.exec(u.pathname);
    if (u.protocol !== 'https:' || !m || u.search || /(^|\.)(medium|tiktok|youtube|threads|instagram|facebook|twitter|x)\.(com|net)$/.test(u.hostname) || u.hostname.replace(/^www\./, '') === ctx.host.replace(/^www\./, '')) return;
    found.push({ host: u.hostname, user: m[1], me: /\bme\b/.test(p.$(el).attr('rel') || '') });
  });
  return found.sort((a, b) => Number(b.me) - Number(a.me));
}

export async function footprint(ctx) {
  const api = ctx.pub;
  if (!api) return null;
  const biz = local(ctx).data;
  const name = biz.name && biz.name.length >= 3 ? biz.name : null;
  const host = ctx.host;
  const out = [];
  const data = { geo: null, kind: null, competitors: [], news: [], records: [], profiles: [], market: null, skipped: [] };
  // Resolves as soon as the address lookup is done, so the keyed ZIP/state lookups need not wait for the slower nearby-business query.
  let resolveGeo; const geoReady = new Promise((r) => { resolveGeo = r; });
  const run = (label, fn, ms = 22_000) => settle(within(fn(), ms)).then((r) => { if (r.error) data.skipped.push(`${label}: ${r.error}`); return r; });

  // Map: address -> place -> businesses of the same kind nearby. Two polite calls in a row, so they share one branch.
  const mapBranch = (async () => {
    if (!biz.address) return;
    const geo = await run('OpenStreetMap address lookup', () => src.geocode(api, biz.address));
    if (geo.error) return;
    if (!geo.value) { out.push(f('warn', 'The address published on the site could not be found on the map.', 'Check the address is written in full (street, city, postcode) and matches the business’s Google Business Profile.', 2)); return; }
    data.geo = geo.value;
    resolveGeo(geo.value);
    out.push(f('pass', `The published address is a real, mappable location (${clip(geo.value.label, 90)}).`, undefined, 2));
    const kind = src.kindOf(`${biz.schema || ''} ${ctx.home.$('head > title').text()} ${ctx.home.$('meta[name="description"]').attr('content') || ''}`);
    if (!kind) { out.push(f('info', 'Nearby competitors were not looked up because the kind of business could not be worked out from the site.')); return; }
    data.kind = kind.plural;
    const near = await run('OpenStreetMap nearby businesses', () => src.nearby(api, geo.value, kind.tag));
    if (near.error) return;
    const others = near.value.filter((x) => nameMatch(biz.name, x.name) < 0.9 && !(x.website && hostOf(x.website).replace(/^www\./, '') === host.replace(/^www\./, '')));
    data.competitors = others.slice(0, 8);
    out.push(others.length ? f('info', `${others.length} other ${kind.plural} are listed on OpenStreetMap within 5 km (nearest: ${clip(others[0].name, 40)}${others[0].distanceM !== null ? `, ${km(others[0].distanceM)}` : ''}). OpenStreetMap coverage varies, so this is a sample, not a full market count.`)
      : f('info', `No other ${kind.plural} are listed on OpenStreetMap within 5 km, which usually means the area is thinly mapped.`));
  })();

  mapBranch.then(() => resolveGeo(data.geo), () => resolveGeo(data.geo));

  const recordsBranch = !name ? null : Promise.all([
    run('Wikidata', () => src.wikidata(api, name)), run('GLEIF', () => src.gleif(api, name)),
    ctx.edgarEnabled ? run('SEC EDGAR', () => src.edgar(api, name)) : Promise.resolve({ value: null }),
  ]).then(([w, g, e]) => {
    if (w.value && w.value.length) { data.records.push({ source: 'Wikidata', name: w.value[0].label, detail: w.value[0].description, id: w.value[0].id }); out.push(f('info', `Wikidata has an entry that looks like this business: “${clip(w.value[0].label, 50)}”${w.value[0].description ? ` (${clip(w.value[0].description, 60)})` : ''}.`)); }
    if (g.value) { data.records.push({ source: 'GLEIF', name: g.value.name, id: g.value.lei }); out.push(f('info', `A registered legal entity with a matching name exists in the GLEIF register (${clip(g.value.name, 50)}).`)); }
    if (e.value) { data.records.push({ source: 'SEC EDGAR', name: e.value.name, id: e.value.cik }); out.push(f('info', `A US-listed company with a matching name files with the SEC (${clip(e.value.name, 50)}).`)); }
    if (!data.records.length && !w.error && !g.error) out.push(f('info', 'The business is not in Wikidata or the GLEIF entity register. That is normal for a small local business.'));
  });

  const newsBranch = !name ? null : run('GDELT news', () => src.gdelt(api, name)).then((n) => {
    if (n.error) return;
    data.news = n.value.slice(0, 6);
    out.push(n.value.length ? f('info', `${n.value.length} news article${n.value.length > 1 ? 's' : ''} in the last three months mention “${clip(name, 40)}” (GDELT).`) : f('info', 'No news articles in the last three months mention the business by name (GDELT).'));
  });

  // Social profiles the site links to that have a public, keyless API.
  const socialData = social(ctx).data.profiles;
  const bsky = socialData.find((p) => p.platform === 'Bluesky');
  const bh = bsky && /\/profile\/([^/?#]+)/.exec(bsky.url);
  const masto = mastodonLinks(ctx);
  const profilesBranch = Promise.all([
    bh ? run('Bluesky', () => src.bluesky(api, decodeURIComponent(bh[1])), 15_000) : null,
    ...masto.slice(0, 1).map((m) => run('Mastodon', () => src.mastodon(api, m.host, m.user), 15_000)),
  ]).then((rs) => {
    for (const r of rs) {
      if (!r || r.error || !r.value) continue;
      data.profiles.push(r.value);
      const days = r.value.lastPost ? Math.floor(((ctx.now ? ctx.now() : Date.now()) - Date.parse(r.value.lastPost)) / 86_400_000) : null;
      out.push(days !== null && days > 120 ? f('warn', `The ${r.value.platform} profile ${r.value.handle} has not posted for about ${Math.round(days / 30)} months.`, 'Post again or remove the link, so visitors do not land on a dormant page.', 1)
        : f('info', `The ${r.value.platform} profile ${r.value.handle} has ${r.value.followers ?? '?'} followers and ${r.value.posts ?? '?'} posts.`));
    }
  });

  const marketBranch = market({ ctx, api, run, out, geoReady, profiles: socialData }).then((m) => { data.market = m; });

  await Promise.all([mapBranch, recordsBranch, newsBranch, profilesBranch, marketBranch]);
  if (data.skipped.length) out.push(f('info', `Some public sources could not be reached and were skipped (${data.skipped.map((x) => x.split(':')[0]).join(', ')}).`));
  if (!out.length) return null;
  return result('footprint', 'Public footprint', out, data);
}
