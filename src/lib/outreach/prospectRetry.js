// src/lib/outreach/prospectRetry.js
//
// Try one prospect again (requirement 45), on its own. "Try the failed ones again" runs the whole campaign again, which
// reuses finished work but still remakes every thumbnail; a prospect whose website could not be captured, or whose lip-sync
// failed, only needs ITS part done again. This module decides what failed, what a retry would do and cost, and how the
// result is merged so every other prospect's link, thumbnail and state stay exactly as they were.
import { siteKey } from './draft.js';

const nameOf = (c) => [c?.firstName, c?.lastName].filter(Boolean).join(' ') || c?.email || 'Prospect';

/**
 * Prospects that did not finish, one entry per prospect (a prospect with both problems is one entry).
 * A website error only counts while the campaign uses website backgrounds.
 * A greeting that could not be voiced (draft.voiceErrors, kept per prospect by the studio) counts too: that prospect hears the fallback greeting.
 * @returns {{ contactId:string, name:string, kinds:('site'|'voice'|'lipsync')[], reasons:string[] }[]}
 */
export function failedProspects(draft) {
  const byId = new Map();
  const add = (contactId, name, kind, reason) => {
    const id = String(contactId);
    const e = byId.get(id) || { contactId: id, name, kinds: [], reasons: [] };
    if (!e.kinds.includes(kind)) e.kinds.push(kind);
    e.reasons.push(String(reason));
    byId.set(id, e);
  };
  if (draft?.background?.mode === 'website') {
    for (const c of draft.contacts || []) {
      const k = c.website ? siteKey(c.website) : '';
      const err = k && draft.siteErrors?.[k];
      if (err) add(c.id, nameOf(c), 'site', err);
    }
  }
  const people = new Map((draft?.contacts || []).map((c) => [String(c.id), c]));
  for (const [cid, err] of Object.entries(draft?.voiceErrors || {})) {
    if (err && people.has(cid)) add(cid, nameOf(people.get(cid)), 'voice', err);
  }
  for (const l of draft?.campaign?.links || []) {
    if (l?.lipsyncError) add(l.contactId, l.name || 'Prospect', 'lipsync', l.lipsyncError);
  }
  return [...byId.values()];
}

/**
 * What trying this prospect again would do.
 * @returns {null | { contactId:string, name:string, kinds:string[], sites:string[], voice:boolean, lipsync:boolean, only:string[] }}
 *   null when the prospect has nothing to retry. `sites` are the website addresses (siteKey form) to capture again;
 *   `lipsync` is true only while lip-sync is switched on for the campaign.
 */
export function retryPlan(draft, contactId) {
  const id = String(contactId);
  const failed = failedProspects(draft).find((f) => f.contactId === id);
  if (!failed) return null;
  const c = (draft.contacts || []).find((x) => String(x.id) === id);
  const sites = failed.kinds.includes('site') && c?.website ? [siteKey(c.website)] : [];
  const voice = failed.kinds.includes('voice');
  // A greeting that failed to voice never reached lip-sync, so making the voice again also makes the lip-sync that depends on it (paid, asked first).
  const lipsync = (failed.kinds.includes('lipsync') || voice) && !!draft.voice?.lipsync;
  if (!sites.length && !lipsync && !voice) return null;
  return { contactId: id, name: failed.name, kinds: failed.kinds, sites, voice, lipsync, only: [id] };
}

/**
 * Generate one prospect again even though nothing failed (their details, script or look changed). Everything already made is reused
 * through the same caches as any other run, so this costs only what is genuinely new; the thumbnail is remade and the campaign is
 * published again with every other prospect's greeting unchanged. null when the prospect is not in the campaign.
 */
export function regeneratePlan(draft, contactId) {
  const id = String(contactId);
  const c = (draft?.contacts || []).find((x) => String(x.id) === id);
  if (!c) return null;
  const personal = draft?.kind !== 'same';
  return { contactId: id, name: nameOf(c), kinds: ['regenerate'], sites: c.website ? [siteKey(c.website)] : [], voice: personal, lipsync: personal && !!draft?.voice?.lipsync, only: [id] };
}

/**
 * The campaign's links after trying `onlyIds` again. Everyone else keeps the link they had, untouched (their thumbnail, lip-sync
 * result, follow-up mark and landing link); the retried prospect takes the freshly built link, keeping its old thumbnail until a
 * new one is made. A contact added since the campaign was made has no old link, so the fresh one is used.
 */
export function mergeRetriedLinks(oldLinks, freshLinks, onlyIds) {
  const only = new Set((onlyIds || []).map(String));
  const old = new Map((Array.isArray(oldLinks) ? oldLinks : []).map((l) => [String(l.contactId), l]));
  return (Array.isArray(freshLinks) ? freshLinks : []).map((f) => {
    const o = old.get(String(f.contactId));
    if (!o) return f;
    if (!only.has(String(f.contactId))) return o;
    return { ...(o.thumbnailUrl ? { thumbnailUrl: o.thumbnailUrl } : {}), ...(o.stillUrl ? { stillUrl: o.stillUrl } : {}), ...f };
  });
}

/**
 * The plain-words message that asks before anything paid runs: null when the retry is free (a website capture costs nothing, and
 * a greeting that is already voiced is reused).
 * @param {{ lipsync:boolean, name:string }} plan
 * @param {{ voiceCached:boolean }} state  whether this prospect's greeting is already voiced (then no speech request is made)
 */
export function retryCostMessage(plan, { voiceCached = true, lipsyncCached = false, localVoice = false, verb = 'Try' } = {}) {
  const speech = !voiceCached && !localVoice;
  const sync = !!plan?.lipsync && !lipsyncCached;
  if (!plan || (!sync && !speech)) return null;
  const parts = [];
  if (speech) parts.push('one paid speech request on your MuAPI key for the greeting');
  if (sync) parts.push('one paid lip-sync video request (about $0.05)');
  return `${verb} ${plan.name} again? This makes ${parts.join(' and ')}. Nobody else is charged or changed. Continue?`;
}
