// supabase/functions/outreach-alerts/logic.ts
//
// Delivery of one outreach_alert_queue row, without duplicates (tested by src/test/outreach-alerts-logic.test.js).
//
// - The row is claimed first (claim(id) -> pending|stale 'sending' becomes 'sending', and the claim returns the row's
//   current delivery state, which is what decides what still needs sending). Overlapping runs (the trigger's
//   call plus the 10-minute cron) cannot both send it: only the run whose claim succeeds goes on.
// - Email and Slack are recorded separately (email_sent_at / slack_sent_at). A retry after a Slack failure sends
//   only Slack, never the email again, and vice versa.
// - Resend gets an Idempotency-Key per row, so even a lost "sent" write cannot send the same email twice.
// - Slack has no idempotency key, so slack_attempted_at is saved just before each post. A row reclaimed with it set
//   but no slack_sent_at (the post may have gone through, but its result was never saved) is not posted again:
//   a possibly missed Slack alert is preferred over a duplicate one. The same goes for a post with no response (timeout or
//   network error). An error response from Slack means it was not posted: that clears the marker, so it is retried.

export const MAX_ATTEMPTS = 5;

export type QueueRow = {
  id: number;
  title: string;
  summary: string;
  attempts: number | null;
  email_sent_at: string | null;
  slack_sent_at: string | null;
  slack_attempted_at?: string | null;
};

export type Prefs = { enabled: boolean; email: string | null; slack_webhook: string | null } | null;

export type Deps = {
  /** Atomically claims the row; returns its delivery state as of the claim, or null when another run has it. */
  claim: (id: number) => Promise<Pick<QueueRow, 'attempts' | 'email_sent_at' | 'slack_sent_at' | 'slack_attempted_at'> | null>;
  /** Must throw when the write fails (supabase-js returns { error } instead of throwing). */
  update: (id: number, patch: Record<string, unknown>) => Promise<void>;
  sendEmail: (to: string, row: QueueRow, idempotencyKey: string) => Promise<{ ok: boolean; status: number }>;
  sendSlack: (webhook: string, row: QueueRow) => Promise<{ ok: boolean; status: number }>;
  emailConfigured: boolean;
  now: () => string;
};

export const SLACK_HOOK = /^https:\/\/hooks\.slack\.com\/services\//;

/** Returns what happened to the row: 'not-claimed' | 'skipped' | 'sent' | 'retry' | 'failed'. */
export async function deliverRow(listed: QueueRow, prefs: Prefs, deps: Deps): Promise<string> {
  const fresh = await deps.claim(listed.id);
  if (!fresh) return 'not-claimed';
  // Decide from the state at claim time, not the listing: another run may have delivered part of it since.
  const row: QueueRow = { ...listed, ...fresh };

  const wantsEmail = !!prefs?.email;
  const wantsSlack = !!prefs?.slack_webhook && SLACK_HOOK.test(prefs.slack_webhook);
  if (!prefs?.enabled || (!wantsEmail && !wantsSlack)) {
    await deps.update(row.id, { status: 'skipped' });
    return 'skipped';
  }

  const errors: string[] = [];
  let permanent = false; // a problem a retry cannot fix (email not configured on the server)
  let transient = false; // a failure a retry could fix (HTTP error, timeout)

  // Each channel's sent time is saved right after it succeeds (deps.update throws if the write fails), so a later
  // failure, crash or lost write never makes a reclaimed row send that channel again.
  if (wantsEmail && !row.email_sent_at) {
    if (!deps.emailConfigured) { errors.push('email is not configured'); permanent = true; }
    else {
      const res = await deps.sendEmail(prefs!.email!, row, `outreach-alert-${row.id}`).catch(() => ({ ok: false, status: 0 }));
      if (res.ok) await deps.update(row.id, { email_sent_at: deps.now() }); else { errors.push(`email: HTTP ${res.status}`); transient = true; }
    }
  }
  const notes: string[] = [];
  if (wantsSlack && !row.slack_sent_at) {
    if (row.slack_attempted_at) notes.push('slack: an earlier post had no saved result, not posted again');
    else {
      await deps.update(row.id, { slack_attempted_at: deps.now() });
      const res = await deps.sendSlack(prefs!.slack_webhook!, row).catch(() => null);
      if (!res) {
        // No response (timeout or network error): Slack may still have posted it, so the marker stays and it is not
        // posted again.
        notes.push('slack: no response (timeout or network error), not posted again');
      } else if (res.ok) await deps.update(row.id, { slack_sent_at: deps.now() });
      else {
        // Slack answered with an error, so it was not posted: clear the marker so a retry posts it.
        await deps.update(row.id, { slack_attempted_at: null });
        errors.push(`slack: HTTP ${res.status}`); transient = true;
      }
    }
  }

  const attempts = (row.attempts ?? 0) + 1;
  if (!errors.length) {
    await deps.update(row.id, { status: 'sent', sent_at: deps.now(), attempts, ...(notes.length ? { last_error: notes.join('; ') } : {}) });
    return 'sent';
  }
  // Give up early only when nothing left could succeed on a retry; a channel with a temporary failure keeps the row retryable.
  const failed = attempts >= MAX_ATTEMPTS || (permanent && !transient);
  await deps.update(row.id, { status: failed ? 'failed' : 'pending', attempts, last_error: [...errors, ...notes].join('; ').slice(0, 300) });
  return failed ? 'failed' : 'retry';
}
