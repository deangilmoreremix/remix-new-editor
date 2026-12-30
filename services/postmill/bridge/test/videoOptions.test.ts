import { describe, expect, it } from 'vitest';
import { buildStartPayload, buildVideoRows, inferVideoFieldMap, spendRefusedMessage, videoModeAvailability, videoStartBlockers } from '../src/videoOptions';
import { validatePayload, type CapabilitiesPayload } from '../src/protocol';

const caps = (over: Partial<CapabilitiesPayload> = {}): CapabilitiesPayload => ({
  token: 't', tokenExpiresAt: 1, aspectRatios: ['16:9'], modes: { free: true, hybrid: false, full: false }, fields: [], masters: [{ id: 'm1', label: 'M' }], maxRows: 200, ...over,
});

describe('inferVideoFieldMap', () => {
  it('suggests a column per field, each header used once', () => {
    const m = inferVideoFieldMap(['Company Name', 'Headline', 'Logo URL', 'Promo', 'Brand Color', 'Phone', 'Website', 'Notes']);
    expect(m).toMatchObject({ businessName: 'Company Name', headline: 'Headline', logoUrl: 'Logo URL', offer: 'Promo', primaryColor: 'Brand Color', phone: 'Phone', website: 'Website', cta: '' });
    expect(Object.values(m).filter(Boolean)).toHaveLength(new Set(Object.values(m).filter(Boolean)).size);
  });
  it('prefers an exact field name or label', () => {
    expect(inferVideoFieldMap(['businessName', 'Call to action', 'name'])).toMatchObject({ businessName: 'businessName', cta: 'Call to action' });
  });
});

describe('buildVideoRows / buildStartPayload', () => {
  const source = [{ Name: 'Acme', Line: 'Hi', Extra: 'x' }, { Name: 'Zed', Line: 'Yo', Extra: 'y' }];
  it('re-keys rows by field and drops unmapped columns', () => {
    const { rows, fieldMap } = buildVideoRows(source, { businessName: 'Name', headline: 'Line', offer: '' });
    expect(rows).toEqual([{ businessName: 'Acme', headline: 'Hi' }, { businessName: 'Zed', headline: 'Yo' }]);
    expect(fieldMap).toEqual({ businessName: 'businessName', headline: 'headline' });
  });
  it('ignores unknown targets', () => {
    expect(buildVideoRows(source, { evil: 'Name', businessName: 'Name' }).fieldMap).toEqual({ businessName: 'businessName' });
  });
  it('produces a payload the protocol accepts', () => {
    const p = buildStartPayload({ caps: caps(), rowCount: 2, sourceRows: source, columnFor: { businessName: 'Name', headline: 'Line' }, aspects: ['16:9', '9:16'], masterId: 'm1', mode: 'free', nameBase: 'Spring' });
    expect(validatePayload('start-batch', p)).toBeNull();
    expect(p).toMatchObject({ masterId: 'm1', mode: 'free', aspectRatios: ['16:9', '9:16'], nameBase: 'Spring' });
  });
});

describe('mode availability and start blockers', () => {
  it('Free is always on; Hybrid and Full wait for a valid spend authorization', () => {
    expect(videoModeAvailability(null)).toMatchObject({ free: { enabled: true }, hybrid: { enabled: false }, full: { enabled: false } });
    const noSpend = videoModeAvailability(caps({ modes: { free: true, hybrid: true, full: true } }));
    expect(noSpend.hybrid).toMatchObject({ enabled: false, reason: expect.stringMatching(/spend authorization/i) });
    expect(noSpend.full.enabled).toBe(false);
    const bad = videoModeAvailability(caps({ modes: { free: true, hybrid: true, full: true }, spendAuthorization: { approved: false } as never }));
    expect(bad.hybrid.enabled).toBe(false);
    const ok = videoModeAvailability(caps({ modes: { free: true, hybrid: true, full: false }, spendAuthorization: { approved: true, maxJobs: 3, maxSpendUsd: 2 } }));
    expect(ok.hybrid.enabled).toBe(true);
    expect(ok.full).toMatchObject({ enabled: false, reason: expect.stringMatching(/not available/i) });
  });

  it('explains a reached spend cap in plain words, without any amount (0148)', () => {
    const modes = { free: true, hybrid: true, full: true } as const;
    const daily = videoModeAvailability(caps({ modes, spendRefused: 'daily_cap' }));
    expect(daily.hybrid).toEqual({ enabled: false, reason: 'Daily spend limit reached. Try again tomorrow or contact support.' });
    expect(daily.full.reason).toBe(daily.hybrid.reason);
    expect(videoModeAvailability(caps({ modes, spendRefused: 'monthly_cap' })).hybrid.reason).toMatch(/^Monthly spend limit reached/);
    expect(videoModeAvailability(caps({ modes, spendRefused: 'ledger_unavailable' })).hybrid.reason).toBe('AI is temporarily unavailable. Try again later.');
    for (const code of ['daily_cap', 'monthly_cap', 'ledger_unavailable'] as const) expect(spendRefusedMessage(code)).not.toMatch(/\d|\$|USD/);
    // No code: the old wording. An authorization that is valid wins over a stale code.
    expect(videoModeAvailability(caps({ modes })).hybrid.reason).toMatch(/spend authorization/i);
    expect(spendRefusedMessage(undefined)).toBeNull();
    expect(videoModeAvailability(caps({ modes, spendRefused: 'daily_cap', spendAuthorization: { approved: true, maxJobs: 3, maxSpendUsd: 2 } })).hybrid.enabled).toBe(true);
  });

  it('lists why Start is disabled', () => {
    const base = { caps: caps(), rowCount: 2, columnFor: { businessName: 'Name' }, aspects: ['16:9' as const], masterId: 'm1', mode: 'free' as const };
    expect(videoStartBlockers(base)).toEqual([]);
    expect(videoStartBlockers({ ...base, caps: null })).toContain('Not connected to SmartVideo.');
    expect(videoStartBlockers({ ...base, rowCount: 0 })).toContain('Load a spreadsheet.');
    expect(videoStartBlockers({ ...base, columnFor: {} })).toContain('Map a column to "Business name".');
    expect(videoStartBlockers({ ...base, aspects: [] })).toContain('Choose at least one aspect ratio.');
    expect(videoStartBlockers({ ...base, masterId: 'zzz' })).toContain('Choose a master video.');
    expect(videoStartBlockers({ ...base, caps: caps({ masters: [] }) })).toContain('SmartVideo has no master video to personalize.');
    expect(videoStartBlockers({ ...base, mode: 'hybrid' })).toContain('The selected mode is not available.');
  });
});

describe('download helpers', () => {
  it('names the file after the row, safe for a header and a URL', async () => {
    const { videoDownloadName } = await import('../src/videoOptions');
    expect(videoDownloadName({ rowIndex: 0, aspect: '16:9', label: 'Bright Smile Dental' })).toBe('Bright-Smile-Dental-16x9.mp4');
    expect(videoDownloadName({ rowIndex: 4, aspect: '9:16', label: 'Café "Ünï" / ../x; rm -rf' })).toMatch(/^[A-Za-z0-9._-]+-9x16\.mp4$/);
    expect(videoDownloadName({ rowIndex: 4, aspect: null, label: '   ' }, 'webm')).toBe('row-5.webm');
    expect(videoDownloadName({ rowIndex: 0, aspect: '1:1', label: 'x'.repeat(500) }).length).toBeLessThan(80);
  });

  it('picks the method: attachment link, CORS fetch, or open-only', async () => {
    const { videoDownloadMethod } = await import('../src/videoOptions');
    const up = { kind: 'uploaded' as const, url: 'https://cdn.example.com/a.mp4', mimeType: 'video/mp4', extension: 'mp4', bytes: 3 };
    expect(videoDownloadMethod(up)).toBe('fetch');
    expect(videoDownloadMethod({ ...up, downloadUrl: 'https://cdn.example.com/a.mp4?download=a.mp4' })).toBe('attachment-link');
    expect(videoDownloadMethod({ kind: 'blob-url', url: 'blob:https://smartvid.app/1', mimeType: 'video/mp4', extension: 'mp4', bytes: 3 })).toBe('open-only');
    expect(videoDownloadMethod(undefined)).toBe('open-only');
  });

  it('fetchVideoBlob returns the bytes, and reports (never throws) a CORS refusal, an HTTP error and a short body', async () => {
    const { fetchVideoBlob } = await import('../src/videoOptions');
    const up = { kind: 'uploaded' as const, url: 'https://cdn.example.com/a.mp4', mimeType: 'video/mp4', extension: 'mp4', bytes: 3 };
    const ok = await fetchVideoBlob(up, async (url, init) => { expect(url).toBe(up.url); expect(init).toMatchObject({ mode: 'cors', credentials: 'omit' }); return { ok: true, status: 200, blob: async () => new Blob(['abc']) }; });
    expect(ok.ok).toBe(true);
    expect(await fetchVideoBlob(up, async () => { throw new TypeError('Failed to fetch'); })).toMatchObject({ ok: false, reason: 'blocked' });
    expect(await fetchVideoBlob(up, async () => ({ ok: false, status: 403, blob: async () => new Blob([]) }))).toMatchObject({ ok: false, reason: 'http' });
    expect(await fetchVideoBlob(up, async () => ({ ok: true, status: 200, blob: async () => new Blob(['ab']) }))).toMatchObject({ ok: false, reason: 'incomplete' });
    expect(await fetchVideoBlob(up, async () => ({ ok: true, status: 200, blob: async () => { throw new Error('reset'); } }))).toMatchObject({ ok: false, reason: 'blocked' });
  });
});
