import { describe, it, expect, vi } from 'vitest';
import * as S from '../../supabase/functions/video-response/logic.ts';
import * as C from '../lib/landingPages/videoResponse.js';

const mp4 = (brand) => Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, ...Array.from(brand, (c) => c.charCodeAt(0))]);
const get = (o) => (k) => o[k];
const base = { pageId: 'page00001', consent: 'true', consentText: 'ok', durationS: '12' };

describe('unified reply contract: upload accepted / rejected by type and size', () => {
  it('refuses an MP4-looking file whose brand is not a video (heic, M4A audio, QuickTime)', () => {
    for (const b of ['heic', 'mif1', 'M4A ', 'qt  ']) expect(S.sniffMime(mp4(b))).toBeNull();
    for (const b of ['isom', 'mp42', 'avc1']) expect(S.sniffMime(mp4(b))).toBe('video/mp4');
  });
  it('keeps the 50 MiB, WebM/MP4-only and private-bucket limits', () => {
    expect(S.MAX_BYTES).toBe(50 * 1024 * 1024);
    expect(S.checkCaps({ size: S.MAX_BYTES + 1, durationS: 10, mime: 'video/webm', sniffed: 'video/webm', pageSeconds: 60 })?.status).toBe(413);
    expect(S.checkCaps({ size: 10, durationS: 10, mime: null, sniffed: null, pageSeconds: 60 })?.status).toBe(415);
    expect(S.BUCKET).toBe('page-video-responses');
  });
});

describe('shared attribution fields', () => {
  it('parses submissionId, message and attribution from the form', () => {
    const r = S.parseFields(get({ ...base, submissionId: 'abc123XY', message: 'Hi\u0007 there', attribution: JSON.stringify({ utm_campaign: 'spring', utm_source: 'email', bad: { x: 1 } }) }));
    expect(r.ok).toBe(true);
    expect(r.fields.submissionId).toBe('abc123XY');
    expect(r.fields.message).toBe('Hi  there');
    expect(r.fields.attribution).toEqual({ utm_campaign: 'spring', utm_source: 'email' });
  });
  it('ignores a malformed retry key and unparseable / oversized attribution', () => {
    const r = S.parseFields(get({ ...base, submissionId: 'a b', attribution: '{not json' }));
    expect(r.fields.submissionId).toBeNull();
    expect(r.fields.attribution).toBeNull();
    expect(S.capAttribution({ a: 'x'.repeat(700), b: 'ok' })).toEqual({ b: 'ok' });
  });
});

describe('legacy replies (page-responses bucket) stay readable only inside their own page folder', () => {
  const uuid = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';
  it('accepts the old <pageId>/<uuid>.<ext> path of the same page', () => {
    expect(S.LEGACY_BUCKET).toBe('page-responses');
    expect(S.isLegacyReplyPath(`page00001/${uuid}.webm`, 'page00001')).toBe(true);
  });
  it('refuses another page, traversal and non-reply paths (cross-account isolation of the file)', () => {
    expect(S.isLegacyReplyPath(`other0001/${uuid}.webm`, 'page00001')).toBe(false);
    expect(S.isLegacyReplyPath(`page00001/../other0001/${uuid}.webm`, 'page00001')).toBe(false);
    expect(S.isLegacyReplyPath('page00001/secret.txt', 'page00001')).toBe(false);
    expect(S.isLegacyReplyPath(undefined, 'page00001')).toBe(false);
  });
});

describe('browser side', () => {
  it('sends the retry key and attribution with the upload', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, id: 'x' }) }));
    const blob = new Blob([new Uint8Array(10)], { type: 'video/webm' });
    await C.submitVideoResponse({ pageId: 'page00001', blob, durationS: 10, consent: true, consentText: 'ok', submissionId: 'sub12345', attribution: { utm_campaign: 'c' }, maxSeconds: 60 }, { url: 'https://sb.test', key: 'k', fetchImpl });
    const form = fetchImpl.mock.calls[0][1].body;
    expect(form.get('submissionId')).toBe('sub12345');
    expect(JSON.parse(form.get('attribution'))).toEqual({ utm_campaign: 'c' });
  });
  it('owner review writes only the review column; reading a legacy reply goes through the signing function', async () => {
    const eq = vi.fn(async () => ({ error: null }));
    const update = vi.fn(() => ({ eq }));
    const invoke = vi.fn(async () => ({ data: { ok: true, url: 'https://signed.test/x' }, error: null }));
    const client = { from: vi.fn(() => ({ update })), functions: { invoke } };
    await C.setReplyReview(client, 'id1', 'approved');
    expect(update).toHaveBeenCalledWith({ review: 'approved' });
    await C.setReplyReview(client, 'id1', 'pending');
    expect(update).toHaveBeenLastCalledWith({ review: null });
    await expect(C.setReplyReview(client, 'id1', 'bogus')).rejects.toThrow();
    expect(await C.signLegacyReplyUrl(client, 'page00001', 42)).toBe('https://signed.test/x');
    expect(invoke).toHaveBeenCalledWith('video-response', { body: expect.objectContaining({ action: 'sign', pageId: 'page00001', leadId: '42' }) });
  });
});
