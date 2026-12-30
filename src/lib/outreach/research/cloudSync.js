// src/lib/outreach/research/cloudSync.js
//
// Keeps the account's copy of prospect research authoritative (tables in supabase/migrations/20261211100000_outreach_research_sync.sql).
// The browser stays a fast local cache: this only copies PUBLIC business profiles and the prospects' approvals to and from the account.
//
//   profiles   one per business (its website host), shared by every campaign of the account; the newer fetch wins.
//   approvals  one per prospect of a campaign; every write names the revision it was based on. If another device saved first, that write
//              does not overwrite it: the account's copy is taken, and the prospect is reported as a conflict.
//
// It never publishes, sends or generates anything, and it works with whatever Supabase client it is given (so tests need no network).
const TRANSIENT = ['progress', 'error', 'serviceJobId', 'jobId', 'attempts', 'scope', 'refresh'];
const TERMINAL = new Set(['complete', 'partial']);
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const CAMPAIGN = /^[A-Za-z0-9_-]{4,64}$/;

/** Stable text for a value: the same content gives the same text whatever the order of keys. */
export function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v === undefined ? null : v);
}

/** What is stored for a prospect: the record without what only matters while a job runs. Null while the prospect has not finished researching. */
export function syncRecord(record) {
  if (!record || typeof record !== 'object' || !TERMINAL.has(record.status)) return null;
  const out = { ...record };
  for (const k of TRANSIENT) delete out[k];
  return out;
}

const hash = (record, page) => stable({ record, page: page || null });

export function createCloudSync({ getClient, getUserId = () => '', now = () => Date.now() } = {}) {
  let status = { state: 'off', message: 'Not saved to your account on this device.', at: 0 };
  const set = (state, message) => { status = { state, message, at: now() }; };
  const ready = async () => {
    const uid = getUserId();
    if (!uid) { set('off', 'Sign in to save research to your account.'); return null; }
    try { return await getClient(); } catch { set('error', 'Could not reach your account.'); return null; }
  };

  // ---------------------------------------------------------------- business profiles
  async function pullProfiles(store, { limit = 120 } = {}) {
    const c = await ready(); if (!c) return { pulled: 0 };
    set('syncing', 'Reading your saved research…');
    const { data, error } = await c.from('outreach_research_profiles').select('identity,website,depth,profile,degraded,fetched_at').order('fetched_at', { ascending: false }).limit(limit);
    if (error) { set('error', 'Could not read your saved research.'); return { pulled: 0 }; }
    let pulled = 0;
    for (const row of data || []) {
      if (!row?.identity || !row.profile || typeof row.profile !== 'object') continue;
      const have = store.get(row.identity);
      const theirs = Date.parse(row.fetched_at) || 0;
      if (have && (Date.parse(have.fetchedAt) || 0) >= theirs) continue;
      store.set(row.identity, { website: row.website || row.profile.website || '', depth: row.depth, categories: [], fetchedAt: new Date(theirs).toISOString(), profile: row.profile, degraded: row.degraded || '' });
      pulled += 1;
    }
    set('ok', pulled ? `Brought ${pulled} saved ${pulled === 1 ? 'business' : 'businesses'} from your account.` : 'Up to date with your account.');
    return { pulled };
  }

  async function pushProfiles(store) {
    const c = await ready(); if (!c) return { pushed: 0 };
    let pushed = 0;
    for (const identity of store.keys()) {
      const e = store.get(identity);
      if (!e?.profile || !e.fetchedAt) continue;
      const mine = Date.parse(e.fetchedAt) || 0;
      const cur = await c.from('outreach_research_profiles').select('identity,fetched_at,revision').eq('identity', identity).maybeSingle();
      if (cur.error) { set('error', 'Could not save your research to your account.'); return { pushed }; }
      if (cur.data && (Date.parse(cur.data.fetched_at) || 0) >= mine) continue; // the account already has this one or a newer one
      const row = { identity, website: e.website || null, depth: e.depth || 'quick', profile: e.profile, degraded: String(e.degraded || '').slice(0, 500), fetched_at: new Date(mine).toISOString() };
      const res = cur.data
        ? await c.from('outreach_research_profiles').update({ ...row, revision: cur.data.revision + 1 }).eq('identity', identity).eq('revision', cur.data.revision).select('identity')
        : await c.from('outreach_research_profiles').insert({ ...row, revision: 1 }).select('identity');
      if (res.error || (Array.isArray(res.data) && !res.data.length)) continue; // another device saved at the same moment: its copy stays, ours is retried next time
      pushed += 1;
    }
    set('ok', pushed ? `Saved ${pushed} ${pushed === 1 ? 'business' : 'businesses'} to your account.` : 'Up to date with your account.');
    return { pushed };
  }

  // ---------------------------------------------------------------- prospect approvals
  /**
   * @param {string} campaignId the draft's own id
   * @param {{research:object, prospectPages:object, revisions:object}} local  revisions: { [contact id]: { rev, hash } } (what this device last saw)
   * @returns {Promise<{ revisions:object, pushed:number, conflicts:string[], taken:{research:object, prospectPages:object} }>}
   */
  async function pushApprovals(campaignId, { research = {}, prospectPages = {}, revisions = {} } = {}) {
    const out = { revisions: { ...revisions }, pushed: 0, conflicts: [], taken: { research: {}, prospectPages: {} } };
    if (!CAMPAIGN.test(String(campaignId || ''))) return out;
    const c = await ready(); if (!c) return out;
    for (const [cid, rec] of Object.entries(research)) {
      if (!ID.test(cid)) continue;
      const record = syncRecord(rec); if (!record) continue;
      const page = prospectPages[cid] || null;
      const h = hash(record, page);
      const seen = revisions[cid];
      if (seen?.hash === h) continue; // nothing changed since the account's copy
      const row = { campaign_id: campaignId, contact_id: cid, record, page };
      const res = seen
        ? await c.from('outreach_research_approvals').update({ record, page, revision: seen.rev + 1 }).eq('campaign_id', campaignId).eq('contact_id', cid).eq('revision', seen.rev).select('revision')
        : await c.from('outreach_research_approvals').insert({ ...row, revision: 1 }).select('revision');
      const wrote = !res.error && Array.isArray(res.data) && res.data.length;
      if (wrote) { out.revisions[cid] = { rev: res.data[0].revision ?? (seen ? seen.rev + 1 : 1), hash: h }; out.pushed += 1; continue; }
      if (res.error && res.error.code !== '23505' && res.error.code !== 'P0001') { set('error', 'Could not save approvals to your account.'); return out; }
      // Someone saved this prospect first: their copy is taken, ours is not allowed to overwrite it.
      const remote = await c.from('outreach_research_approvals').select('record,page,revision').eq('campaign_id', campaignId).eq('contact_id', cid).maybeSingle();
      if (remote.data) {
        out.taken.research[cid] = remote.data.record; if (remote.data.page) out.taken.prospectPages[cid] = remote.data.page;
        out.revisions[cid] = { rev: remote.data.revision, hash: hash(remote.data.record, remote.data.page || null) };
        out.conflicts.push(cid);
      }
    }
    set(out.conflicts.length ? 'conflict' : 'ok', out.conflicts.length
      ? `${out.conflicts.length} ${out.conflicts.length === 1 ? 'prospect was' : 'prospects were'} changed on another device first; that version was kept.`
      : out.pushed ? 'Approvals saved to your account.' : 'Up to date with your account.');
    return out;
  }

  async function pullApprovals(campaignId, { research = {}, prospectPages = {}, revisions = {} } = {}) {
    const out = { research: { ...research }, prospectPages: { ...prospectPages }, revisions: { ...revisions }, taken: [], conflicts: [] };
    if (!CAMPAIGN.test(String(campaignId || ''))) return out;
    const c = await ready(); if (!c) return out;
    const { data, error } = await c.from('outreach_research_approvals').select('contact_id,record,page,revision').eq('campaign_id', campaignId).limit(2000);
    if (error) { set('error', 'Could not read your approvals.'); return out; }
    for (const row of data || []) {
      const cid = row.contact_id; if (!ID.test(String(cid)) || !row.record || typeof row.record !== 'object') continue;
      if (!TERMINAL.has(row.record.status)) continue; // not a research record: a row Video Outreach made only for its own approval keys (research/approvalContract.js)
      const seen = revisions[cid]; if (seen && seen.rev >= row.revision) continue;
      const localHash = hash(syncRecord(research[cid]) || null, prospectPages[cid] || null);
      const untouched = !research[cid] || (seen && seen.hash === localHash);
      if (!untouched) out.conflicts.push(cid); // changed here and in the account: the account's copy is taken, and it is reported
      out.research[cid] = { ...(research[cid] || {}), ...row.record };
      if (row.page) out.prospectPages[cid] = row.page; else delete out.prospectPages[cid];
      out.revisions[cid] = { rev: row.revision, hash: hash(row.record, row.page || null) };
      out.taken.push(cid);
    }
    set(out.conflicts.length ? 'conflict' : 'ok', out.taken.length ? `Brought ${out.taken.length} ${out.taken.length === 1 ? 'prospect' : 'prospects'} from your account.` : 'Up to date with your account.');
    return out;
  }

  return { pullProfiles, pushProfiles, pushApprovals, pullApprovals, status: () => status };
}
