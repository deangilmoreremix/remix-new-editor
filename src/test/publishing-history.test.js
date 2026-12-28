import { describe, it, expect } from 'vitest';
import {
  campaignOf, campaignsIn, campaignTag, csvCell, csvFileName, filterHistory, historyToCsv, statusBucket, summarizeHistory,
} from '../lib/publishingHistory.js';

const row = (over = {}) => ({
  id: 'r', platform: 'youtube', account_id: 1, status: 'published', run_at: '2026-12-02T10:00:00Z', published_at: '2026-12-02T10:01:00Z',
  attempts: 1, time_zone: 'UTC', studio: 'campaign:Winter', payload: { title: 'Hello', caption: 'cap' }, result: { output: { url: 'https://youtu.be/x' } }, error: null, ...over,
});

describe('statusBucket', () => {
  it('buckets every status', () => {
    expect(statusBucket('published')).toBe('published');
    expect(statusBucket('failed')).toBe('failed');
    expect(statusBucket('cancelled')).toBe('cancelled');
    for (const s of ['authorization_required', 'outcome_unknown']) expect(statusBucket(s)).toBe('attention');
    for (const s of ['draft', 'scheduled', 'retry_scheduled', 'processing', 'submitted', 'publishing']) expect(statusBucket(s)).toBe('pending');
  });
});

describe('campaigns', () => {
  it('reads and writes the campaign tag', () => {
    expect(campaignTag('  Winter sale ')).toBe('campaign:Winter sale');
    expect(campaignTag('')).toBe('');
    expect(campaignTag('a\u0000b')).toBe('campaign:ab');
    expect(campaignTag('x'.repeat(200)).length).toBe('campaign:'.length + 60);
    expect(campaignOf({ studio: 'campaign:Winter sale' })).toBe('Winter sale');
    expect(campaignOf({ studio: 'image' })).toBe('');
    expect(campaignOf({})).toBe('');
  });
  it('lists the distinct campaigns', () => {
    expect(campaignsIn([row({ studio: 'campaign:B' }), row({ studio: 'campaign:A' }), row({ studio: 'campaign:B' }), row({ studio: 'x' })])).toEqual(['A', 'B']);
  });
});

describe('filterHistory', () => {
  const rows = [
    row({ id: '1' }),
    row({ id: '2', platform: 'facebook', account_id: 2, status: 'failed', run_at: '2026-12-05T10:00:00Z', published_at: null, studio: 'campaign:Spring' }),
    row({ id: '3', platform: 'tiktok', account_id: 3, status: 'scheduled', run_at: '2026-12-10T23:30:00Z', published_at: null, studio: 'image', payload: { title: 'Cat video' } }),
    row({ id: '4', status: 'cancelled', run_at: '2026-12-11T10:00:00Z', published_at: null }),
  ];
  const ids = (f) => filterHistory(rows, f).map((r) => r.id);
  it('filters by platform, account, campaign and status bucket', () => {
    expect(ids({ platform: 'facebook' })).toEqual(['2']);
    expect(ids({ account: '3' })).toEqual(['3']);
    expect(ids({ campaign: 'Spring' })).toEqual(['2']);
    expect(ids({ status: 'published' })).toEqual(['1']);
    expect(ids({ status: 'pending' })).toEqual(['3']);
    expect(ids({ status: 'all' })).toEqual(['1', '2', '3', '4']);
  });
  it('filters by an inclusive date range in the chosen zone', () => {
    expect(ids({ from: '2026-12-05', to: '2026-12-10' })).toEqual(['2', '3']);
    // 23:30 UTC on the 10th is already the 11th in Tokyo
    expect(ids({ from: '2026-12-11', to: '2026-12-11', tz: 'Asia/Tokyo' })).toEqual(['3', '4']);
    expect(ids({ from: '2026-12-11', to: '2026-12-11', tz: 'UTC' })).toEqual(['4']);
  });
  it('searches title, caption and campaign', () => {
    expect(ids({ query: 'cat' })).toEqual(['3']);
    expect(ids({ query: 'spring' })).toEqual(['2']);
    expect(ids({ query: 'CAP' })).toEqual(['1', '2', '4']);
  });
  it('ignores rows with an unreadable date', () => {
    expect(filterHistory([row({ run_at: 'nope', published_at: null })], {})).toEqual([]);
  });
});

describe('summarizeHistory', () => {
  it('counts totals, platforms, accounts and campaigns', () => {
    const s = summarizeHistory([
      row(), row({ status: 'failed' }), row({ platform: 'facebook', account_id: 2, status: 'scheduled', studio: 'campaign:Other' }),
      row({ status: 'cancelled' }), row({ status: 'outcome_unknown' }),
    ]);
    expect(s).toMatchObject({ total: 5, published: 1, failed: 1, pending: 1, cancelled: 1, attention: 1 });
    expect(s.byPlatform.youtube.total).toBe(4);
    expect(s.byPlatform.facebook.pending).toBe(1);
    expect(s.byAccount['facebook · 2'].total).toBe(1);
    expect(s.byCampaign.Winter.total).toBe(4);
    expect(s.byCampaign.Other.total).toBe(1);
  });
  it('is empty for no posts', () => {
    expect(summarizeHistory([])).toMatchObject({ total: 0, published: 0, byPlatform: {} });
  });
});

describe('CSV', () => {
  it('escapes quotes, commas and line breaks', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(0)).toBe('0');
  });
  it('defuses spreadsheet formulas', () => {
    for (const bad of ['=SUM(A1)', '+1', '-1+1', '@cmd', '\tx', '\rx']) {
      expect(csvCell(bad).replace(/^"/, '')[0]).toBe("'");
    }
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
  });
  it('writes a header and one CRLF row per destination, newest first, with no secrets', () => {
    const csv = historyToCsv([
      row({ id: 'a', run_at: '2026-12-01T10:00:00Z', payload: { title: 'Old' } }),
      row({ id: 'b', run_at: '2026-12-03T10:00:00Z', payload: { title: '=evil()' }, error: 'MuAPI rejected, try "again"', status: 'failed', published_at: null, result: {} }),
    ]);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('Scheduled for (UTC),Time zone,Platform,Account ID,Campaign,Title,Status,Attempts,Published at (UTC),Post link,Note');
    expect(lines[1]).toContain("'=evil()");
    expect(lines[1]).toContain('"MuAPI rejected, try ""again"""');
    expect(lines[2]).toContain('Old');
    expect(lines[3]).toBe('');
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.toLowerCase()).not.toContain('api_key');
  });
  it('exports an empty history as just the header', () => {
    expect(historyToCsv([]).split('\r\n')).toHaveLength(2);
  });
  it('names the file by date', () => {
    expect(csvFileName(new Date('2026-12-30T10:00:00Z'))).toBe('smartvideo-publishing-history-2026-12-30.csv');
  });
});
