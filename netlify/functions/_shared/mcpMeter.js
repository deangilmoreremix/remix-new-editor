// A per-key daily meter for calls that cost the operator money (Lead Finder and brand discovery run on Firecrawl, the discovery
// workers and a headless browser). It counts the calls already written to the audit log (one row per call, failed ones included),
// so it needs no table of its own and no change to the shared governor.
export const DEFAULT_DISCOVERY_CAP = 100;

export const discoveryCap = (env = process.env) => {
  const n = Number(env.MCP_CAP_DISCOVERY);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_DISCOVERY_CAP;
};

const dayStart = (now) => `${new Date(now()).toISOString().slice(0, 10)}T00:00:00.000Z`;

/** @param {any} admin a service-role Supabase client */
export function createAuditMeter(admin, { now = Date.now } = {}) {
  return {
    /** Calls this key made today whose audit label starts with `prefix`. Throws if the count cannot be read. */
    async count({ keyId, userId, prefix }) {
      const { count, error } = await admin.from('mcp_audit').select('id', { count: 'exact', head: true })
        .eq('clerk_user_id', userId).eq('key_id', keyId).like('tool', `${prefix}%`).gte('at', dayStart(now));
      if (error) throw error;
      return count || 0;
    },
  };
}
