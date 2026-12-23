// Where the map lookups go. The default is OpenStreetMap's public Nominatim and Overpass servers, which ask for light use only (about a call a
// second, no bulk work). For more than that, point NOMINATIM_URL and OVERPASS_URL at a server you run or one whose terms allow it, and set OSM_GAP_MS
// (the pause between calls to one server, 0 for your own). Only http and https addresses are accepted; every call still goes through the guarded
// fetcher, so a server on a private network address is refused until the operator allows it (not offered here).
const PUBLIC = { nominatim: 'https://nominatim.openstreetmap.org', overpass: 'https://overpass-api.de/api/interpreter' };
const clean = (v, d) => { try { const u = new URL(String(v || '')); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href.replace(/\/$/, '') : d; } catch { return d; } };

export function osm(env = process.env) {
  const gap = env.OSM_GAP_MS === undefined || env.OSM_GAP_MS === '' ? NaN : Number(env.OSM_GAP_MS);
  return { nominatim: clean(env.NOMINATIM_URL, PUBLIC.nominatim), overpass: clean(env.OVERPASS_URL, PUBLIC.overpass), gapMs: Number.isFinite(gap) ? Math.max(0, Math.min(60_000, gap)) : 1100 };
}

/** The pause between calls for each configured map server, by host name. */
export function osmGaps(env = process.env) {
  const o = osm(env);
  return { [new URL(o.nominatim).hostname]: o.gapMs, [new URL(o.overpass).hostname]: o.gapMs };
}
