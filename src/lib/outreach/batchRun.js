// src/lib/outreach/batchRun.js
//
// Batch reliability (VO-10 A), pure logic. Decides WHO a generation covers, keeps a small run record (prospect ids, step states and
// short messages only: never media, audio or links) so every prospect has a progress row, a closed tab can offer "Resume", and one
// prospect can be tried again or regenerated without touching the others. It generates, publishes and sends nothing itself: the
// studio's own steps report into it.
//
//   generationScope({ contacts, review, only })   approved-only rule: who is generated, who is skipped and why (never zero)
//   newBatch / restartItems / setStep / setState  the run record
//   rowState / rowText / batchCounts / pendingIds / isResumable / interrupted   what the progress rows and the Resume banner show
//   saveBatch / loadBatch / clearBatch            browser storage, per owner and campaign (same pattern as bulkCampaign.saveRun)
//   voiceEach                                     voice greetings one prospect at a time: a failure is that prospect's, not the run's

// RNE has no bulkCampaign.js; the same 500-prospect cap lives in draft.js as MAX_CONTACTS.
import { MAX_CONTACTS as HARD_MAX } from './draft.js';

export const STEP_KEYS = Object.freeze(['site', 'voice', 'lipsync', 'thumb']);
const STEP_LABEL = Object.freeze({ site: 'Capturing background', voice: 'Voicing greeting', lipsync: 'Lip-syncing', thumb: 'Making thumbnail' });
// A step is finished when it is one of these ('na' = this campaign does not do that step; 'cached' = reused, nothing new was made).
const FINISHED = new Set(['done', 'cached', 'na']);
const clip = (v, n = 160) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// ---------------------------------------------------------------------------------------------------------------
// 1. who is generated

const REASON = Object.freeze({
  changed: 'Changed since you approved it: review it again',
  'needs-asset': 'Flagged as needing an asset',
  failed: 'Failed: try it again first',
  ready: 'Ready, not approved yet',
  missing: 'Not approved yet',
});

/**
 * The generation scope. The rule, in one place:
 *  - `only` (an array of ids): exactly those prospects (try one again, regenerate one). Everyone else keeps what they have.
 *  - `only` null: everyone.
 *  - otherwise, when the campaign has been reviewed and at least one prospect is approved: only the approved prospects. The others are
 *    skipped, each with its reason, and keep the link they had.
 *  - otherwise (nothing approved, or no review yet): everyone, with a note saying why. A scope is never empty by itself.
 * @param {{ contacts: object[], review?: {rows:object[]}|null, only?: string[]|null|undefined }} o
 * @returns {{ mode:'all'|'approved'|'only', ids:string[], skipped:{id:string,reason:string}[], note:string }}
 */
export function generationScope({ contacts = [], review = null, only } = {}) {
  const all = (contacts || []).map((c) => String(c.id));
  const known = new Set(all);
  if (Array.isArray(only)) {
    const ids = [...new Set(only.map(String))].filter((id) => known.has(id));
    const keep = new Set(ids);
    return { mode: 'only', ids, skipped: all.filter((id) => !keep.has(id)).map((id) => ({ id, reason: 'Not part of this run: kept as it was' })), note: '' };
  }
  const rows = Array.isArray(review?.rows) ? review.rows : [];
  const approved = rows.filter((r) => r.status === 'approved' && known.has(String(r.id)));
  if (only === null || !rows.length || !approved.length) {
    return {
      mode: 'all', ids: all, skipped: [],
      note: only === null ? '' : !rows.length ? 'Nothing is reviewed yet, so every prospect is generated. Once some are approved in the review, the next generation covers only those.' : 'No prospect is approved yet, so every prospect is generated. Approve prospects in the review below and the next generation covers only those.',
    };
  }
  const keep = new Set(approved.map((r) => String(r.id)));
  const skipped = rows.filter((r) => !keep.has(String(r.id))).map((r) => ({ id: String(r.id), reason: REASON[r.status] || REASON.missing }));
  return {
    mode: 'approved', ids: approved.map((r) => String(r.id)), skipped,
    note: `Generating the ${approved.length} approved prospect${approved.length === 1 ? '' : 's'}; ${skipped.length} skipped (${summarizeReasons(skipped)}). Skipped prospects keep the link they had and are not voiced, lip-synced or given a new thumbnail.`,
  };
}

/** "3 not approved yet, 1 changed since you approved it: review it again" */
export function summarizeReasons(skipped) {
  const by = new Map();
  for (const s of skipped || []) by.set(s.reason, (by.get(s.reason) || 0) + 1);
  return [...by].map(([r, n]) => `${n} ${r.charAt(0).toLowerCase()}${r.slice(1)}`).join(', ');
}

// ---------------------------------------------------------------------------------------------------------------
// 2. the run record (JSON-serialisable; ids and statuses only)

/**
 * @param {{ id:string, campaignId?:string, scope:{mode:string,ids:string[],skipped:{id:string,reason:string}[]}, contacts:object[], flags?:{site?:boolean,voice?:boolean,lipsync?:boolean}, now?:number }} o
 */
export function newBatch({ id, campaignId = '', scope, contacts, flags = {}, now = Date.now() }) {
  const inScope = new Set(scope.ids);
  const why = new Map((scope.skipped || []).map((s) => [s.id, s.reason]));
  const items = (contacts || []).slice(0, HARD_MAX).map((c) => {
    const cid = String(c.id);
    return inScope.has(cid) ? freshItem(cid, flags) : { id: cid, skipped: clip(why.get(cid) || 'Skipped', 120), steps: {}, error: '' };
  });
  return { v: 1, id: String(id), campaignId: String(campaignId), mode: scope.mode, state: 'running', published: false, resumed: false, flags: { site: !!flags.site, voice: !!flags.voice, lipsync: !!flags.lipsync }, targets: [...scope.ids], startedAt: now, updatedAt: now, items };
}

const freshItem = (id, flags) => ({
  id, skipped: '', error: '',
  steps: { site: flags.site ? 'wait' : 'na', voice: flags.voice ? 'wait' : 'na', lipsync: flags.lipsync ? 'wait' : 'na', thumb: 'wait' },
});

/**
 * Try these prospects again inside the existing record: their rows start over, every other row keeps its state (so the list still
 * shows what the earlier run did for everyone else).
 */
export function restartItems(batch, ids, flags = {}, now = Date.now()) {
  const target = new Set((ids || []).map(String));
  return { ...batch, state: 'running', published: false, resumed: false, mode: 'only', targets: [...target], updatedAt: now, flags: { site: !!flags.site, voice: !!flags.voice, lipsync: !!flags.lipsync }, items: batch.items.map((i) => (target.has(i.id) ? freshItem(i.id, flags) : i)) };
}

/** Set one step of one prospect. On a resumed run a step that already finished is left as it was. */
export function setStep(batch, id, step, status, error = '') {
  if (!batch || !STEP_KEYS.includes(step)) return batch;
  const key = String(id);
  let changed = false;
  const items = batch.items.map((i) => {
    if (i.id !== key || i.skipped) return i;
    const cur = i.steps[step];
    if (cur === 'na' || cur === status) return i;
    if (batch.resumed && FINISHED.has(cur) && status !== 'failed') return i;
    changed = true;
    return { ...i, steps: { ...i.steps, [step]: status }, error: status === 'failed' ? clip(error || 'Failed') : (status === 'work' || status === 'wait' ? '' : i.error) };
  });
  return changed ? { ...batch, items, updatedAt: Date.now() } : batch;
}

export const setState = (batch, state, extra = {}) => (batch ? { ...batch, ...extra, state, updatedAt: Date.now() } : batch);

/** 'skipped' | 'failed' | 'working' | 'waiting' | 'cached' (everything reused, nothing new made) | 'ready' */
export function rowState(item) {
  if (item.skipped) return 'skipped';
  const s = Object.values(item.steps || {});
  if (s.includes('failed')) return 'failed';
  if (s.includes('work')) return 'working';
  if (!s.every((x) => FINISHED.has(x))) return 'waiting';
  return s.includes('done') ? 'ready' : 'cached';
}

/** The words on a prospect's row. */
export function rowText(item) {
  const st = rowState(item);
  if (st === 'skipped') return `Skipped: ${item.skipped}`;
  if (st === 'failed') { const k = STEP_KEYS.find((x) => item.steps[x] === 'failed'); return `Failed (${(STEP_LABEL[k] || 'step').toLowerCase()}): ${item.error || 'something went wrong'}`; }
  if (st === 'working') return `${STEP_LABEL[STEP_KEYS.find((x) => item.steps[x] === 'work')]}\u2026`;
  if (st === 'waiting') return 'Waiting';
  return st === 'cached' ? 'Ready (everything reused, nothing new made)' : 'Ready';
}

export function batchCounts(batch) {
  const c = { total: 0, ready: 0, cached: 0, failed: 0, working: 0, waiting: 0, skipped: 0 };
  for (const i of batch?.items || []) { c.total += 1; c[rowState(i)] += 1; }
  return c;
}

/** Prospects in this run that are not finished (failed ones included: a resume tries them again). */
export const pendingIds = (batch) => (batch?.items || []).filter((i) => inRun(batch, i) && !Object.values(i.steps).every((s) => FINISHED.has(s))).map((i) => i.id);
// The rows of earlier runs stay on screen; only the CURRENT run's targets (batch.targets) are ever resumed.
const inRun = (batch, i) => !i.skipped && (!Array.isArray(batch.targets) || batch.targets.includes(i.id));
/** Ids of the current run (what a Resume covers). */
export const scopeIds = (batch) => (batch?.items || []).filter((i) => inRun(batch, i)).map((i) => i.id);

/** A saved record is offered "Resume" when it was paused, or was still running when the tab closed, and work is left. */
export const isResumable = (batch) => !!batch && (batch.state === 'paused' || batch.state === 'running') && pendingIds(batch).length > 0;

/** A record loaded after a reload: whatever was running is paused (nothing is running any more) and anything mid-step goes back to waiting. */
export function interrupted(batch) {
  if (!batch) return batch;
  if (batch.state !== 'running') return batch;
  return { ...batch, state: 'paused', items: batch.items.map((i) => (i.skipped ? i : { ...i, steps: Object.fromEntries(Object.entries(i.steps).map(([k, v]) => [k, v === 'work' ? 'wait' : v])) })) };
}

// ---------------------------------------------------------------------------------------------------------------
// 3. storage (the signed-in owner's own key only; ids and statuses, a few KB for 500 prospects)

export const batchKey = (ownerId, campaignId) => `outreach-batch-run:${String(ownerId || 'local').slice(0, 80)}:${String(campaignId || 'draft').slice(0, 60)}`;
export const saveBatch = (storage, ownerId, batch) => { try { storage?.setItem(batchKey(ownerId, batch.campaignId), JSON.stringify(batch)); return true; } catch { return false; } };
export function loadBatch(storage, ownerId, campaignId) {
  try {
    const b = JSON.parse(storage?.getItem(batchKey(ownerId, campaignId)) || 'null');
    if (!b || b.v !== 1 || !Array.isArray(b.items) || b.items.length > HARD_MAX) return null;
    return b;
  } catch { return null; }
}
export const clearBatch = (storage, ownerId, campaignId) => { try { storage?.removeItem(batchKey(ownerId, campaignId)); } catch { /* blocked storage: nothing to clear */ } };

// ---------------------------------------------------------------------------------------------------------------
// 4. voicing one prospect at a time

/**
 * Voice each prospect on its own, so one prospect's failure is theirs only. The greeting generator is the studio's cached one
 * (voiceFromCache): a prospect whose line was voiced before costs nothing, and two prospects with the same line make one request.
 * @param {{ text:string, contacts:object[], generate:(line:string)=>Promise<{url:string,duration:number}>, voiceFor:Function, signal?:AbortSignal,
 *   before?:(profile:object)=>Promise<void>, onContact?:(e:{id:string,status:'work'|'done'|'failed',error?:string})=>void }} o
 * @returns {{ variants:object, skipped:object[], failed:{id:string,name:string,error:string}[] }}
 */
export async function voiceEach({ text, contacts, generate, voiceFor, signal, before, onContact }) {
  const variants = {}; const skipped = []; const failed = [];
  for (const profile of contacts) {
    await before?.(profile);
    if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
    const id = String(profile.id);
    onContact?.({ id, status: 'work' });
    try {
      const out = await voiceFor({ text, contacts: [profile], generate, signal });
      Object.assign(variants, out.variants); skipped.push(...out.skipped);
      onContact?.({ id, status: 'done' });
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
      const error = clip(err?.message || 'Could not make this voice');
      failed.push({ id, name: [profile.firstName, profile.lastName].filter(Boolean).join(' ') || profile.name || id, error });
      onContact?.({ id, status: 'failed', error });
    }
  }
  return { variants, skipped, failed };
}

// ---------------------------------------------------------------------------------------------------------------
// 5. a subset run never changes the prospects outside it

/**
 * The greetings a subset run publishes. The run's own prospects take what was just voiced; every other prospect keeps the greeting that was
 * published for them before (`previous`), whatever the current script or voice settings would now look up in the cache, so republishing one
 * prospect never changes or removes another prospect's greeting. Only a prospect with no published greeting on record uses a cache hit.
 * @returns {object} variants by contact id
 */
export function carryVariants({ contacts = [], onlyIds = null, variants = {}, previous = {} }) {
  if (!onlyIds) return variants;
  const out = { ...variants };
  for (const c of contacts) {
    const id = String(c.id);
    if (onlyIds.has(id)) continue;
    const p = previous?.[id]; // the published greeting wins over anything the cache holds now (an unpublished changed greeting must not slip in)
    if (p && typeof p.url === 'string' && p.url && !p.url.startsWith('blob:')) out[id] = p;
  }
  return out;
}

/** What to remember about the published greetings (urls, lengths and the spoken line: no audio). */
export const publishedVariantsOf = (variants) => Object.fromEntries(Object.entries(variants || {}).filter(([, v]) => v?.url && !String(v.url).startsWith('blob:')).map(([id, v]) => [id, { url: v.url, duration: v.duration, text: v.text || '', name: v.name || '' }]));

/**
 * Does running generateCampaign for this prospect make a paid speech request? True when their greeting would be voiced (not the free local
 * voice, not covered by their own recorded clip) and is not already saved. Independent of what failed before.
 */
export function needsSpeechRequest({ draft, contact, line, cached, clipFree = true }) {
  if (!contact || draft?.kind === 'same' || !clipFree || draft?.voice?.mode === 'local') return false;
  return !cached(draft, line);
}

/**
 * Records a prospect as finished only after the work it stands for is saved: ids are queued with add(), flush() saves first (persist) and then
 * records them, so a reload never finds a prospect "done" whose result was lost. flush runs by itself every `every` prospects.
 */
export function createDoneFlusher({ persist, record, every = 10 }) {
  let queue = [];
  // persist() returns false when nothing was saved (storage full, another tab editing): the items then stay queued.
  const flush = () => { if (!queue.length) return; if (persist() === false) return; const q = queue; queue = []; q.forEach(record); };
  return { add(item) { queue.push(item); if (queue.length >= every) flush(); }, flush, pending: () => queue.length };
}

/** The prospects of a run, from the full list (`ids` null = everyone). */
export const scopeContacts = (contacts, ids) => (ids ? (contacts || []).filter((c) => ids.has(String(c.id))) : contacts || []);

/**
 * A subset run on a campaign published before greetings were recorded (no `previous`) cannot restore another prospect's greeting that the
 * cache no longer holds. Names those prospects so the run can stop BEFORE anything is spent, rather than publish them with the fallback greeting.
 * @param {{ contacts:object[], onlyIds:Set<string>|null, previous?:object, links?:object[], cachedFor:(c:object)=>boolean }} o
 */
export function subsetNeedsSnapshot({ contacts = [], onlyIds = null, previous = {}, links = [], cachedFor }) {
  if (!onlyIds) return [];
  const voiced = new Set((links || []).filter((l) => l?.voiced).map((l) => String(l.contactId)));
  return contacts.filter((c) => { const id = String(c.id); return !onlyIds.has(id) && voiced.has(id) && !previous?.[id]?.url && !cachedFor(c); }).map((c) => String(c.id));
}

/** Did the composed thumbnail run explicitly fail for this prospect? (An old thumbnail kept as a fallback, or a quality-only warning, is not a failure.) */
export const composedFailed = (res, contactId) => (res?.problems || []).some((p) => String(p.contactId) === String(contactId) && (p.issues || []).some((x) => x.id === 'failed'));

/** Seconds of the shared lip-sync window, now versus when the campaign was published (0 or missing = unknown: not a change). */
export const windowChanged = (published, now) => Number(published) > 0 && Number(now) > 0 && Math.abs(Number(published) - Number(now)) > 1e-6;

/** Prospects outside a subset run whose published lip-sync clip would be missing from the republished campaign. */
export function droppedClips({ contacts = [], onlyIds = null, links = [], clips = {} }) {
  if (!onlyIds) return [];
  const had = new Set((links || []).filter((l) => l?.lipsynced).map((l) => String(l.contactId)));
  return contacts.map((c) => String(c.id)).filter((id) => !onlyIds.has(id) && had.has(id) && !clips?.[id]);
}
