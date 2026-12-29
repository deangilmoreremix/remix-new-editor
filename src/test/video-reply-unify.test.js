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

describe('legacy sign: ownership is decided by the database on the caller token (verify_jwt is off on this function)', () => {
  // A stand-in for PostgREST + owns_landing_page(). It models the two things the real chain does: it REJECTS a token whose signature
  // is not valid, and otherwise compares the VERIFIED sub with the page owner. It cannot prove PostgREST really behaves like this (that
  // needs the live database); it proves the function trusts nothing but that answer and fails closed on every other shape.
  const SECRET = 'good-signature';
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = (claims, sig = SECRET) => `${b64({ alg: 'HS256' })}.${b64(claims)}.${sig}`;
  const owners = { page00001: 'user_owner' };
  const rpc = async (jwt, page) => {
    const [, payload, sig] = jwt.split('.');
    if (sig !== SECRET) return { data: null, error: { message: 'JWSInvalidSignature' } };
    const sub = JSON.parse(Buffer.from(payload, 'base64url').toString()).sub;
    return { data: owners[page] === sub, error: null };
  };
  it('the owner is allowed', async () => { expect(S.ownershipVerdict(await rpc(token({ sub: 'user_owner' }), 'page00001'))).toBe(true); });
  it('another signed-in user on the same live public page is refused', async () => { expect(S.ownershipVerdict(await rpc(token({ sub: 'user_other' }), 'page00001'))).toBe(false); });
  it('a token with the owner sub but a forged (invalid) signature is refused', async () => { expect(S.ownershipVerdict(await rpc(token({ sub: 'user_owner' }, 'forged'), 'page00001'))).toBe(false); });
  it('fails closed on anon, errors, non-true answers and a missing result', () => {
    expect(S.ownershipVerdict({ data: false, error: null })).toBe(false);
    expect(S.ownershipVerdict({ data: null, error: null })).toBe(false);
    expect(S.ownershipVerdict({ data: 'true', error: null })).toBe(false);
    expect(S.ownershipVerdict({ data: true, error: { message: 'x' } })).toBe(false);
    expect(S.ownershipVerdict(undefined)).toBe(false);
    expect(S.ownershipVerdict(null)).toBe(false);
  });
  it('the function never reads a claim from the token itself', () => {
    expect(S.jwtSub).toBeUndefined();
    expect(S.callerOwnsPage).toBeUndefined();
  });
  it('a path in another page folder is still refused', () => {
    expect(S.isLegacyReplyPath('other0001/3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b.webm', 'page00001')).toBe(false);
  });
});

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
describe('migration 20261229120000 (static)', () => {
  const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261229120000_unify_video_replies.sql'), 'utf8');
  const code = sql.replace(/^--.*$/gm, '');
  it('guards every change to the shared table behind to_regclass, and never makes a bucket public', () => {
    expect(sql).toMatch(/to_regclass\('public\.landing_page_video_responses'\) is null/);
    const outside = code.slice(0, code.indexOf('do $$'));
    expect(outside).not.toMatch(/alter table/i);
    expect(sql).not.toMatch(/public\s*=\s*true/i);
    expect(sql).toMatch(/values \('page-video-responses', 'page-video-responses', false, 52428800/);
  });
  it('defines owns_landing_page as SECURITY INVOKER with a pinned search_path, executable by anon and authenticated only', () => {
    expect(code).toMatch(/create or replace function public\.owns_landing_page\(p_page text\)/);
    expect(code).toMatch(/security invoker/);
    expect(code).toMatch(/set search_path = public, pg_temp/);
    expect(code).toMatch(/auth\.jwt\(\) ->> 'sub'/);
    expect(code).not.toMatch(/security definer/i);
    expect(code).toMatch(/revoke all on function public\.owns_landing_page\(text\) from public/);
  });
});

describe('attribution cap vs the database measure (jsonb::text has a space after ":" and ",")', () => {
  const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261229120000_unify_video_replies.sql'), 'utf8');
  const dbLimit = Number(/char_length\(attribution::text\) <= (\d+)/.exec(sql)[1]);
  // The text PostgreSQL stores for a jsonb object: `{"a": 1, "b": 2}`.
  const jsonbText = (o) => `{${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')}}`;
  it('the worst case the app accepts (many tiny fields at the cap) fits the constraint', () => {
    const many = {};
    for (let i = 0; i < 400; i++) many[`${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`] = 1;
    const kept = S.capAttribution(many);
    expect(JSON.stringify(kept).length).toBeLessThanOrEqual(S.ATTRIBUTION_MAX);
    expect(Object.keys(kept).length).toBeGreaterThan(60);               // really the many-small-fields case
    expect(jsonbText(kept).length).toBeLessThanOrEqual(dbLimit);
  });
  it('also for the single-letter key case, the tightest packing', () => {
    const tight = {}; for (let i = 0; i < 26; i++) tight[String.fromCharCode(97 + i)] = 1;
    const kept = S.capAttribution(tight);
    expect(jsonbText(kept).length).toBeLessThanOrEqual(dbLimit);
    expect(Math.ceil(S.ATTRIBUTION_MAX * 8 / 6) + 2).toBeLessThanOrEqual(dbLimit);   // the arithmetic in the migration comment
  });
});
