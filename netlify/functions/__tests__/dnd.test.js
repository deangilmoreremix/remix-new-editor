// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { dispatchPush } from '../_shared/pushAdapter.js';
import { inDnd, drainEmailQueue, enqueueNotificationEmails } from '../_shared/emailAdapter.js';
import { emailDb, sendAlertEmailNow } from '../_shared/ownerEmail.js';
import { planFlush } from '../_shared/pushSummary.js';
import { fakeSupabase } from './_fakeSupabase.js';

const ID = '11111111-2222-4333-8444-555555555555';
const NOW = new Date('2026-12-02T12:00:00Z');
const FUTURE = '2026-12-02T14:00:00Z'; const PAST = '2026-12-02T10:00:00Z';
const ENV = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc', VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv', VAPID_SUBJECT: 'mailto:ops@example.com' };
const NOTE = { id: ID, clerk_user_id: 'user_1', type: 'new_lead', title: 'Ana signed up', summary: 'A new lead', dedupe_key: 'lead:1', created_at: '2026-12-02T11:59:00Z' };
const PREFS = { clerk_user_id: 'user_1', push: true, email: true, enabled_types: ['new_lead'], quiet_hours: null };
const SUB = { id: 's1', clerk_user_id: 'user_1', endpoint: 'https://fcm.googleapis.com/fcm/send/1', p256dh: 'k', auth: 'a', failure_count: 0 };
const adapter = () => ({ name: 'fake', configured: true, resolveRecipient: vi.fn(async () => 'owner@example.test'), send: vi.fn(async () => ({ ok: true })) });

describe('inDnd', () => {
  it('is on only while dnd_until is in the future', () => {
    expect(inDnd({ dnd_until: FUTURE }, NOW)).toBe(true);
    expect(inDnd({ dnd_until: PAST }, NOW)).toBe(false);
    expect(inDnd({ dnd_until: NOW.toISOString() }, NOW)).toBe(false);
    for (const v of [null, undefined, '', 'not a date', 0]) expect(inDnd({ dnd_until: v }, NOW)).toBe(false);
    expect(inDnd(null, NOW)).toBe(false); expect(inDnd({}, NOW)).toBe(false);
  });
});

describe('Do Not Disturb pauses push AND e-mail, and holds nothing', () => {
  const run = async (prefs) => {
    const sb = fakeSupabase({ owner_notifications: [NOTE], retarget_preferences: [prefs], owner_push_subscriptions: [{ ...SUB }] }, { now: NOW });
    const webpush = { setVapidDetails: vi.fn(), sendNotification: vi.fn(async () => ({ statusCode: 201 })) };
    const mail = adapter();
    const r = await dispatchPush({ notificationId: ID, env: ENV, fetchImpl: sb.fetchImpl, webpush, now: NOW, emailAdapter: mail });
    return { r, sb, webpush, mail };
  };
  it('with DND on: no push, no e-mail, nothing queued or deferred', async () => {
    const { r, sb, webpush, mail } = await run({ ...PREFS, dnd_until: FUTURE });
    expect(r).toMatchObject({ sent: 0, reason: 'dnd', email: 'skipped_dnd' });
    expect(webpush.sendNotification).not.toHaveBeenCalled(); expect(mail.send).not.toHaveBeenCalled();
    expect(sb.db.notification_email_queue || []).toHaveLength(0); expect(sb.db.owner_push_deferred || []).toHaveLength(0);
  });
  it('once DND has ended both go out again', async () => {
    const { r, webpush, mail } = await run({ ...PREFS, dnd_until: PAST });
    expect(r).toMatchObject({ sent: 1, email: 'sent' }); expect(webpush.sendNotification).toHaveBeenCalledTimes(1); expect(mail.send).toHaveBeenCalledTimes(1);
  });
  it('a project without the dnd_until column (migration not applied) behaves exactly as before', async () => {
    const { r } = await run({ ...PREFS });
    expect(r).toMatchObject({ sent: 1, email: 'sent' });
  });
  it('sendAlertEmailNow itself refuses during DND before touching the queue', async () => {
    const call = vi.fn(); const a = adapter();
    expect(await sendAlertEmailNow({ adapter: a, call, note: NOTE, prefs: { ...PREFS, dnd_until: FUTURE }, now: NOW })).toBe('skipped_dnd');
    expect(call).not.toHaveBeenCalled(); expect(a.send).not.toHaveBeenCalled();
  });
});

describe('queued e-mail and summaries respect DND', () => {
  const mkdb = (rows, prefs) => { const marks = []; return { marks, due: async () => rows, mark: vi.fn(async (id, patch) => { marks.push([id, patch]); }), notification: async (id) => ({ id, type: 'new_lead', title: 'T', summary: 'S' }), preferences: async () => prefs }; };
  it('a queued row that comes due during DND is skipped for good, not sent and not delayed', async () => {
    const a = adapter(); const row = { id: 'q1', notification_id: 'n1', clerk_user_id: 'user_1', attempts: 0 };
    const db = mkdb([row], { user_1: { ...PREFS, dnd_until: FUTURE } });
    const r = await drainEmailQueue({ adapter: a, db, now: NOW });
    expect(r).toMatchObject({ skipped: 1, sent: 0, delayed: 0, outcomes: { q1: 'skipped' } });
    expect(db.marks[0][1]).toEqual({ status: 'skipped', last_error: 'dnd' }); expect(a.send).not.toHaveBeenCalled();
    const after = mkdb([row], { user_1: { ...PREFS, dnd_until: PAST } });
    expect((await drainEmailQueue({ adapter: adapter(), db: after, now: NOW })).sent).toBe(1);
  });
  it('the recovery sweep does not e-mail, later, an alert that was raised during DND', async () => {
    const during = { id: 'a', clerk_user_id: 'user_1', type: 'new_lead', created_at: '2026-12-02T11:00:00Z' };
    const afterEnd = { id: 'b', clerk_user_id: 'user_1', type: 'new_lead', created_at: '2026-12-02T15:00:00Z' };
    const enqueue = vi.fn(async () => {});
    const db = { recentNotifications: async () => [during, afterEnd], preferences: async () => ({ user_1: { ...PREFS, dnd_until: '2026-12-02T14:00:00Z' } }), queuedIds: async () => [], enqueue };
    const r = await enqueueNotificationEmails({ adapter: adapter(), db, now: new Date('2026-12-02T16:00:00Z') });
    expect(r.queued).toBe(1); expect(enqueue).toHaveBeenCalledWith([{ notification_id: 'b', clerk_user_id: 'user_1' }]);
  });
  it('the scheduled e-mail preference query reads every column, so dnd_until arrives (and nothing breaks without it)', async () => {
    const urls = []; const call = vi.fn(async (u) => { urls.push(u); return [{ clerk_user_id: 'user_1', email: true }]; });
    await emailDb(call).preferences(['user_1']);
    expect(urls[0]).toContain('retarget_preferences?select=*&');
  });
  it('the quiet-hours summary push waits (is kept) while DND is on, then is sent', () => {
    const prefs = { push: true, enabled_types: ['new_lead'], quiet_hours: null };
    expect(planFlush({ ...prefs, dnd_until: FUTURE }, ['new_lead'], NOW)).toEqual({ action: 'hold' });
    expect(planFlush({ ...prefs, dnd_until: PAST }, ['new_lead'], NOW)).toMatchObject({ action: 'send' });
    expect(planFlush(prefs, ['new_lead'], NOW)).toMatchObject({ action: 'send' });
  });
});
