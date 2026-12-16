/**
 * Where a Beam-hosted service lives right now.
 *
 * Beam gives a service a new address on every deploy, so addresses are not kept in environment variables. The deploy script
 * (scripts/beam-deploy-registered.mjs) writes the new address to public.service_endpoints, and this resolver reads it
 * (anon key, read-only) and caches it briefly. An address set explicitly in the environment still wins ("pinned"), which is
 * also the way to run against a local service.
 *
 * The registry is not a secret and clients cannot write to it, but the result is still checked to be a *.app.beam.cloud
 * https address, so a bad row can never send credentials somewhere else.
 */
const BEAM_URL = /^https:\/\/[a-z0-9-]+\.app\.beam\.cloud$/;
export const isBeamUrl = (u) => typeof u === 'string' && BEAM_URL.test(u);

export function createEndpointResolver({
  name, pinned = '', supabaseUrl = '', anonKey = '', fetchImpl = globalThis.fetch, ttlMs = 30_000, now = Date.now,
} = {}) {
  const pin = String(pinned || '').replace(/\/$/, '');
  let cached = null; // { url, at, stale }

  const lookup = async () => {
    if (!supabaseUrl || !anonKey) return null;
    const res = await fetchImpl(
      `${String(supabaseUrl).replace(/\/$/, '')}/rest/v1/service_endpoints?select=url&name=eq.${encodeURIComponent(name)}&limit=1`,
      { headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` }, signal: globalThis.AbortSignal.timeout(5000) },
    );
    if (!res.ok) return null;
    const rows = await res.json().catch(() => []);
    const url = Array.isArray(rows) ? rows[0]?.url : null;
    return isBeamUrl(url) ? url : null;
  };

  return {
    /** The service's address, or null when it is unknown. Keeps serving the last good address if a refresh fails. */
    async get() {
      if (pin) return pin;
      if (cached && !cached.stale && now() - cached.at < ttlMs) return cached.url;
      try {
        const url = await lookup();
        if (url) cached = { url, at: now(), stale: false };
        else if (cached) Object.assign(cached, { at: now(), stale: false }); // registry unreachable or empty: keep the last good address for another interval
      } catch {
        if (cached) Object.assign(cached, { at: now(), stale: false });
      }
      return cached?.url ?? null;
    },
    /** Call after a connection failure: the next get() looks the address up again (the service may have been redeployed). */
    invalidate() { if (cached) cached.stale = true; },
  };
}
