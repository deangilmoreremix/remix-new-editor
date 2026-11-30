// outreach-alerts deliverRow: a queued Video Outreach alert is sent once. Overlapping runs cannot both send it (claim),
// and a retry after a partial failure only re-sends the part that failed (email and Slack recorded separately).
import { describe, it, expect, vi } from 'vitest';
import { deliverRow, MAX_ATTEMPTS } from '../../supabase/functions/outreach-alerts/logic.ts';

const row = (over = {}) => ({ id: 7, title: 'Mike watched your video', summary: 'Mike watched 75%', attempts: 0, email_sent_at: null, slack_sent_at: null, ...over });
const PREFS = { enabled: true, email: 'owner@example.com', slack_webhook: 'https://hooks.slack.com/services/T/B/X' };
const ok = { ok: true, status: 200 };

function deps(over = {}) {
  const updates = [];
  return {
    updates,
    claim: vi.fn(async () => ({ attempts: 0, email_sent_at: null, slack_sent_at: null })),
    update: vi.fn(async (id, patch) => { updates.push(patch); }),
    sendEmail: vi.fn(async () => ok),
    sendSlack: vi.fn(async () => ok),
    emailConfigured: true,
    now: () => '2026-11-30T12:00:00.000Z',
    ...over,
  };
}

describe('outreach-alerts deliverRow', () => {
  it('sends email and Slack once, with a per-row idempotency key, and marks the row sent', async () => {
    const d = deps();
    expect(await deliverRow(row(), PREFS, d)).toBe('sent');
    expect(d.sendEmail).toHaveBeenCalledWith('owner@example.com', expect.anything(), 'outreach-alert-7');
    expect(d.sendSlack).toHaveBeenCalledTimes(1);
    expect(d.updates).toContainEqual({ email_sent_at: expect.any(String) });
    expect(d.updates).toContainEqual({ slack_sent_at: expect.any(String) });
    expect(d.updates.at(-1)).toMatchObject({ status: 'sent', attempts: 1 });
  });

  it('sends nothing when another run already claimed the row', async () => {
    const d = deps({ claim: vi.fn(async () => null) });
    expect(await deliverRow(row(), PREFS, d)).toBe('not-claimed');
    expect(d.sendEmail).not.toHaveBeenCalled();
    expect(d.sendSlack).not.toHaveBeenCalled();
    expect(d.update).not.toHaveBeenCalled();
  });

  it('two overlapping runs: only the one that wins the claim sends', async () => {
    let claimed = false;
    const claim = vi.fn(async () => { if (claimed) return null; claimed = true; return { attempts: 0, email_sent_at: null, slack_sent_at: null }; });
    const a = deps({ claim }); const b = deps({ claim });
    const results = await Promise.all([deliverRow(row(), PREFS, a), deliverRow(row(), PREFS, b)]);
    expect(results.sort()).toEqual(['not-claimed', 'sent']);
    expect(a.sendEmail.mock.calls.length + b.sendEmail.mock.calls.length).toBe(1);
  });

  it('email sent but Slack failed: retry later, keeping email_sent_at so the email is not sent again', async () => {
    const d = deps({ sendSlack: vi.fn(async () => ({ ok: false, status: 500 })) });
    expect(await deliverRow(row(), PREFS, d)).toBe('retry');
    expect(d.updates).toContainEqual({ email_sent_at: expect.any(String) });
    expect(d.updates.some((u) => 'slack_sent_at' in u)).toBe(false);
    expect(d.updates.at(-1)).toMatchObject({ status: 'pending', attempts: 1 });

    const retry = deps({ claim: vi.fn(async () => ({ attempts: 1, email_sent_at: '2026-11-30T12:00:00.000Z', slack_sent_at: null })) });
    expect(await deliverRow(row({ attempts: 1, email_sent_at: '2026-11-30T12:00:00.000Z' }), PREFS, retry)).toBe('sent');
    expect(retry.sendEmail).not.toHaveBeenCalled();
    expect(retry.sendSlack).toHaveBeenCalledTimes(1);
  });

  it('gives up after the last attempt', async () => {
    const d = deps({ sendEmail: vi.fn(async () => ({ ok: false, status: 502 })), claim: vi.fn(async () => ({ attempts: MAX_ATTEMPTS - 1, email_sent_at: null, slack_sent_at: null })) });
    expect(await deliverRow(row({ attempts: MAX_ATTEMPTS - 1 }), { ...PREFS, slack_webhook: null }, d)).toBe('failed');
    expect(d.updates.at(-1)).toMatchObject({ status: 'failed', last_error: 'email: HTTP 502' });
  });

  it('skips when alerts are off or there is nowhere to send, and ignores a non-Slack webhook', async () => {
    const d = deps();
    expect(await deliverRow(row(), { ...PREFS, enabled: false }, d)).toBe('skipped');
    expect(await deliverRow(row(), null, d)).toBe('skipped');
    expect(await deliverRow(row(), { enabled: true, email: null, slack_webhook: 'https://evil.example/hook' }, d)).toBe('skipped');
    expect(d.sendEmail).not.toHaveBeenCalled();
    expect(d.sendSlack).not.toHaveBeenCalled();
  });

  it('a thrown network error counts as a failure, not a crash', async () => {
    const d = deps({ sendEmail: vi.fn(async () => { throw new Error('network'); }), sendSlack: vi.fn(async () => ok) });
    expect(await deliverRow(row(), PREFS, d)).toBe('retry');
    expect(d.updates).toContainEqual({ slack_sent_at: expect.any(String) });
    expect(d.updates.at(-1)).toMatchObject({ status: 'pending', last_error: 'email: HTTP 0' });
  });

  it('uses the state at claim time, not the stale listing: a run that claims after a partial delivery does not resend', async () => {
    // Both runs listed the row before anything was sent; the first then sent Slack (email failed) and put it back.
    const listed = row();
    const d = deps({ claim: vi.fn(async () => ({ attempts: 1, email_sent_at: null, slack_sent_at: '2026-11-30T12:00:00.000Z' })) });
    expect(await deliverRow(listed, PREFS, d)).toBe('sent');
    expect(d.sendSlack).not.toHaveBeenCalled();
    expect(d.sendEmail).toHaveBeenCalledTimes(1);
    expect(d.updates.at(-1)).toMatchObject({ status: 'sent', attempts: 2 });
  });

  it('records each channel as soon as it is sent: a failed final write never makes a later run resend it', async () => {
    const writes = [];
    const d = deps({ update: vi.fn(async (id, patch) => { writes.push(patch); if ('status' in patch) throw new Error('queue write failed'); }) });
    await expect(deliverRow(row(), PREFS, d)).rejects.toThrow('queue write failed');
    expect(writes.slice(0, 3)).toEqual([{ email_sent_at: expect.any(String) }, { slack_attempted_at: expect.any(String) }, { slack_sent_at: expect.any(String) }]);
    // The run after the lease sees both channels done and sends nothing again.
    const again = deps({ claim: vi.fn(async () => ({ attempts: 0, email_sent_at: 'x', slack_sent_at: 'y' })) });
    expect(await deliverRow(row(), PREFS, again)).toBe('sent');
    expect(again.sendEmail).not.toHaveBeenCalled();
    expect(again.sendSlack).not.toHaveBeenCalled();
  });

  it('email not configured on the server is a permanent failure, not retried; Slack still goes out', async () => {
    const d = deps({ emailConfigured: false });
    expect(await deliverRow(row(), PREFS, d)).toBe('failed');
    expect(d.sendSlack).toHaveBeenCalledTimes(1);
    expect(d.updates.at(-1)).toMatchObject({ status: 'failed', attempts: 1, last_error: 'email is not configured' });
  });

  it('email not configured but Slack failed temporarily: stays retryable so Slack is not lost', async () => {
    const d = deps({ emailConfigured: false, sendSlack: vi.fn(async () => ({ ok: false, status: 503 })) });
    expect(await deliverRow(row(), PREFS, d)).toBe('retry');
    expect(d.updates.at(-1)).toMatchObject({ status: 'pending', attempts: 1 });
  });

  it('Slack accepted but its result was never saved: a reclaimed row does not post it again', async () => {
    // Slack returned 200, then saving slack_sent_at failed, so the row is left claimed with only slack_attempted_at.
    const writes = [];
    const first = deps({ update: vi.fn(async (id, patch) => { writes.push(patch); if ('slack_sent_at' in patch) throw new Error('queue write failed'); }) });
    await expect(deliverRow(row(), PREFS, first)).rejects.toThrow('queue write failed');
    expect(first.sendSlack).toHaveBeenCalledTimes(1);
    expect(writes).toContainEqual({ slack_attempted_at: expect.any(String) });

    const again = deps({ claim: vi.fn(async () => ({ attempts: 0, email_sent_at: 'x', slack_sent_at: null, slack_attempted_at: 'y' })) });
    expect(await deliverRow(row(), PREFS, again)).toBe('sent');
    expect(again.sendSlack).not.toHaveBeenCalled();
    expect(again.updates.at(-1)).toMatchObject({ status: 'sent', last_error: expect.stringContaining('not posted again') });
  });

  it('a confirmed Slack failure clears the attempt marker, so the retry posts it', async () => {
    const d = deps({ sendSlack: vi.fn(async () => ({ ok: false, status: 503 })) });
    expect(await deliverRow(row(), PREFS, d)).toBe('retry');
    const i = d.updates.findIndex((u) => u.slack_attempted_at);
    expect(d.updates.slice(i, i + 2)).toEqual([{ slack_attempted_at: expect.any(String) }, { slack_attempted_at: null }]);
    const retry = deps({ claim: vi.fn(async () => ({ attempts: 1, email_sent_at: 'x', slack_sent_at: null, slack_attempted_at: null })) });
    expect(await deliverRow(row(), PREFS, retry)).toBe('sent');
    expect(retry.sendSlack).toHaveBeenCalledTimes(1);
  });

  it('if saving the attempt marker fails, nothing is posted', async () => {
    const d = deps({ update: vi.fn(async (id, patch) => { if ('slack_attempted_at' in patch) throw new Error('queue write failed'); }) });
    await expect(deliverRow(row(), { ...PREFS, email: null }, d)).rejects.toThrow('queue write failed');
    expect(d.sendSlack).not.toHaveBeenCalled();
  });

  it('Slack timeout or network error: the outcome is unknown, so the marker stays and it is not posted again', async () => {
    const d = deps({ sendSlack: vi.fn(async () => { throw new Error('timeout'); }) });
    expect(await deliverRow(row(), PREFS, d)).toBe('sent');
    expect(d.updates).toContainEqual({ slack_attempted_at: expect.any(String) });
    expect(d.updates.some((u) => 'slack_attempted_at' in u && u.slack_attempted_at === null)).toBe(false);
    expect(d.updates.at(-1)).toMatchObject({ status: 'sent', last_error: expect.stringContaining('no response') });
  });
});
