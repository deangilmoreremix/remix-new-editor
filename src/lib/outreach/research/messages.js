// apps/video-outreach/src/lib/outreach/research/messages.js
//
// Introductions and a preview of every prospect's message, built from what you approved. Nothing here sends anything or changes your email by itself.
// A line that needs a detail that is missing for a prospect (no city, no industry, ...) is left OUT for that prospect, never filled with a guess.
import { contactValues, tokensIn } from '../draft.js';
import { emailFor } from '../email.js';

/** A short, reviewed introduction email. `{{link}}` is the prospect's own video link. */
export const INTRO_EMAIL = Object.freeze({
  id: 'intro',
  label: 'Introduction',
  subject: 'A quick video for {{company}}',
  body: 'Hi {{firstName}},\n\nI recorded a short video for {{company}}.\n\nI work with {{industry}} businesses in {{city}}.\n\n{{link}}\n\nThanks!',
});

/** Drop each line whose {{details}} are missing for this prospect ({{link}} is always kept). Keeps blank lines between paragraphs tidy. */
export function leaveOutUnknown(body, values) {
  const out = []; const dropped = [];
  for (const line of String(body || '').split(/\r?\n/)) {
    const missing = tokensIn(line).filter((k) => k !== 'link' && !String(values[k] ?? '').trim());
    if (missing.length) { if (line.trim()) dropped.push({ line: line.trim(), missing }); continue; }
    out.push(line);
  }
  return { text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(), dropped };
}

/**
 * One row per prospect: the subject and text they would get, which lines were left out and why, and whether they can be sent to at all
 * (an email address and a link). `linkFor(contact)` gives their link, or '' before the campaign is made.
 */
export function prepareDrafts({ draft, linkFor = () => '', template = null }) {
  const t = template || draft.email || INTRO_EMAIL;
  return (draft.contacts || []).map((c) => {
    const values = contactValues(c);
    const { text, dropped } = leaveOutUnknown(t.body, values);
    const link = linkFor(c) || '';
    const mail = emailFor({ email: { ...(draft.email || {}), subject: t.subject, body: text }, fallbacks: draft.fallbacks || {}, contact: c, link });
    const problems = [];
    if (!String(c.email || '').trim()) problems.push('no email address');
    if (!link) problems.push('no link yet');
    return { contactId: String(c.id), name: [c.firstName, c.lastName].filter(Boolean).join(' ') || c.company || c.email || '(no name)', to: mail.to, subject: mail.subject, text: mail.text, dropped, problems, ready: problems.length === 0 };
  });
}

export const draftCounts = (rows) => ({ total: rows.length, ready: rows.filter((r) => r.ready).length, withLeftOut: rows.filter((r) => r.dropped.length).length, blocked: rows.filter((r) => !r.ready).length });
