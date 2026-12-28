import { describe, it, expect } from 'vitest';
import * as S from '../../supabase/functions/video-response/logic.ts';
import * as C from '../lib/landingPages/videoResponse.js';
import { scoreLead, sanitizeScoreRules, VIDEO_REPLY_KEY } from '../lib/landingPages/leadScoring.js';

const webm = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]);
const mp4 = Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);

describe('video-response caps stay equal on both sides', () => {
  it('browser and server agree', () => {
    expect(C.VR_MAX_BYTES).toBe(S.MAX_BYTES);
    expect(C.VR_MAX_SECONDS).toBe(S.MAX_SECONDS);
    expect(C.VR_ALLOWED_MIME).toEqual([...S.ALLOWED_MIME]);
    expect(C.VR_BUCKET).toBe(S.BUCKET);
    expect(C.VR_COMPONENT).toBe(S.COMPONENT_TYPE);
    expect(C.VR_STATUSES).toEqual([...S.STATUSES]);
  });
  it('a 120 s take at the recorder bitrates fits the size cap', () => {
    const bytes = ((C.VR_RECORDER_OPTIONS.videoBitsPerSecond + C.VR_RECORDER_OPTIONS.audioBitsPerSecond) / 8) * 120;
    expect(bytes).toBeLessThan(S.MAX_BYTES);
  });
});

describe('mime and file sniffing', () => {
  it('normalises codecs and refuses other types', () => {
    expect(S.normalizeMime('video/webm;codecs=vp8,opus')).toBe('video/webm');
    expect(S.normalizeMime('VIDEO/MP4')).toBe('video/mp4');
    expect(S.normalizeMime('video/avi')).toBeNull();
    expect(S.normalizeMime('')).toBeNull();
  });
  it('reads the real type from the first bytes', () => {
    expect(S.sniffMime(webm)).toBe('video/webm');
    expect(S.sniffMime(mp4)).toBe('video/mp4');
    expect(S.sniffMime(Uint8Array.from([0x4d, 0x5a, 0x90, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull(); // an .exe renamed to .webm
    expect(S.sniffMime(new Uint8Array(2))).toBeNull();
  });
});

describe('server caps', () => {
  const ok = { size: 1_000_000, durationS: 30, mime: 'video/webm', sniffed: 'video/webm', pageSeconds: 60 };
  it('accepts a normal take', () => expect(S.checkCaps(ok)).toBeNull());
  it('rejects a type mismatch, empty, oversize and over-length takes', () => {
    expect(S.checkCaps({ ...ok, mime: null })?.status).toBe(415);
    expect(S.checkCaps({ ...ok, sniffed: 'video/mp4' })?.status).toBe(415);
    expect(S.checkCaps({ ...ok, sniffed: null })?.status).toBe(415);
    expect(S.checkCaps({ ...ok, size: 0 })?.status).toBe(400);
    expect(S.checkCaps({ ...ok, size: S.MAX_BYTES })).toBeNull();
    expect(S.checkCaps({ ...ok, size: S.MAX_BYTES + 1 })?.status).toBe(413);
    expect(S.checkCaps({ ...ok, durationS: 63 })).toBeNull(); // 3 s of slack
    expect(S.checkCaps({ ...ok, durationS: 64 })?.status).toBe(413);
    expect(S.checkCaps({ ...ok, durationS: 200, pageSeconds: 500 })?.status).toBe(413); // never above 120 + slack
  });
  it('clamps the page setting', () => {
    expect(S.clampPageSeconds(5)).toBe(30);
    expect(S.clampPageSeconds(999)).toBe(120);
    expect(S.clampPageSeconds('x')).toBe(60);
    expect(S.clampPageSeconds(45)).toBe(45);
    expect(C.clampSeconds(5)).toBe(30);
    expect(C.clampSeconds(undefined)).toBe(60);
  });
});

describe('form fields', () => {
  const get = (o) => (k) => o[k];
  const good = { pageId: 'page00001', consent: 'true', consentText: 'I agree', durationS: '12.34', contactId: 'abc123', name: ' Ann ', email: 'ann@example.com' };
  it('needs consent, wording, a length and a real page id', () => {
    expect(S.parseFields(get(good))).toMatchObject({ ok: true, fields: { pageId: 'page00001', durationS: 12.3, contactId: 'abc123', name: 'Ann' } });
    expect(S.parseFields(get({ ...good, consent: 'false' }))).toMatchObject({ ok: false, status: 400 });
    expect(S.parseFields(get({ ...good, consent: undefined }))).toMatchObject({ ok: false });
    expect(S.parseFields(get({ ...good, consentText: '  ' }))).toMatchObject({ ok: false });
    expect(S.parseFields(get({ ...good, durationS: '0' }))).toMatchObject({ ok: false });
    expect(S.parseFields(get({ ...good, durationS: 'NaN' }))).toMatchObject({ ok: false });
    expect(S.parseFields(get({ ...good, pageId: '../x' }))).toMatchObject({ ok: false, status: 404 });
    expect(S.parseFields(get({ ...good, email: 'not an email' }))).toMatchObject({ ok: false });
  });
  it('drops an odd contact id and blank optional fields', () => {
    const r = S.parseFields(get({ ...good, contactId: '<script>', name: '', email: '' }));
    expect(r.fields).toMatchObject({ contactId: null, name: null, email: null });
  });
});

describe('page lookup, paths and the live window', () => {
  it('finds the component anywhere in the editor data and ignores pages without it', () => {
    const cfg = { editor: { content: [{ type: 'Hero', props: {} }, { type: 'Grid', props: { items: [{ type: 'VideoResponse', props: { maxSeconds: 45 } }] } }] } };
    expect(S.findVideoResponseProps(cfg)).toEqual({ maxSeconds: 45 });
    expect(S.findVideoResponseProps({ editor: { content: [{ type: 'Hero', props: {} }] } })).toBeNull();
    expect(S.findVideoResponseProps(null)).toBeNull();
    const cyc = { type: 'x' }; cyc.self = cyc;
    expect(S.findVideoResponseProps(cyc)).toBeNull(); // bounded, no stack overflow
  });
  it('builds and checks storage paths', () => {
    const p = S.storagePathFor('page00001', 'video/mp4', 'AbC-123-def-4567');
    expect(p).toMatch(/^page00001\/[A-Za-z0-9]+\.mp4$/);
    expect(S.isSafePath(p.toLowerCase(), 'page00001')).toBe(true);
    expect(S.isSafePath('page00002/abcdefgh.mp4', 'page00001')).toBe(false);
    expect(S.isSafePath('page00001/../other/abcdefgh.mp4', 'page00001')).toBe(false);
    expect(S.isSafePath('page00001/abcdefgh.exe', 'page00001')).toBe(false);
  });
  it('applies the same live window as landing_page_is_live', () => {
    const now = Date.parse('2026-12-16T12:00:00Z');
    expect(S.isPageLive({ published: true }, now)).toBe(true);
    expect(S.isPageLive({ published: false }, now)).toBe(false);
    expect(S.isPageLive({ published: true, go_live_at: '2026-12-17T00:00:00Z' }, now)).toBe(false);
    expect(S.isPageLive({ published: true, expires_at: '2026-12-16T12:00:00Z' }, now)).toBe(false);
    expect(S.isPageLive({ published: true, go_live_at: '2026-12-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z' }, now)).toBe(true);
    expect(S.isPageLive(null, now)).toBe(false);
  });
  it('validates reply ids', () => {
    expect(S.RESPONSE_ID.test('0b9d6f1e-2a3c-4d5e-8f70-123456789abc')).toBe(true);
    expect(S.RESPONSE_ID.test('1; drop table')).toBe(false);
  });
});

describe('browser take check', () => {
  it('mirrors the server', () => {
    expect(C.takeProblem({ size: 1000, durationS: 20, mime: 'video/webm;codecs=vp8', maxSeconds: 60 })).toBe('');
    expect(C.takeProblem({ size: 1000, durationS: 20, mime: 'image/png', maxSeconds: 60 })).toMatch(/WebM or MP4/);
    expect(C.takeProblem({ size: C.VR_MAX_BYTES + 1, durationS: 20, mime: 'video/mp4', maxSeconds: 60 })).toMatch(/50 MB/);
    expect(C.takeProblem({ size: 10, durationS: 100, mime: 'video/mp4', maxSeconds: 60 })).toMatch(/60 seconds/);
    expect(C.takeProblem({ size: 10, durationS: 0.2, mime: 'video/mp4', maxSeconds: 60 })).toMatch(/too short/);
  });
  it('words camera problems plainly', () => {
    expect(C.cameraProblem({ name: 'NotAllowedError' }, { hasMediaDevices: true, hasRecorder: true })).toMatch(/blocked/);
    expect(C.cameraProblem({ name: 'NotFoundError' }, { hasMediaDevices: true, hasRecorder: true })).toMatch(/No camera/);
    expect(C.cameraProblem(null, { hasMediaDevices: false, hasRecorder: true })).toMatch(/cannot record/);
    expect(C.cameraProblem({ name: 'Weird' }, { hasMediaDevices: true, hasRecorder: true })).toMatch(/choose a video file/);
  });
});

describe('lead scoring rule', () => {
  it('"Sent a video reply" adds its points only for a lead flagged by the Leads tab', () => {
    const rules = sanitizeScoreRules([{ id: 'v', type: 'video_reply', points: 30 }]);
    expect(rules).toHaveLength(1);
    expect(scoreLead({ EMAIL: 'a@acme.io', [VIDEO_REPLY_KEY]: 'yes' }, rules).score).toBe(30);
    expect(scoreLead({ EMAIL: 'a@acme.io' }, rules).score).toBe(0);
    expect(scoreLead({ [VIDEO_REPLY_KEY]: 'no' }, rules).score).toBe(0);
    expect(scoreLead({ [VIDEO_REPLY_KEY]: 'yes' }, rules).reasons[0].text).toContain('video reply');
  });
});
