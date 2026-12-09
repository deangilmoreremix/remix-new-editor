// apps/video-outreach/src/lib/outreach/research/runner.js
//
// Runs research for a set of prospects against the discovery client: one crawl per business (shared by every contact there), a bounded number of
// crawls at once, reuse of a valid stored result, cancel, resume and retry. All state goes through the pure functions in state.js; storage and the
// service are injected so every rule here is tested without a network.
import { begin, applyUpdate, cancel as cancelState, retryTargets, markResumable, planBatch, recordChanges, TERMINAL } from './state.js';
import { diffProfiles } from './diff.js';
import { resultToProfile } from './client.js';
import { cacheSatisfies } from './profile.js';
import { eligibility } from './identity.js';

export const MAX_PARALLEL = 3;

/**
 * @param {{ client, getResearch:()=>object, setResearch:(r:object)=>void, getContacts:()=>object[], cache:{get:(k:string)=>object|null, set:(k:string,v:object)=>void},
 *          newJobId?:()=>string, now?:()=>number, maxParallel?:number, onChange?:()=>void }} o
 */
export function createRunner({ client, getResearch, setResearch, getContacts, cache, newJobId = () => `job_${Math.random().toString(36).slice(2, 10)}`, now = () => Date.now(), maxParallel = MAX_PARALLEL, onChange = () => {} }) {
  const live = new Map(); // identity -> { controller, jobId }
  const contactById = (id) => getContacts().find((c) => String(c.id) === String(id));
  const write = (fn) => { setResearch(fn(getResearch() || {})); onChange(); };
  const set = (update) => { const c = contactById(update.contactId); const r = applyUpdate(getResearch(), { ...update, currentWebsite: c?.website || '' }); if (r.applied) { setResearch(r.research); onChange(); } return r.applied; };

  // One stored public result per business, keyed by its identity: the deepest one wins, so a shallow result never replaces a deeper one.
  const cacheLookup = (identity, website, depth) => { const e = cache.get(identity); return e && cacheSatisfies(e, { website, depth }, { now: now() }).ok ? e : null; };
  const remember = (identity, entry) => { const e = cache.get(identity); if (!e || cacheSatisfies(entry, { website: entry.website, depth: e.depth }, { now: now() }).ok) cache.set(identity, entry); };

  /** What a run would do, before anything starts. */
  const plan = ({ selectedIds = null, depth = 'quick', maxBatch, refresh = false } = {}) => planBatch({ refresh, contacts: getContacts(), selectedIds, research: getResearch(), depth, cache: (identity) => { const c = getContacts().find((x) => eligibility(x).identity === identity); return c ? cacheLookup(identity, c.website, depth) : null; }, now: now(), maxBatch });

  async function runGroup(group, depth, refresh = false) {
    const website = group.website; const identity = group.identity;
    const ids = group.contactIds;
    const jobId = newJobId();
    // Start a record for every contact at this business; they all share the one crawl.
    write((r) => { let out = r; for (const id of ids) out = begin(out, contactById(id), { jobId, depth, now: new Date(now()).toISOString() }).research; return out; });
    const mine = ids.filter((id) => getResearch()[id]?.jobId === jobId);
    if (!mine.length) return;
    const hit = refresh ? null : cacheLookup(identity, website, depth);
    const finish = (profile, degraded) => { for (const id of mine) set({ contactId: id, jobId, status: degraded ? 'partial' : 'complete', snapshot: { ref: identity, degraded, fromCache: false, at: new Date(now()).toISOString() } }); };
    if (hit) { for (const id of mine) set({ contactId: id, jobId, status: 'complete', snapshot: { ref: identity, degraded: hit.degraded || '', fromCache: true, at: hit.fetchedAt } }); return; }
    const controller = new AbortController(); live.set(identity, { controller, jobId });
    try {
      const started = await client.start({ website, depth, jobId, signal: controller.signal });
      if (!started.ok) { for (const id of mine) set({ contactId: id, jobId, status: started.retryable ? 'resumable' : 'failed', error: started.error }); return; }
      for (const id of mine) set({ contactId: id, jobId, status: 'running' });
      const done = started.immediate ? { state: 'complete', body: started.immediate } : await client.follow(started.jobId || jobId, { signal: controller.signal, onUpdate: (u) => { for (const id of mine) set({ contactId: id, jobId, status: u.status === 'queued' ? 'running' : u.status, progress: { pagesDiscovered: u.pagesCrawled, pagesCompleted: u.pagesCrawled } }); } });
      if (done.state === 'complete') {
        // Quick scans read the discovery service's images only; the existing quick enrichment route adds contact details and the pages it read (best effort).
        const quick = depth === 'quick' && typeof client.enrich === 'function' ? await Promise.resolve().then(() => client.enrich(website, { signal: controller.signal })).catch(() => null) : null;
        const { profile, degraded } = resultToProfile(done.body, { website, depth, quick });
        const entry = { website, depth, categories: [], fetchedAt: new Date(now()).toISOString(), profile, degraded };
        const before = cache.get(identity)?.profile;
        remember(identity, entry);
        if (refresh && before) { const ch = diffProfiles(before, profile); write((r) => recordChanges(r, mine, ch, { now: new Date(now()).toISOString() })); }
        finish(profile, degraded);
      } else if (done.state === 'cancelled') write((r) => cancelState(r, mine).research);
      else for (const id of mine) set({ contactId: id, jobId, status: done.state === 'resumable' ? 'resumable' : 'failed', error: done.error });
    } finally { live.delete(identity); }
  }

  /** Research the selected (or all) prospects. Returns the plan that was executed. Nothing runs for ineligible, already-running or unselected contacts. */
  async function run({ selectedIds = null, depth = 'quick', maxBatch, refresh = false } = {}) {
    const p = plan({ selectedIds, depth, maxBatch, refresh });
    if (p.overLimit) return { ...p, ran: false, reason: 'over the batch limit' };
    const queue = [...p.groups];
    const workers = Array.from({ length: Math.max(1, maxParallel) }, async () => { for (let g = queue.shift(); g; g = queue.shift()) await runGroup(g, depth, refresh); });
    await Promise.all(workers);
    return { ...p, ran: true };
  }

  /** Stop pending work. Queued prospects stop; a finished record is never overwritten; what was already found is kept. */
  async function stop(contactIds = null) {
    const research = getResearch() || {};
    const ids = (contactIds || Object.keys(research)).map(String);
    const active = ids.filter((id) => research[id] && !TERMINAL.has(research[id].status));
    write((r) => cancelState(r, active).research);
    for (const [identity, job] of [...live.entries()]) {
      const stillWanted = Object.values(getResearch()).some((r) => r.identity === identity && ['queued', 'running'].includes(r.status));
      if (!stillWanted) { job.controller.abort(); await client.cancel(job.jobId); live.delete(identity); }
    }
    return { stopped: active };
  }

  /** After a reload: queued/running work has no live job behind it, so it becomes resumable; resuming follows the SAME job id (no second crawl). */
  const onReload = () => write((r) => markResumable(r, { now: new Date(now()).toISOString() }));
  async function resume(contactIds = null, depth = 'quick') {
    const rs = getResearch() || {};
    const targets = Object.values(rs).filter((r) => r.status === 'resumable' && (!contactIds || contactIds.map(String).includes(r.contactId)));
    const byJob = new Map(); for (const r of targets) byJob.set(r.jobId, [...(byJob.get(r.jobId) || []), r]);
    for (const [jobId, recs] of byJob) {
      const c = contactById(recs[0].contactId); if (!c) continue;
      for (const r of recs) set({ contactId: r.contactId, jobId, status: 'running' });
      const done = await client.follow(jobId, {});
      for (const r of recs) {
        if (done.state === 'complete') { const { profile, degraded } = resultToProfile(done.body, { website: c.website, depth: r.depth || depth }); remember(r.identity, { website: c.website, depth: r.depth || depth, categories: [], fetchedAt: new Date(now()).toISOString(), profile, degraded }); set({ contactId: r.contactId, jobId, status: degraded ? 'partial' : 'complete', snapshot: { ref: r.identity, degraded, fromCache: false, at: new Date(now()).toISOString() } }); }
        else set({ contactId: r.contactId, jobId, status: done.state === 'cancelled' ? 'cancelled' : done.state === 'resumable' ? 'resumable' : 'failed', error: done.error });
      }
    }
    return { resumed: targets.map((r) => r.contactId) };
  }

  /** Retry ONLY failed prospects. Finished ones are never rescanned. */
  async function retryFailed({ contactIds = null, depth = 'quick' } = {}) {
    const ids = retryTargets(getResearch(), contactIds);
    if (!ids.length) return { retried: [] };
    await run({ selectedIds: ids, depth });
    return { retried: ids };
  }

  /** The public profile a record points at (kept once per business in the shared store, not copied into every prospect). */
  const profileOf = (rec) => (rec?.snapshot?.ref ? cache.get(rec.snapshot.ref)?.profile || null : null);

  return { plan, run, stop, resume, onReload, retryFailed, profileOf, live };
}
