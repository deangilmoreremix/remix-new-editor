import { describe, expect, it } from 'vitest';
import { buildStartPayload, buildVideoRows, inferVideoFieldMap, videoModeAvailability, videoStartBlockers } from '../src/videoOptions';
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
