// One small function per free public source. Each takes the client from api.mjs, returns plain data (never throws for "nothing found") and
// leaves reading it to checks/footprint.mjs. Responses come from other people's servers, so every field is read defensively and clipped.
import { nameMatch, q } from './api.mjs';
import { osm } from './osm.mjs';

const str = (v, n = 160) => (typeof v === 'string' ? v.slice(0, n) : '');
const arr = (v) => (Array.isArray(v) ? v : []);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

/** Wikidata entries whose name looks like the business's. */
export async function wikidata(api, name) {
  const r = await api.json(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${q(name)}&language=en&format=json&limit=5&type=item`);
  return arr(r && r.search).filter((e) => e && typeof e === 'object').map((e) => ({ id: str(e.id, 20), label: str(e.label), description: str(e.description), score: nameMatch(name, e.label) }))
    .filter((e) => /^Q\d+$/.test(e.id) && e.score >= 0.8).slice(0, 3);
}

/** A registered legal entity (Legal Entity Identifier) with a matching name, from GLEIF. */
export async function gleif(api, name) {
  const r = await api.json(`https://api.gleif.org/api/v1/fuzzycompletions?field=entity.legalName&q=${q(name)}`);
  const hit = arr(r && r.data).filter((d) => d && typeof d === 'object').map((d) => ({
    name: str(d.attributes && d.attributes.value), lei: str(d.relationships && d.relationships['lei-records'] && d.relationships['lei-records'].data && d.relationships['lei-records'].data.id, 30),
  })).map((d) => ({ ...d, score: nameMatch(name, d.name) })).filter((d) => /^[A-Z0-9]{20}$/.test(d.lei) && d.score >= 0.9).sort((a, b) => b.score - a.score)[0];
  return hit ? { name: hit.name, lei: hit.lei } : null;
}

/** Recent news articles that mention the business (GDELT, last three months). */
export async function gdelt(api, name) {
  const r = await api.json(`https://api.gdeltproject.org/api/v2/doc/doc?query=${q(`"${name}"`)}&mode=artlist&maxrecords=10&format=json&timespan=3months&sort=datedesc`);
  return arr(r && r.articles).slice(0, 10).filter((a) => a && typeof a === 'object').map((a) => ({ title: str(a.title, 140), domain: str(a.domain, 80), date: str(a.seendate, 20), url: /^https?:\/\//.test(a.url || '') ? str(a.url, 300) : '' })).filter((a) => a.title);
}

// How a profile has been publishing lately, from its recent public posts: how many, how often, and the average reaction per post.
function activity(items, now) {
  const rows = items.filter((x) => x && Number.isFinite(Date.parse(x.at)));
  if (!rows.length) return null;
  const times = rows.map((x) => Date.parse(x.at)).sort((a, b) => a - b);
  const spanDays = Math.max(7, ((now || Date.now()) - times[0]) / 86_400_000);
  const avg = (k) => Math.round((rows.reduce((t, x) => t + (num(x[k]) || 0), 0) / rows.length) * 10) / 10;
  return { count: rows.length, perMonth: Math.round((rows.length / spanDays) * 30 * 10) / 10, avgLikes: avg('likes'), avgReplies: avg('replies'), avgShares: avg('shares') };
}

/** A public Bluesky profile: followers, posts, when it last posted and how its recent posts have done. */
export async function bluesky(api, handle, now) {
  if (!/^[a-z0-9.-]{3,253}$/i.test(handle)) return null;
  const p = await api.json(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${q(handle)}`);
  if (!p || !p.handle) return null;
  let last = null; let recent = null;
  try {
    const f = await api.json(`https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${q(handle)}&limit=20&filter=posts_no_replies`);
    const items = arr(f && f.feed).filter((x) => x && typeof x === 'object' && x.post && typeof x.post === 'object' && !x.reason);
    const own = items.map((x) => ({ at: str(x.post.indexedAt, 30), likes: x.post.likeCount, replies: x.post.replyCount, shares: x.post.repostCount }));
    last = own[0] ? own[0].at || null : null;
    recent = activity(own, now);
  } catch { /* the profile alone is enough */ }
  return { platform: 'Bluesky', handle: str(p.handle, 80), followers: num(p.followersCount), posts: num(p.postsCount), lastPost: last, recent };
}

/** A public Mastodon account: followers, posts, when it last posted and how its recent posts have done. */
export async function mastodon(api, host, user, now) {
  if (!/^[a-z0-9.-]{3,253}$/i.test(host) || !/^[A-Za-z0-9_]{1,40}$/.test(user)) return null;
  const a = await api.json(`https://${host}/api/v1/accounts/lookup?acct=${q(user)}`);
  if (!a || !a.acct) return null;
  let recent = null;
  if (/^\d{1,20}$/.test(str(a.id, 24))) {
    try {
      const rows = arr(await api.json(`https://${host}/api/v1/accounts/${a.id}/statuses?limit=20&exclude_replies=true&exclude_reblogs=true`));
      recent = activity(rows.filter((x) => x && typeof x === 'object').map((x) => ({ at: str(x.created_at, 30), likes: x.favourites_count, replies: x.replies_count, shares: x.reblogs_count })), now);
    } catch { /* the account alone is enough */ }
  }
  return { platform: 'Mastodon', handle: `@${str(a.acct, 60)}@${host}`, followers: num(a.followers_count), posts: num(a.statuses_count), lastPost: str(a.last_status_at, 30) || null, recent };
}

/** An address's place on the map, from OpenStreetMap's Nominatim. */
export async function geocode(api, address) {
  // Built with URL so a configured server address that already has a path or query (for example ?tenant=one) keeps it.
  const u = new URL(osm().nominatim); u.pathname = `${u.pathname.replace(/\/+$/, '')}/search`;
  for (const [k, v] of [['q', address], ['format', 'jsonv2'], ['limit', '1'], ['addressdetails', '1']]) u.searchParams.set(k, v);
  const r = await api.json(u.href);
  const p = Array.isArray(r) ? r[0] : null;
  if (!p || num(p.lat) === null || num(p.lon) === null) return null;
  const a = p.address && typeof p.address === 'object' ? p.address : {};
  const region = /^[A-Z]{2}-([A-Z0-9]{1,3})$/.exec(str(a['ISO3166-2-lvl4'], 12));
  const postcode = str(a.postcode, 12).match(/^\d{5}/);
  return {
    lat: num(p.lat), lon: num(p.lon), label: str(p.display_name, 140),
    // Only used by the optional keyed lookups (US ZIP and state); empty when OpenStreetMap does not say.
    postcode: postcode ? postcode[0] : '', region: str(a.state, 60), regionCode: region ? region[1] : '', country: str(a.country_code, 2).toUpperCase(),
  };
}

// What to look for on the map, by the kind of business (schema.org type or words the site uses). First match wins.
const KINDS = [
  [/plumb/i, 'craft=plumber', 'plumbers'], [/electric/i, 'craft=electrician', 'electricians'], [/hvac|heating|air.?condition/i, 'craft=hvac', 'heating and cooling firms'],
  [/roof/i, 'craft=roofer', 'roofers'], [/locksmith/i, 'craft=locksmith', 'locksmiths'], [/carpent|joiner/i, 'craft=carpenter', 'carpenters'], [/paint(er|ing)\b/i, 'craft=painter', 'painters'],
  [/landscap|lawn|garden(er|ing)/i, 'craft=gardener', 'landscapers'], [/clean(er|ing)\b|maid/i, 'office=cleaning', 'cleaning companies'],
  [/dentist|dental/i, 'amenity=dentist', 'dentists'], [/veterin/i, 'amenity=veterinary', 'vets'], [/physician|medical|clinic|doctor/i, 'amenity=clinic', 'clinics'],
  [/pharmac/i, 'amenity=pharmacy', 'pharmacies'], [/restaurant|diner|bistro/i, 'amenity=restaurant', 'restaurants'], [/cafe|coffee/i, 'amenity=cafe', 'cafes'], [/bar\b|pub\b/i, 'amenity=pub', 'pubs'],
  [/bakery/i, 'shop=bakery', 'bakeries'], [/florist/i, 'shop=florist', 'florists'], [/hair|barber/i, 'shop=hairdresser', 'hairdressers'], [/beauty|salon|spa\b/i, 'shop=beauty', 'beauty salons'],
  [/auto.?repair|mechanic|garage|car.?repair/i, 'shop=car_repair', 'car repair shops'], [/car.?dealer|auto.?dealer/i, 'shop=car', 'car dealers'],
  [/lawyer|attorney|legal/i, 'office=lawyer', 'law firms'], [/accountant|accounting|tax/i, 'office=accountant', 'accountants'], [/real.?estate|estate.?agent/i, 'office=estate_agent', 'estate agents'],
  [/insurance/i, 'office=insurance', 'insurance agents'], [/gym|fitness|health.?club/i, 'leisure=fitness_centre', 'gyms'], [/photograph/i, 'craft=photographer', 'photographers'],
];

/** The business kinds the market scan offers, one entry per map tag: [{ tag, plural }]. */
export const INDUSTRIES = [...new Map(KINDS.map(([, tag, plural]) => [tag, { tag, plural }])).values()];

export function kindOf(text) { const k = KINDS.find(([re]) => re.test(text || '')); return k ? { tag: k[1], plural: k[2] } : null; }

const rad = (d) => (d * Math.PI) / 180;
export function distanceM(a, b) {
  const dLat = rad(b.lat - a.lat); const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(12_742_000 * Math.asin(Math.sqrt(h)));
}

/** Businesses of the same kind near a point, from OpenStreetMap's Overpass service, nearest first. */
export async function nearby(api, place, tag, { radius = 5000, limit = 40 } = {}) {
  if (!/^[a-z_]+=[a-z_]+$/.test(tag)) return [];
  const ql = `[out:json][timeout:12];nwr(around:${radius},${place.lat.toFixed(5)},${place.lon.toFixed(5)})[${tag}][name];out tags center ${limit};`;
  const ou = new URL(osm().overpass); ou.searchParams.set('data', ql);
  const r = await api.json(ou.href);
  return arr(r && r.elements).filter((e) => e && typeof e === 'object').map((e) => {
    const at = { lat: num(e.lat ?? (e.center && e.center.lat)), lon: num(e.lon ?? (e.center && e.center.lon)) };
    const t = e.tags && typeof e.tags === 'object' ? e.tags : {};
    return { name: str(t.name, 80), website: /^https?:\/\//i.test(t.website || t['contact:website'] || '') ? str(t.website || t['contact:website'], 200) : '', phone: str(t.phone || t['contact:phone'], 40), distanceM: at.lat !== null && at.lon !== null ? distanceM(place, at) : null, lat: at.lat, lon: at.lon };
  }).filter((x) => x.name).sort((a, b) => (a.distanceM ?? 9e9) - (b.distanceM ?? 9e9));
}

/** A US-listed company with a matching name, from SEC EDGAR. Needs an operator-supplied contact string (SEC requires one), so it is off by default. */
export async function edgar(api, name) {
  const r = await api.json(`https://efts.sec.gov/LATEST/search-index?q=${q(`"${name}"`)}&forms=10-K`);
  const hit = arr(r && r.hits && r.hits.hits).map((h) => h && h._source).filter((x) => x && typeof x === 'object').map((s) => ({ name: str([].concat(s.display_names || [])[0]), cik: str([].concat(s.ciks || [])[0], 12) }))
    .find((s) => nameMatch(name, s.name.replace(/\s*\(.*$/, '')) >= 0.9);
  return hit || null;
}
