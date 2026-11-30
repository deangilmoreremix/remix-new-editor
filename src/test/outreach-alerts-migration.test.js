// @vitest-environment node
// Shape of the "no duplicate outreach alerts" migration. Its behaviour was checked on the live database in a
// rolled-back transaction: one outreach prospect click gave contact_cta + followup_opportunity before, and only
// followup_opportunity after; a regular video's click still gives contact_cta, and an outreach lead still gives new_lead.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(process.cwd(), 'supabase/migrations');
const FILE = '20261130120000_outreach_alerts_no_duplicates.sql';
const sql = readFileSync(join(dir, FILE), 'utf8');

describe('outreach alerts: no duplicates migration', () => {
  it('sorts after every earlier migration', () => {
    const names = readdirSync(dir).filter((f) => /^\d{14}_/.test(f)).sort();
    expect(names.indexOf(FILE)).toBeGreaterThan(names.indexOf('20261123000000_outreach_alerts_followup.sql'));
  });
  it('leaves only an outreach prospect\'s cta/call click to _on_outreach_event', () => {
    expect(sql).toMatch(/create or replace function public\._on_video_event\(\)/);
    expect(sql).toMatch(/new\.type in \('cta_click', 'call_click'\)\s+and coalesce\(pv\.project ->> 'kind', ''\) = 'outreach'\s+and exists \(select 1 from public\.video_view_sessions s where s\.id = new\.session_id and s\.contact_id is not null\)/);
    // lead_submit, pricing and contact alerts are still raised for everything else
    for (const t of ['new_lead', 'pricing_cta', 'contact_cta']) expect(sql).toContain(`'${t}'`);
  });
  it('adds the claim + per-channel columns and a service-role-only claim function', () => {
    expect(sql).toMatch(/add column if not exists claimed_at timestamptz/);
    expect(sql).toMatch(/add column if not exists email_sent_at timestamptz/);
    expect(sql).toMatch(/add column if not exists slack_sent_at timestamptz/);
    expect(sql).toMatch(/'pending', 'sending', 'sent', 'failed', 'skipped'/);
    expect(sql).toMatch(/where q\.id = p_id\s+and \(q\.status = 'pending' or \(q\.status = 'sending' and q\.claimed_at < now\(\) - p_stale_after\)\)/);
    expect(sql).toMatch(/returning q\.attempts, q\.email_sent_at, q\.slack_sent_at/);
    expect(sql).toMatch(/revoke all on function public\.claim_outreach_alert\(bigint, interval\) from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function public\.claim_outreach_alert\(bigint, interval\) to service_role/);
  });
  it('the retry job also wakes the sender for stale sending rows (crash recovery when the queue is otherwise idle)', () => {
    expect(sql).toMatch(/cron\.schedule\('outreach-alerts-retry'/);
    expect(sql).toMatch(/where status = 'pending' or \(status = 'sending' and claimed_at < now\(\) - interval '15 minutes'\)/);
  });
});
