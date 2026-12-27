/**
 * One website read (Quick / Deep / Complete), as a small framework-free state machine (VP-001 / VP-002).
 *
 * Ported from OpenHiggsBolt's `useBusinessDiscovery` hook: the same rules, without React. It uses remix's existing discover-assets
 * routes (netlify/functions/_personalization/app/api/personalization/discover-assets: start, status, cancel) and the shared logic in
 * ../enhance/discoveryModes.js and ../enhance/businessProfile.js.
 *
 *   const d = createWebsiteDiscovery({ ownerId });
 *   const off = d.subscribe((state) => draw(state));
 *   d.start('https://example.com', 'deep');   // -> phases: validating, checking_cache, starting, discovering, partial, completed | failed | canceling, canceled
 *   d.cancel(); d.retry(); d.refresh();
 *
 * Guarantees: the same business is never read twice at once; a cancel stops the browser request, the polling and the server job;
 * a read that did not finish is kept and labelled "partial", never presented as the full read; nothing here publishes or approves anything
 * (the profile that comes back has every item un-approved: the owner approves it on the review screen).
 */
import { normalizeWebsite, profileCacheKey, scopeSatisfies, isFresh, normalizeDiscovery, makeRequestToken, isStaleRequest } from '../enhance/businessProfile.js';
import { discoveryBody, modeLimits, modeOf, isCancelledJob, progressOf, ACTIVE_PHASES } from '../enhance/discoveryModes.js';
import { saveRecovery, loadRecovery, clearRecovery, settleRecovery } from './recovery.js';

export const SCOPE_ORDER = ['quick', 'deep', 'complete_profile'];
export const SCOPE_LABEL = { quick: 'Quick', deep: 'Deep', complete_profile: 'Complete' };

// One cache per browser session (module scope), keyed by signed-in user AND business: the same business is never fetched twice while its
// profile is fresh, and a second account on the same browser never sees the first one's profile. Only COMPLETE reads are cached.
const cache = new Map();
/** Test helper: forget every cached profile. */
export const clearDiscoveryCache = () => cache.clear();

const friendly = (status, body) => {
  if (status === 401) return 'Please sign in to read your website.';
  if (status === 403) return 'Your account does not have access to this yet. Contact your administrator.';
  if (status === 404) return 'That read is no longer available. Start it again.';
  if (status === 429) return 'Too many reads in a short time. Wait a minute and try again.';
  return typeof body?.error === 'string' && body.error ? body.error : `We could not read that website (HTTP ${status}).`;
};

/**
 * The message for a failed read. Only a message the server wrote for a known failure (its code starts with DISCOVERY_: a site that
 * blocks automated readers, a read that timed out, a lost read) is shown; anything else is the generic line, so worker text never reaches the page.
 */
export const failureMessage = (body) => (typeof body?.errorMessage === 'string' && body.errorMessage && typeof body?.errorCode === 'string' && body.errorCode.startsWith('DISCOVERY_')
  ? body.errorMessage
  : 'We could not read that website. Check the address and try again.');

const readJson = async (res) => { try { return await res.json(); } catch { return {}; } };
const abortError = () => Object.assign(new Error('Aborted'), { name: 'AbortError' });
const wait = (ms, signal) => new Promise((resolve, reject) => {
  if (signal.aborted) { reject(abortError()); return; }
  const t = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
  const onAbort = () => { clearTimeout(t); reject(abortError()); };
  signal.addEventListener('abort', onAbort, { once: true });
});

/** The request body of the discover-assets route for a mode: the one depth that returns business facts, plus the clamped budget. */
export const discoveryRequestBody = (websiteUrl, scope) => discoveryBody(websiteUrl, scope);

const modeLabel = (s) => modeOf(s).label;

const initial = () => ({
  phase: 'idle', profile: null, error: '', notice: '', result: null, restarting: false,
  progress: { pagesDone: null, pagesBudget: 0, assets: null, sharedCrawl: false }, requested: 'quick', jobId: '', recovered: null,
});

/**
 * @param {{ pollMs?: number, maxPolls?: number, ownerId?: string|null, fetchImpl?: typeof fetch, recovery?: object }} [opts]
 */
export function createWebsiteDiscovery({ pollMs = 2000, maxPolls = 150, ownerId = null, fetchImpl, recovery = { saveRecovery, loadRecovery, clearRecovery, settleRecovery } } = {}) {
  const doFetch = (...a) => (fetchImpl || globalThis.fetch)(...a);
  let state = initial();
  const listeners = new Set();
  const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((fn) => { try { fn(state); } catch { /* a listener's problem */ } }); };

  let seq = 0;
  let current = makeRequestToken('', 0);
  let abort = null;
  let activeJob = '';        // server job id of the read in flight, once the POST answered; '' when none
  let running = null;        // the read in flight, so the same business is never read twice at once
  let last = null;           // { website, scope } of the last read
  let gotPartial = false;    // this read already labelled what it kept as partial
  let latest = null;         // the newest profile shown, for a read that fails after showing partial results
  let owner = ownerId || '';
  let draftTimer = null;
  let destroyed = false;

  const ownerKey = (o, key) => `${o}|${key}`;
  const setShown = (p) => { latest = p; set({ profile: p }); };

  /** Ask the server to stop a job and read its real answer. Resolves with the job answer, or null when it could not be reached. */
  const askServerToCancel = async (id) => {
    try {
      const res = await doFetch('/api/personalization/discover-assets/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobId: id }), credentials: 'same-origin', keepalive: true });
      if (!res || !res.ok) return null;
      return await readJson(res);
    } catch { return null; }
  };

  const stopLocal = () => {
    abort?.abort(); abort = null;
    seq += 1; current = makeRequestToken('', seq);
    running = null;
  };

  /** Switch to another signed-in user (or sign out): the previous user's recovery record, cache and screen are wiped. */
  function setOwner(next) {
    const prev = owner; const n = next || '';
    if (prev && prev !== n) {
      void recovery.clearRecovery(prev);
      [...cache.keys()].forEach((k) => { if (k.startsWith(`${prev}|`)) cache.delete(k); });
      abort?.abort(); abort = null; activeJob = ''; running = null;
      seq += 1; current = makeRequestToken('', seq);
      latest = null;
      set({ ...initial() });
    }
    owner = n;
    if (n && n !== prev) {
      void recovery.loadRecovery(n).then((r) => { if (!destroyed && r && owner === n && (r.jobId || r.draft)) set({ recovered: r }); });
    }
  }

  /** Stop the read: the browser request and polling at once, the server job through the cancel route. */
  function cancel() {
    const id = activeJob; activeJob = '';
    const wasActive = running !== null;
    stopLocal();
    const mySeq = seq;
    const want = last?.scope || 'quick';
    if (!id) { if (wasActive) set({ phase: 'canceled', notice: 'Stopped.', error: '' }); return; }
    set({ phase: 'canceling', error: '', notice: 'Stopping the read…' });
    void askServerToCancel(id).then((job) => {
      if (seq !== mySeq) return;   // a new read started meanwhile: it owns the screen now
      void recovery.settleRecovery(owner);
      if (!job) {
        set({ phase: 'canceled', notice: 'We stopped waiting, but could not confirm that the server stopped the job.', result: latest ? { kind: 'partial', scope: 'quick', requested: want, fromCache: false, jobId: id, note: 'Stopped before it finished. This is only what was found before it stopped.' } : null });
        return;
      }
      const p = progressOf(job);
      set({ progress: { ...state.progress, pagesDone: p.pagesDone ?? state.progress.pagesDone, assets: p.assets ?? state.progress.assets } });
      if (job.status === 'complete') {   // the read finished just before the stop reached the server: show what it really produced
        const site = last?.website || '';
        const done = normalizeDiscovery(job, { websiteUrl: site, scope: want, previousRevision: 0, jobId: id });
        setShown(done);
        set({ result: { kind: 'complete', scope: want, requested: want, fromCache: false, jobId: id, note: 'The read had already finished.' }, phase: 'completed', notice: 'It had already finished, so nothing was lost.' });
        return;
      }
      const found = Array.isArray(job?.result?.discoveredAssets) ? job.result.discoveredAssets : [];
      const site = last?.website || '';
      if (found.length && site) setShown(normalizeDiscovery(job, { websiteUrl: site, scope: 'quick', previousRevision: 0, jobId: id }));
      const have = latest;
      const pages = p.pagesDone ?? 'Some';
      const pics = p.assets ?? have?.assets?.length ?? 0;
      set({
        result: have ? { kind: 'partial', scope: 'quick', requested: want, fromCache: false, jobId: id, note: `Stopped. ${pages} page${p.pagesDone === 1 ? '' : 's'} read, ${pics} picture${pics === 1 ? '' : 's'} found. This is not the full ${modeLabel(want)} read.` } : null,
        phase: 'canceled', notice: 'The server confirmed the read was stopped.',
      });
    });
  }

  function execute(website, scope, force, resumeJob = '') {
    const site = normalizeWebsite(website);
    set({ phase: 'validating', error: '', notice: '' });
    if (!site.ok) { set({ error: site.error, phase: 'failed' }); return Promise.resolve(); }
    const key = ownerKey(owner, profileCacheKey({ website: site.url, scope }));
    // The same business, mode and moment: never start a second read (the Start button is also disabled while one runs).
    if (!force && !resumeJob && running?.key === key) return running.promise;

    // A read that is still running for another business (or being restarted) is superseded: stop it here and on the server.
    const superseded = activeJob; activeJob = '';
    if (superseded && superseded !== resumeJob) void askServerToCancel(superseded);
    abort?.abort();
    if ((force && !resumeJob) || (latest && latest.website !== site.url)) { latest = null; set({ profile: null }); }   // never show, or fall back to, another business's profile
    seq += 1;
    const token = makeRequestToken(key, seq);
    current = token;
    last = { website: site.url, scope };
    const stale = () => isStaleRequest(token, current);
    gotPartial = false;
    set({ requested: scope, progress: { pagesDone: null, pagesBudget: modeLimits(scope).maxPages, assets: null, sharedCrawl: false }, restarting: false, result: null, jobId: resumeJob });

    const entry = { key, promise: Promise.resolve() };
    running = entry;
    const release = () => { if (running === entry) running = null; };
    entry.promise = (async () => {
      set({ phase: 'checking_cache' });
      const cached = resumeJob ? undefined : cache.get(key);
      const lowerKey = (s) => ownerKey(owner, profileCacheKey({ website: site.url, scope: s }));
      const lower = SCOPE_ORDER.filter((s) => SCOPE_ORDER.indexOf(s) < SCOPE_ORDER.indexOf(scope)).reverse().map((s) => cache.get(lowerKey(s))).find((c) => c && isFresh(c));
      if (!force && !resumeJob) {
        // a deeper cached read answers a shallower request too (scopeSatisfies)
        const deeper = SCOPE_ORDER.filter((s) => SCOPE_ORDER.indexOf(s) >= SCOPE_ORDER.indexOf(scope)).map((s) => cache.get(lowerKey(s))).find((c) => c && isFresh(c) && scopeSatisfies(c.scope, scope));
        const hit = cached && isFresh(cached) && scopeSatisfies(cached.scope, scope) ? cached : deeper;
        if (hit) {
          release();
          setShown({ ...hit });
          set({ result: { kind: 'complete', scope: hit.scope, requested: scope, fromCache: true, jobId: hit.jobId || '', note: 'Reused your earlier read of this website. Nothing was crawled again.' }, notice: 'Reused your earlier read of this website. Use "Read again" to refresh it.', phase: 'completed' });
          return;
        }
      }
      const ctl = new AbortController(); abort = ctl;
      activeJob = resumeJob;
      const previousRevision = cached?.revision || 0;
      const build = (raw, extra = {}) => normalizeDiscovery(raw, { websiteUrl: site.url, scope, previousRevision, ...extra });
      // A read that did not finish never claims to be complete: what it found is kept and labelled with the scope it can honestly claim.
      const keepPartial = (raw, id, why) => {
        const found = Array.isArray(raw?.result?.discoveredAssets) ? raw.result.discoveredAssets : Array.isArray(raw?.partialAssets) ? raw.partialAssets : [];
        const label = (what) => `${why} ${what} It is not the full ${modeLabel(scope)} read.`;
        if (found.length) {
          setShown(normalizeDiscovery({ ...raw, discoveredAssets: found }, { websiteUrl: site.url, scope: 'quick', jobId: id }));
          gotPartial = true; set({ result: { kind: 'partial', scope: 'quick', requested: scope, fromCache: false, jobId: id, note: label('Showing what was found so far (Quick, partial).') } }); return true;
        }
        if (lower) { gotPartial = true; setShown({ ...lower }); set({ result: { kind: 'partial', scope: lower.scope, requested: scope, fromCache: false, jobId: id, note: label(`Showing your ${modeLabel(lower.scope)} read.`) } }); return true; }
        if (latest) { gotPartial = true; set({ result: { kind: 'partial', scope: 'quick', requested: scope, fromCache: false, jobId: id, note: label('Showing what was found so far (Quick, partial).') } }); return true; }
        return false;
      };
      try {
        let id = resumeJob;
        if (!resumeJob) {
          set({ phase: 'starting' });
          const res = await doFetch('/api/personalization/discover-assets', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(discoveryRequestBody(site.url, scope)), credentials: 'same-origin', signal: ctl.signal,
          });
          if (stale()) return;
          if (!res.ok) { const body = await readJson(res); if (stale()) return; throw new Error(friendly(res.status, body)); }
          const data = await readJson(res);
          if (stale()) return;
          id = typeof data?.jobId === 'string' ? data.jobId : '';
          const st = typeof data?.status === 'string' ? data.status : res.status === 202 ? 'processing' : 'complete';
          const first = build(data, { jobId: id });
          const pending = !!id && (st === 'processing' || st === 'pending' || !!data?.browserQueued);
          set({ jobId: id });
          if (!pending) {
            activeJob = ''; release();
            const fromCache = data?.cached === true;
            cache.set(key, first); setShown(first);
            set({ result: { kind: 'complete', scope, requested: scope, fromCache, jobId: id, note: fromCache ? 'The server had a recent copy of this read, so nothing was crawled again.' : '' }, ...(fromCache ? { notice: 'The server had a recent copy of this read, so nothing was crawled again.' } : {}), phase: 'completed' });
            void recovery.settleRecovery(owner); return;
          }
          activeJob = id;
          void recovery.saveRecovery(owner, { website: site.url, mode: scope, jobId: id, startedAt: new Date().toISOString() });
          if (first.assets.length) { setShown(first); set({ phase: 'partial' }); } else set({ phase: 'discovering' });
        } else set({ phase: 'discovering' });

        for (let i = 0; i < maxPolls; i += 1) {
          await wait(pollMs, ctl.signal);
          if (stale()) return;
          const sres = await doFetch(`/api/personalization/discover-assets/status?jobId=${encodeURIComponent(id)}`, { credentials: 'same-origin', signal: ctl.signal });
          if (stale()) return;
          if (!sres.ok) { const body = await readJson(sres); if (stale()) return; throw new Error(friendly(sres.status, body)); }
          const sdata = await readJson(sres);
          if (stale()) return;
          const js = typeof sdata?.status === 'string' ? sdata.status : 'unknown';
          const pr = progressOf(sdata);
          set({ restarting: js !== 'complete' && js !== 'error' && sdata?.restarting === true, progress: { ...state.progress, pagesDone: pr.pagesDone ?? state.progress.pagesDone, assets: pr.assets ?? state.progress.assets, sharedCrawl: pr.sharedCrawl || state.progress.sharedCrawl } });
          if (js === 'complete') {
            activeJob = ''; release();
            const fin = build(sdata, { jobId: id }); cache.set(key, fin);
            setShown(fin);
            set({ result: { kind: 'complete', scope, requested: scope, fromCache: false, jobId: id, note: '' }, phase: 'completed' });
            void recovery.settleRecovery(owner); return;
          }
          if (js === 'error') {
            activeJob = ''; release();
            void recovery.settleRecovery(owner);
            if (isCancelledJob(sdata)) {   // stopped from somewhere else (another tab): show what it found, as stopped
              keepPartial(sdata, id, 'This read was stopped.'); set({ notice: 'This read was stopped from another window.', phase: 'canceled' }); return;
            }
            const kept = keepPartial(sdata, id, 'The read could not finish.');
            set({ error: kept ? 'The read could not finish. What was found so far is kept, but it is not complete.' : failureMessage(sdata), phase: 'failed' }); return;
          }
          if (Array.isArray(sdata?.partialAssets) && sdata.partialAssets.length) { setShown(build({ ...sdata, discoveredAssets: sdata.partialAssets }, { jobId: id })); set({ phase: 'partial' }); }
        }
        // Too slow: stop it on the server too, so it does not keep running unseen, and keep what was found.
        const slow = activeJob; activeJob = ''; release();
        if (slow) void askServerToCancel(slow);
        void recovery.settleRecovery(owner);
        keepPartial({}, id, 'Reading the website took too long, so it was stopped.');
        throw new Error('Reading the website is taking too long. Try again in a moment.');
      } catch (err) {
        if (stale() || err?.name === 'AbortError') return;
        activeJob = ''; release();
        set({ error: err instanceof Error ? err.message : 'We could not read that website.' });
        if (!gotPartial && lower) { setShown({ ...lower }); set({ result: { kind: 'partial', scope: lower.scope, requested: scope, fromCache: false, jobId: '', note: `The ${modeLabel(scope)} read failed. Showing your ${modeLabel(lower.scope)} read. It is not the full ${modeLabel(scope)} read.` } }); }
        else if (!gotPartial && latest) set({ result: { kind: 'partial', scope: 'quick', requested: scope, fromCache: false, jobId: '', note: `The ${modeLabel(scope)} read failed. This is only what was found before it stopped.` } });
        set({ phase: 'failed' });
      }
    })();
    return entry.promise;
  }

  const start = (website, scope = 'quick') => execute(website, scope, false);
  /** Read again, skipping the cache. Works from the last read of this session or, after a reload, from a saved profile's own address. */
  const refresh = (saved) => {
    const site = saved?.website || last?.website;
    if (!site) return Promise.resolve();
    const scope = SCOPE_ORDER.includes(saved?.scope || '') ? saved.scope : last?.scope;
    return execute(site, scope || 'quick', true);
  };
  /** Try the last read again (after a failure or a stop), skipping the cache. */
  const retry = () => (last ? execute(last.website, last.scope, true) : Promise.resolve());

  /** Keep the owner's unsaved edits of the reviewed profile so a reload does not lose them (IndexedDB, this user only). Debounced. */
  const remember = (p) => {
    if (!owner || !p) return;
    if (draftTimer) clearTimeout(draftTimer);
    const who = owner;
    draftTimer = setTimeout(() => { void recovery.saveRecovery(who, { website: p.website || last?.website || '', mode: p.scope || last?.scope || 'quick', draft: p }); }, 400);
  };
  /** Forget the recovery record (the profile was saved to a page, or the owner chose to start over). */
  const forget = () => { if (draftTimer) clearTimeout(draftTimer); set({ recovered: null }); void recovery.clearRecovery(owner); };
  /** Continue a read that was running when the page closed: the server job decides what it is now. */
  const resume = () => {
    const r = state.recovered; set({ recovered: null });
    if (!r) return Promise.resolve();
    const scope = SCOPE_ORDER.includes(r.mode) ? r.mode : 'quick';
    if (r.draft) { setShown(r.draft); last = { website: r.website, scope }; }
    if (r.jobId) return execute(r.website, scope, true, r.jobId);
    if (r.draft) set({ result: { kind: 'complete', scope: r.draft.scope || scope, requested: scope, fromCache: false, jobId: r.draft.jobId || '', note: 'Restored your unsaved edits.' }, phase: 'completed', notice: 'Restored your unsaved edits.' });
    return Promise.resolve();
  };
  /** The owner changed the reviewed profile (approve, edit, remove...): it replaces the one on screen and is kept for recovery. */
  const update = (next) => { setShown(next); remember(next); };
  const destroy = () => { destroyed = true; abort?.abort(); abort = null; seq += 1; current = makeRequestToken('', seq); running = null; if (draftTimer) clearTimeout(draftTimer); listeners.clear(); };

  if (owner) void recovery.loadRecovery(owner).then((r) => { if (!destroyed && r && (r.jobId || r.draft)) set({ recovered: r }); });

  return {
    getState: () => state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    isBusy: () => ACTIVE_PHASES.includes(state.phase),
    start, cancel, retry, refresh, update, remember, forget, resume, setOwner, destroy,
  };
}
