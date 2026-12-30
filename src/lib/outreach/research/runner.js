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
import { resolveContent, scopeProfile } from './categories.js';

export const MAX_PARALLEL = 3;

/**
 * @param {{ client, getResearch:()=>object, setResearch:(r:object)=>void, getContacts:()=>object[], cache:{get:(k:string)=>object|null, set:(k:string,v:object)=>void},
 *          newJobId?:()=>string, now?:()=>number, maxParallel?:number, onChange?:()=>void }} o
 */
export function createRunner({ client, getResearch, setResearch, getContacts, cache, newJobId = () => `job_${Math.random().toString(36).slice(2, 10)}`, now = () => Date.now(), maxParallel = MAX_PARALLEL, onChange = () => {} }) {
  const live = new Map(); // identity -> { controller, jobId, serviceJobId }
  let epoch = 0; const stoppedIds = new Set(); // Stop: a run in progress starts no further crawls
  const contactById = (id) => getContacts().find((c) => String(c.id) === String(id));
  const write = (fn) => { setResearch(fn(getResearch() || {})); onChange(); };
  const set = (update) => { const c = contactById(update.contactId); const r = applyUpdate(getResearch(), { ...update, currentWebsite: c?.website || '' }); if (r.applied) { setResearch(r.research); onChange(); } return r.applied; };

  // One stored public result per business, keyed by its identity: the deepest one wins, so a shallow result never replaces a deeper one.
  const cacheLookup = (identity, website, depth) => { const e = cache.get(identity); return e && cacheSatisfies(e, { website, depth }, { now: now() }).ok ? e : null; };
  const remember = (identity, entry) => { const e = cache.get(identity); const now0 = now(); const keepOld = e && cacheSatisfies(e, { website: e.website, depth: e.depth }, { now: now0 }).ok && !cacheSatisfies(entry, { website: entry.website, depth: e.depth }, { now: now0 }).ok; if (!keepOld) cache.set(identity, entry); };

  /** What a run would do, before anything starts. */
  const plan = ({ selectedIds = null, depth = 'quick', maxBatch, refresh = false, content = [] } = {}) => planBatch({ refresh: refresh || resolveContent(content).ids.length > 0, contacts: getContacts(), selectedIds, research: getResearch(), depth, cache: (identity) => { const c = getContacts().find((x) => eligibility(x).identity === identity); return c ? cacheLookup(identity, c.website, depth) : null; }, now: now(), maxBatch });

  /**
   * Read a finished result into the one stored profile for the business. Looking again at chosen kinds replaces ONLY those kinds in the earlier profile.
   * A scoped reading never changes how deep the stored profile is: depth names what the whole profile has been read at, and what a scoped scan covered is
   * listed in `scans` (kinds + depth). With nothing earlier to build on, a scoped reading is marked partial so it never answers a later full request.
   * Shared by a direct run and by resume, so both read the same record the same way.
   */
  const install = ({ identity, website, depth, body, quick, sel }) => {
    const { profile: read, degraded } = resultToProfile(body, { website, depth, quick });
    const scoped = sel.ids.length > 0; const prev = cache.get(identity); const before = prev?.profile; const at = new Date(now()).toISOString();
    const profile = scoped && before ? scopeProfile(before, read, sel.ids) : read;
    const entry = scoped
      ? { website, depth: before ? prev.depth : depth, categories: before ? prev.categories || [] : sel.categories, fetchedAt: at, profile, degraded: degraded || prev?.degraded || '', scans: [...(prev?.scans || []), { kinds: sel.ids, depth, at }].slice(-10), ...(before ? (prev.partial ? { partial: true } : {}) : { partial: true }) }
      : { website, depth, categories: [], fetchedAt: at, profile, degraded };
    remember(identity, entry);
    return { profile, degraded, before };
  };

  async function runGroup(group, depth, refresh = false, content = []) {
    const sel = resolveContent(content); const scoped = sel.ids.length > 0; if (scoped) refresh = true; // looking again at chosen kinds always reads the site
    const website = group.website; const identity = group.identity;
    // A contact whose website changed since this group was planned is a different business now: it is not started from this crawl.
    const ids = group.contactIds.filter((id) => { const c = contactById(id); const el = c ? eligibility(c) : null; return !!el?.ok && el.identity === identity; });
    if (!ids.length) return;
    const jobId = newJobId();
    // Start a record for every contact at this business; they all share the one crawl.
    write((r) => { let out = r; for (const id of ids) out = begin(out, contactById(id), { jobId, depth, now: new Date(now()).toISOString(), scope: sel.ids, refresh }).research; return out; });
    const mine = ids.filter((id) => getResearch()[id]?.jobId === jobId);
    if (!mine.length) return;
    const hit = refresh ? null : cacheLookup(identity, website, depth);
    const finish = (profile, degraded) => { for (const id of mine) set({ contactId: id, jobId, status: degraded ? 'partial' : 'complete', snapshot: { ref: identity, degraded, fromCache: false, at: new Date(now()).toISOString() } }); };
    if (hit) { for (const id of mine) set({ contactId: id, jobId, status: 'complete', snapshot: { ref: identity, degraded: hit.degraded || '', fromCache: true, at: hit.fetchedAt } }); return; }
    const controller = new AbortController(); live.set(identity, { controller, jobId });
    try {
      const started = await client.start({ website, depth, jobId, signal: controller.signal, ...(scoped ? { categories: sel.categories, profileSections: sel.profileSections, includeAssets: sel.includeAssets } : {}), ...(refresh ? { cacheReuse: false } : {}) });
      // A start the service did not accept has no job to resume, so it is "failed" (Retry failed starts it again) with the wait the service asked for.
      if (!started.ok) { const wait = started.retryAfter ? ` (try again in about ${started.retryAfter} seconds)` : ''; for (const id of mine) set({ contactId: id, jobId, status: 'failed', error: `${started.error}${wait}` }); return; }
      const serviceJobId = started.jobId || jobId; live.set(identity, { controller, jobId, serviceJobId });
      for (const id of mine) set({ contactId: id, jobId, status: 'running', serviceJobId });
      const done = started.immediate ? { state: 'complete', body: started.immediate } : await client.follow(serviceJobId, { signal: controller.signal, onUpdate: (u) => { for (const id of mine) set({ contactId: id, jobId, status: 'running', // a progress note is never the end: the final answer is installed below
         progress: { pagesDiscovered: u.pagesCrawled, pagesCompleted: u.pagesCrawled } }); } });
      if (done.state === 'complete') {
        // Quick scans read the discovery service's images only; the existing quick enrichment route adds contact details and the pages it read (best effort).
        const quick = depth === 'quick' && typeof client.enrich === 'function' ? await Promise.resolve().then(() => client.enrich(website, { signal: controller.signal })).catch(() => null) : null;
        const { profile, degraded, before } = install({ identity, website, depth, body: done.body, quick, sel });
        if (refresh && before) { const ch = diffProfiles(before, profile); write((r) => recordChanges(r, mine, ch, { now: new Date(now()).toISOString() })); }
        finish(profile, degraded);
      } else if (done.state === 'cancelled') write((r) => cancelState(r, mine).research);
      else for (const id of mine) set({ contactId: id, jobId, status: done.state === 'resumable' ? 'resumable' : 'failed', error: done.error });
    } finally { if (live.get(identity)?.controller === controller) live.delete(identity); }
  }

  /** Research the selected (or all) prospects. Returns the plan that was executed. Nothing runs for ineligible, already-running or unselected contacts. */
  async function run({ selectedIds = null, depth = 'quick', maxBatch, refresh = false, content = [] } = {}) {
    const p = plan({ selectedIds, depth, maxBatch, refresh, content });
    if (p.overLimit) return { ...p, ran: false, reason: 'over the batch limit' };
    const queue = [...p.groups]; const myEpoch = epoch;
    for (const g of queue) for (const id of g.contactIds) stoppedIds.delete(String(id)); // a new run clears an older Stop for these prospects
    const workers = Array.from({ length: Math.max(1, maxParallel) }, async () => {
      for (let g = queue.shift(); g; g = queue.shift()) {
        if (epoch !== myEpoch) break; // Stop was pressed: nothing further is started
        const left = g.contactIds.filter((id) => !stoppedIds.has(String(id)));
        if (left.length) await runGroup({ ...g, contactIds: left }, depth, refresh, content);
      }
    });
    await Promise.all(workers);
    return { ...p, ran: true };
  }

  /** Stop pending work. Queued prospects stop; a finished record is never overwritten; what was already found is kept. */
  async function stop(contactIds = null) {
    if (contactIds) for (const id of contactIds) stoppedIds.add(String(id)); else epoch += 1;
    const research = getResearch() || {};
    const ids = (contactIds || Object.keys(research)).map(String);
    const active = ids.filter((id) => research[id] && !TERMINAL.has(research[id].status));
    write((r) => cancelState(r, active).research);
    for (const [identity, job] of [...live.entries()]) {
      const stillWanted = Object.values(getResearch()).some((r) => r.identity === identity && ['queued', 'running'].includes(r.status));
      // Drop this job's entry first (and only if it is still ours): a new scan of the same business started while the cancel is in flight must keep its own entry.
      if (!stillWanted) { if (live.get(identity) === job) live.delete(identity); job.controller.abort(); await client.cancel(job.serviceJobId || job.jobId); }
    }
    return { stopped: active };
  }

  /** After a reload: queued/running work has no live job behind it, so it becomes resumable; resuming follows the SAME job id (no second crawl). */
  const onReload = () => write((r) => markResumable(r, { now: new Date(now()).toISOString() }));
  async function resume(contactIds = null, depth = 'quick') {
    const rs = getResearch() || {};
    const targets = Object.values(rs).filter((r) => r.status === 'resumable' && (!contactIds || contactIds.map(String).includes(r.contactId)));
    const byJob = new Map(); for (const r of targets) byJob.set(r.jobId, [...(byJob.get(r.jobId) || []), r]);
    const myEpoch = epoch; for (const r of targets) stoppedIds.delete(String(r.contactId));
    for (const [jobId, queuedRecs] of byJob) {
      if (epoch !== myEpoch) break; // Stop was pressed: no further group is followed
      // Prospects stopped (Stop for chosen prospects) while an earlier group was followed are not followed at all.
      const recs = queuedRecs.filter((r) => getResearch()[r.contactId]?.status === 'resumable' && !stoppedIds.has(String(r.contactId)));
      if (!recs.length) continue;
      const c = contactById(recs[0].contactId); if (!c) continue;
      const identity = recs[0].identity; const serviceJobId = recs[0].serviceJobId || jobId;
      // A resumed job is registered like a started one, so Stop can abort its polling and cancel the service job.
      const controller = new AbortController(); live.set(identity, { controller, jobId, serviceJobId });
      try {
      for (const r of recs) set({ contactId: r.contactId, jobId, status: 'running' });
      const done = await client.follow(serviceJobId, { signal: controller.signal });
      // Nothing is cached for a job whose prospects were all stopped while it was being followed.
      const stillRunning = () => recs.filter((r) => getResearch()[r.contactId]?.status === 'running' && getResearch()[r.contactId]?.jobId === jobId);
      if (!stillRunning().length) continue;
      const rdepth = recs[0].depth || depth;
      // A resumed quick scan gets the same best-effort contact enrichment as a direct one (deep scans already carry their own profile).
      const quick = done.state === 'complete' && rdepth === 'quick' && typeof client.enrich === 'function' ? await Promise.resolve().then(() => client.enrich(c.website, { signal: controller.signal })).catch(() => null) : null;
      // Stop can arrive while the enrichment runs, so the prospects are checked again before anything is cached.
      const live2 = stillRunning(); const sel = resolveContent(recs[0].scope || []);
      let result = null;
      if (done.state === 'complete' && live2.length) {
        result = install({ identity: recs[0].identity, website: c.website, depth: rdepth, body: done.body, quick, sel });
        if (recs[0].refresh && result.before) { const ch = diffProfiles(result.before, result.profile); write((r) => recordChanges(r, live2.map((x) => x.contactId), ch, { now: new Date(now()).toISOString() })); }
      }
      for (const r of live2) {
        if (done.state === 'complete') set({ contactId: r.contactId, jobId, status: result.degraded ? 'partial' : 'complete', snapshot: { ref: r.identity, degraded: result.degraded, fromCache: false, at: new Date(now()).toISOString() } });
        else set({ contactId: r.contactId, jobId, status: done.state === 'cancelled' ? 'cancelled' : done.state === 'resumable' ? 'resumable' : 'failed', error: done.error });
      }
      } finally { if (live.get(identity)?.controller === controller) live.delete(identity); }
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
