// Contact data quality report: email syntax, role addresses, disposable-domain heuristic, duplicates.
// Syntax uses validator.js. Checks are heuristics on the text of the address only: a well-formed
// address is not proof that mail reaches anyone, and the disposable list is small on purpose.
import isEmail from 'validator/lib/isEmail';

export type ContactRow = { email?: string; firstName?: string; lastName?: string; company?: string; [k: string]: unknown }
export type QualityIssue = { type: 'missing-email' | 'invalid-syntax' | 'role-address' | 'disposable-domain' | 'duplicate'; index: number; email: string; message: string }
export type QualityReport = {
  total: number
  counts: Record<QualityIssue['type'], number>
  issues: QualityIssue[]
  cleanCount: number
  /** 0-100 share of rows with no issue. */
  score: number
  note: string
}

export const ROLE_LOCAL_PARTS = new Set([
  'admin', 'administrator', 'info', 'contact', 'sales', 'support', 'help', 'hello', 'office', 'team', 'billing', 'accounts',
  'accounting', 'marketing', 'hr', 'jobs', 'careers', 'press', 'media', 'enquiries', 'inquiries', 'service', 'webmaster',
  'postmaster', 'abuse', 'noreply', 'no-reply', 'donotreply', 'mail', 'general', 'reception', 'orders',
]);

// A short, bundled sample of well-known throwaway-mail domains. It will miss many: it is a heuristic.
export const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com', '10minutemail.com', 'guerrillamail.com', 'guerrillamail.net', 'tempmail.com', 'temp-mail.org', 'throwawaymail.com',
  'yopmail.com', 'trashmail.com', 'getnada.com', 'sharklasers.com', 'maildrop.cc', 'dispostable.com', 'fakeinbox.com',
  'mintemail.com', 'mailnesia.com', 'tempinbox.com', 'emailondeck.com', 'spamgourmet.com', 'moakt.com', 'mohmal.com', 'burnermail.io',
]);

const domainOf = (e: string) => e.slice(e.lastIndexOf('@') + 1).toLowerCase();

export function auditContactData(contacts: ContactRow[]): QualityReport {
  const list = Array.isArray(contacts) ? contacts : [];
  const issues: QualityIssue[] = [];
  const seen = new Map<string, number>();
  const bad = new Set<number>();
  const add = (type: QualityIssue['type'], index: number, email: string, message: string) => { issues.push({ type, index, email, message }); bad.add(index); };
  list.forEach((c, i) => {
    const email = String(c?.email ?? '').trim();
    if (!email) return add('missing-email', i, '', 'No email address.');
    if (!isEmail(email, { allow_utf8_local_part: false, require_tld: true })) return add('invalid-syntax', i, email, 'The address is not valid email syntax.');
    const key = email.toLowerCase();
    const local = key.slice(0, key.lastIndexOf('@')).split('+')[0];
    if (ROLE_LOCAL_PARTS.has(local)) add('role-address', i, email, 'A shared role address (reaches a team, not a person): lower response and higher complaint risk.');
    if (DISPOSABLE_DOMAINS.has(domainOf(key))) add('disposable-domain', i, email, 'The domain is a known throwaway-mail service.');
    if (seen.has(key)) add('duplicate', i, email, `Duplicate of row ${seen.get(key)! + 1}.`);
    else seen.set(key, i);
  });
  const counts = { 'missing-email': 0, 'invalid-syntax': 0, 'role-address': 0, 'disposable-domain': 0, duplicate: 0 } as QualityReport['counts'];
  issues.forEach((x) => { counts[x.type] += 1; });
  const total = list.length;
  const cleanCount = total - bad.size;
  return {
    total, counts, issues, cleanCount,
    score: total ? Math.round((cleanCount / total) * 100) : 0,
    note: 'Syntax and pattern checks only. A clean row is not proof the mailbox exists or will receive mail.',
  };
}
