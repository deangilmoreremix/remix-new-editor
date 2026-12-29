// src/lib/outreach/research/approvalContract.js
//
// THE SHARED CONTRACT of the one research-approval store (decided in the unify-approval-stores change).
// This file is kept identical (apart from this first line) in remix-new-editor (src/lib/outreach/research/approvalContract.js).
//
// ONE store: outreach_research_profiles (public business profile + sources) and outreach_research_approvals (one row per prospect of a
// campaign, plus the account's approved business facts). Both apps read and write ONLY these two tables. The older pair
// (outreach_prospect_reviews, outreach_business_profiles) is READ as a fallback and is never written; a one-time idempotent copy
// (supabase/migrations/20261229090000_unify_outreach_approval_stores.sql) moves existing rows across.
//
// Row ids come from the same functions here and in that SQL file (sha-256, hex), so a copied row and a row written by the app are the SAME row.
//   outreach_research_approvals.campaign_id  = the campaign key if it already matches ^[A-Za-z0-9_-]{4,64}$ (and is not BUSINESS_CAMPAIGN), else 'c' + first 40 hex of sha256(key)
//   outreach_research_approvals.contact_id   = 'h' + sha256(contactKey)                 (a prospect's review)
//                                              'b' + sha256(businessKey)                (an approved business, under campaign_id = BUSINESS_CAMPAIGN)
//   record                                   = the prospect's research record (remix-new-editor's shape) PLUS, side by side, the key this app owns:
//       record.approvalReview   { v, contactKey, businessKey, rev, profileRevision, items, updatedAt }   written by Video Outreach (OHB)
//       record.businessApproval { v, businessKey, domain, name, addressKey, rev, profileRevision, facts, seenIn }   written by OHB
//   A writer changes only the key it owns and keeps every other key of the record, so neither app erases the other's data.
//   A row without record.status is not a research record: remix-new-editor ignores it (it never shows as a prospect).
//   Every update advances outreach_research_approvals.revision by exactly one (database trigger), so a write names the revision it read.
export const CONTRACT_VERSION = 1;
export const TABLES = Object.freeze({ approvals: 'outreach_research_approvals', profiles: 'outreach_research_profiles' });
export const LEGACY_TABLES = Object.freeze({ reviews: 'outreach_prospect_reviews', businesses: 'outreach_business_profiles' });
export const BUSINESS_CAMPAIGN = 'ohb_business';
export const REVIEW_KEY = 'approvalReview';
export const BUSINESS_KEY = 'businessApproval';
const CAMPAIGN_OK = /^[A-Za-z0-9_-]{4,64}$/;

/** sha-256 of the UTF-8 text, as lowercase hex. */
export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  const buf = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const contactRowId = async (contactKey) => `h${await sha256Hex(contactKey)}`;
export const businessRowId = async (businessKey) => `b${await sha256Hex(businessKey)}`;
export async function campaignRowId(campaignKey) {
  const k = String(campaignKey ?? '');
  return CAMPAIGN_OK.test(k) && k !== BUSINESS_CAMPAIGN ? k : `c${(await sha256Hex(k)).slice(0, 40)}`;
}

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

/** The OHB review record stored in a row's `record`, or null when the row carries none. */
export function readReview(record) {
  const r = obj(obj(record)?.[REVIEW_KEY]); if (!r || !r.contactKey) return null;
  return { contactKey: String(r.contactKey), businessKey: String(r.businessKey || ''), rev: Number(r.rev) || 0, updatedAt: String(r.updatedAt || ''), items: obj(r.items) || {} };
}
/** The OHB approved-business record stored in a row's `record`, or null. */
export function readBusiness(record) {
  const b = obj(obj(record)?.[BUSINESS_KEY]); if (!b || !b.businessKey) return null;
  return { businessKey: String(b.businessKey), domain: String(b.domain || ''), name: String(b.name || ''), addressKey: String(b.addressKey || ''), rev: Number(b.rev) || 0, profileRevision: String(b.profileRevision || ''), facts: obj(b.facts) || {}, seenIn: Array.isArray(b.seenIn) ? b.seenIn : [], updatedAt: String(b.updatedAt || '') };
}
export const reviewPayload = (r, now) => ({ v: CONTRACT_VERSION, contactKey: r.contactKey, businessKey: r.businessKey || '', rev: r.rev, profileRevision: '', items: r.items || {}, updatedAt: r.updatedAt || now });
export const businessPayload = (b, now) => ({ v: CONTRACT_VERSION, businessKey: b.businessKey, domain: b.domain || '', name: String(b.name || '').slice(0, 200), addressKey: b.addressKey || '', rev: b.rev, profileRevision: b.profileRevision || '', facts: b.facts || {}, seenIn: (b.seenIn || []).slice(-20), updatedAt: b.updatedAt || now });
