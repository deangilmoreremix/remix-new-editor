/** In-memory stand-in for the Supabase service-role client: select/eq/gte/limit/order, insert, upsert (ignore duplicates), update, single, rpc. */
export function fakeDb({ tables: seed = {}, rpc = {} } = {}) {
  const tables = { landing_pages: [], landing_page_contacts: [], landing_page_leads: [], landing_page_interactions: [], ...seed };
  const rpcCalls = [];
  let nextId = 1;
  const builder = (name) => {
    let op = 'select'; let payload = null; let opts = {}; let wantRows = false; const filters = [];
    const run = () => {
      const rows = tables[name] || (tables[name] = []);
      const match = (r) => filters.every(([t, k, v]) => (t === 'eq' ? r[k] === v : t === 'neq' ? r[k] !== v : t === 'ilike' ? String(r[k] ?? '').toLowerCase() === String(v).toLowerCase() : String(r[k]) >= v));
      if (op === 'insert' || op === 'upsert') {
        const row = { id: nextId++, created_at: new Date().toISOString(), ...payload };
        if (op === 'upsert' && opts.ignoreDuplicates && rows.some((r) => r.page_id === row.page_id && r.submission_id && r.submission_id === row.submission_id)) return { data: [], error: null };
        rows.push(row); return { data: wantRows ? [row] : null, error: null };
      }
      if (op === 'delete') { const keep = rows.filter((r) => !match(r)); const gone = rows.length - keep.length; rows.length = 0; rows.push(...keep); return { data: null, error: null, count: gone }; }
      if (op === 'update') { const hit = rows.filter(match); hit.forEach((r) => Object.assign(r, payload)); return { data: hit, error: null }; }
      return { data: rows.filter(match), error: null };
    };
    const api = {
      select: () => { wantRows = true; return api; }, order: () => api, limit: () => api,
      insert: (p) => { op = 'insert'; payload = p; return api; },
      upsert: (p, o) => { op = 'upsert'; payload = p; opts = o || {}; return api; },
      delete: () => { op = 'delete'; return api; },
      update: (p) => { op = 'update'; payload = p; return api; },
      eq: (k, v) => { filters.push(['eq', k, v]); return api; },
      neq: (k, v) => { filters.push(['neq', k, v]); return api; },
      ilike: (k, v) => { filters.push(['ilike', k, v]); return api; },
      gte: (k, v) => { filters.push(['gte', k, v]); return api; },
      maybeSingle: () => Promise.resolve({ data: run().data?.[0] || null, error: null }),
      single: () => { const r = run().data?.[0] || null; return Promise.resolve({ data: r, error: r ? null : { message: 'no rows' } }); },
      then: (res, rej) => Promise.resolve(run()).then(res, rej),
    };
    return api;
  };
  return { tables, rpcCalls, from: builder, rpc: async (fn, args) => { rpcCalls.push([fn, args]); const h = rpc[fn]; return typeof h === 'function' ? h(args) : { data: h ?? [], error: null }; } };
}
