// src/lib/outreach/research/review.js
//
// A campaign-wide review of the research: which prospects are ready for the chosen script, which need something, which failed, and a list of the
// exceptions to download and work through. It only reads the records; it approves nothing, changes nothing and sends nothing.
import { readiness } from './personalize.js';
import { needsResearchAgain } from './state.js';

const STATES = ['ready', 'needs', 'blocked', 'not-started'];
const nameOf = (c) => [c?.firstName, c?.lastName].filter(Boolean).join(' ').trim() || String(c?.email || c?.company || c?.id || '');

/**
 * @returns {{ rows: {id:string,name:string,company:string,website:string,state:string,reasons:string[],page:string}[], counts: Record<string,number> }}
 */
export function campaignReview(contacts, research, template, { now = Date.now(), needsBackground = false, prospectPages = {}, profileOf = null } = {}) {
  const rows = []; const counts = { ready: 0, needs: 0, blocked: 0, 'not-started': 0 };
  for (const c of contacts || []) {
    const rec = research?.[String(c.id)];
    const pg = prospectPages?.[String(c.id)];
    const base = { id: String(c.id), name: nameOf(c), company: String(c.company || ''), website: String(c.website || ''), page: pg ? (pg.published ? 'live' : 'draft') : 'none' };
    let state; let reasons = [];
    if (!rec) { state = 'not-started'; reasons = ['Not researched yet']; }
    else if (rec.status === 'failed' || rec.status === 'blocked') { state = 'blocked'; reasons = [String(rec.error || (rec.status === 'blocked' ? 'This prospect cannot be researched' : 'The research failed'))]; }
    else if (typeof profileOf === 'function' && needsResearchAgain(rec, profileOf(String(c.id)))) { state = 'needs'; reasons = ['Needs research again: the saved copy of this business is no longer on this device']; }
    else {
      const r = readiness(template, c, rec, { now, needsBackground });
      state = r.complete ? 'ready' : 'needs';
      reasons = r.missing.map((m) => `${m.field}: ${m.why}`);
    }
    counts[state] += 1; rows.push({ ...base, state, reasons });
  }
  return { rows, counts };
}

// A cell that starts with = + - @ would run as a formula in a spreadsheet: it is made plain text.
export const csvCell = (v) => { let t = String(v ?? '').replace(/\r?\n/g, ' '); if (/^[=+\-@\t]/.test(t)) t = `'${t}`; return /[",]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

/** The prospects that are not ready, as CSV text: what to fix for each. */
export function exceptionsCsv(rows) {
  const head = ['Name', 'Company', 'Website', 'State', 'What is missing', 'Page'];
  const label = { needs: 'Missing something', blocked: 'Failed or blocked', 'not-started': 'Not researched' };
  const body = (rows || []).filter((r) => r.state !== 'ready').map((r) => [r.name, r.company, r.website, label[r.state] || r.state, r.reasons.join('; '), r.page].map(csvCell).join(','));
  return [head.join(','), ...body].join('\r\n') + '\r\n';
}

export { STATES };
