// Scheduling helpers shared by the social-schedule and social-schedule-worker edge functions.
// Pure functions only; no network or database.

import { describe, test, expect } from 'vitest';
import {
  buildPublishBody,
  constantTimeEqual,
  extractYoutubeVideoId,
  isValidTimeZone,
  pickPublishFields,
  pollResultState,
  redact,
  validateCreateRequest,
  validateRunAt,
  validateEditPatch,
  isOwnedMediaPath,
  SCHEDULE_PLATFORMS,
  PUBLISH_ENDPOINTS,
} from '../../supabase/functions/_shared/scheduledPosts.ts';

const NOW = new Date('2026-11-25T15:00:00Z');
const inMinutes = (m) => new Date(NOW.getTime() + m * 60_000).toISOString();

const valid = (overrides = {}) => ({
  client_request_id: 'req_12345678',
  media_url: 'https://cdn.example.com/video.mp4',
  scheduled_for: inMinutes(30),
  time_zone: 'America/New_York',
  muapi_api_key: 'mu_test_key',
  authorize_unattended: true,
  targets: [{ platform: 'youtube', account_id: 42, payload: { title: 'My video', description: 'd', tags: ['a'], privacy: 'public' } }],
  ...overrides,
});

describe('platform list', () => {
  test('only the four supported platforms are schedulable', () => {
    expect([...SCHEDULE_PLATFORMS].sort()).toEqual(['facebook', 'instagram', 'tiktok', 'youtube']);
    expect(Object.keys(PUBLISH_ENDPOINTS).sort()).toEqual(['facebook', 'instagram', 'tiktok', 'youtube']);
  });
});

describe('validateCreateRequest', () => {
  test('accepts a well-formed request', () => {
    const res = validateCreateRequest(valid(), NOW);
    expect(res.ok).toBe(true);
    expect(res.value.targets[0].accountId).toBe(42);
    expect(res.value.thumbnailUrl).toBeNull();
    expect(res.value.timeZone).toBe('America/New_York');
    expect(res.value.muapiKey).toBe('mu_test_key');
  });

  test('accepts Facebook and several destinations in one post', () => {
    const res = validateCreateRequest(valid({
      targets: [
        { platform: 'facebook', account_id: 7, payload: { caption: 'hi', placement: 'reel' } },
        { platform: 'instagram', account_id: 8, payload: { caption: 'hi' } },
      ],
    }), NOW);
    expect(res.ok).toBe(true);
    expect(res.value.targets.map((t) => t.platform)).toEqual(['facebook', 'instagram']);
  });

  test.each([
    ['unknown platform', { targets: [{ platform: 'myspace', account_id: 1, payload: {} }] }],
    ['dropped platform (linkedin)', { targets: [{ platform: 'linkedin', account_id: 1, payload: {} }] }],
    ['non-integer account', { targets: [{ platform: 'facebook', account_id: 'abc', payload: {} }] }],
    ['zero account', { targets: [{ platform: 'facebook', account_id: 0, payload: {} }] }],
    ['no destinations', { targets: [] }],
    ['too many destinations', { targets: Array.from({ length: 9 }, (_, i) => ({ platform: 'facebook', account_id: i + 1, payload: {} })) }],
    ['same account twice', { targets: [{ platform: 'facebook', account_id: 1, payload: {} }, { platform: 'facebook', account_id: 1, payload: {} }] }],
    ['youtube without title', { targets: [{ platform: 'youtube', account_id: 1, payload: {} }] }],
    ['tiktok without title', { targets: [{ platform: 'tiktok', account_id: 1, payload: { title: '  ' } }] }],
    ['http media url', { media_url: 'http://cdn.example.com/v.mp4' }],
    ['javascript url', { media_url: 'javascript:alert(1)' }],
    ['http thumbnail', { thumbnail_url: 'http://cdn.example.com/t.jpg' }],
    ['missing request id', { client_request_id: undefined }],
    ['short request id', { client_request_id: 'abc' }],
    ['bad time zone', { time_zone: 'Mars/Olympus' }],
    ['not a date', { scheduled_for: 'tomorrow' }],
    ['missing date', { scheduled_for: undefined }],
    ['too soon', { scheduled_for: inMinutes(0.5) }],
    ['in the past', { scheduled_for: inMinutes(-5) }],
    ['beyond 90 days', { scheduled_for: new Date(NOW.getTime() + 91 * 86400_000).toISOString() }],
    ['too many hashtags', { hashtags: Array.from({ length: 31 }, (_, i) => `t${i}`) }],
    ['key without consent', { authorize_unattended: false }],
    ['key with consent missing', { authorize_unattended: undefined }],
    ['blank key', { muapi_api_key: '   ' }],
    ['oversized key', { muapi_api_key: 'k'.repeat(300) }],
  ])('rejects %s', (_label, overrides) => {
    expect(validateCreateRequest(valid(overrides), NOW).ok).toBe(false);
  });

  test('image media cannot go to video-only platforms', () => {
    const res = validateCreateRequest(valid({ media_type: 'image' }), NOW);
    expect(res.ok).toBe(false);
  });

  test('exactly one minute ahead and exactly 90 days ahead are accepted', () => {
    expect(validateCreateRequest(valid({ scheduled_for: inMinutes(1) }), NOW).ok).toBe(true);
    expect(validateCreateRequest(valid({ scheduled_for: new Date(NOW.getTime() + 90 * 86400_000).toISOString() }), NOW).ok).toBe(true);
  });

  test('a request without a key is allowed (an authorized key is already stored)', () => {
    const res = validateCreateRequest(valid({ muapi_api_key: undefined, authorize_unattended: undefined }), NOW);
    expect(res.ok).toBe(true);
    expect(res.value.muapiKey).toBeNull();
  });

  test('the instant is absolute: the same wall clock in another zone is a different instant (DST-safe)', () => {
    // 2027-03-14 02:30 America/New_York does not exist (spring forward); the client resolves it to an instant and sends it.
    const springForward = validateCreateRequest(valid({ scheduled_for: '2027-03-14T07:30:00Z' }), new Date('2027-03-01T00:00:00Z'));
    expect(springForward.ok).toBe(true);
    expect(springForward.value.scheduledFor.toISOString()).toBe('2027-03-14T07:30:00.000Z');
    const withOffset = validateCreateRequest(valid({ scheduled_for: '2027-03-14T09:00:00-04:00' }), new Date('2027-03-01T00:00:00Z'));
    expect(withOffset.value.scheduledFor.toISOString()).toBe('2027-03-14T13:00:00.000Z');
  });

  test('unknown payload fields are dropped', () => {
    const res = validateCreateRequest(valid({
      targets: [{ platform: 'facebook', account_id: 1, payload: { caption: 'ok', placement: 'reel', evil: 'x', media_url: 'https://evil.example/x.mp4' } }],
    }), NOW);
    expect(res.value.targets[0].payload).toEqual({ caption: 'ok', placement: 'reel' });
  });
});

describe('isValidTimeZone', () => {
  test('accepts IANA names and rejects junk', () => {
    expect(isValidTimeZone('Europe/London')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Nope/Zone')).toBe(false);
    expect(isValidTimeZone(5)).toBe(false);
  });
});

describe('pickPublishFields / buildPublishBody', () => {
  test('keeps only the platform allowlist', () => {
    expect(pickPublishFields('facebook', { caption: 'c', placement: 'reel', other: 1 })).toEqual({ caption: 'c', placement: 'reel' });
    expect(pickPublishFields('tiktok', null)).toEqual({});
  });

  test('the request body always carries our account id and media url last', () => {
    const body = buildPublishBody({ platform: 'facebook', account_id: 9, media_url: 'https://cdn.example.com/v.mp4', payload: { caption: 'c', account_id: 1 } });
    expect(body).toEqual({ caption: 'c', account_id: 9, media_url: 'https://cdn.example.com/v.mp4' });
  });
});

describe('pollResultState', () => {
  test.each([
    ['completed', 'done'], ['SUCCESS', 'done'], ['succeeded', 'done'],
    ['failed', 'failed'], ['error', 'failed'],
    ['cancelled', 'cancelled'], ['canceled', 'cancelled'],
    ['processing', 'pending'], [undefined, 'pending'],
  ])('%s -> %s', (status, expected) => {
    expect(pollResultState({ status })).toBe(expected);
  });
  test('null is pending', () => expect(pollResultState(null)).toBe('pending'));
});

describe('extractYoutubeVideoId', () => {
  test.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://example.com/', null],
    ['', null],
    [undefined, null],
  ])('%s', (input, expected) => {
    expect(extractYoutubeVideoId(input)).toBe(expected);
  });
});

describe('constantTimeEqual / redact', () => {
  test('constantTimeEqual', () => {
    expect(constantTimeEqual('abc123', 'abc123')).toBe(true);
    expect(constantTimeEqual('abc123', 'abc124')).toBe(false);
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);
  });

  test('redact removes the key everywhere and any x-api-key value', () => {
    const out = redact('boom mu_secret_key_123 and again mu_secret_key_123; x-api-key: abcdefgh12345', 'mu_secret_key_123');
    expect(out).not.toContain('mu_secret_key_123');
    expect(out).not.toContain('abcdefgh12345');
    expect(out).toContain('[redacted]');
  });

  test('redact ignores empty secrets', () => {
    expect(redact('plain text', '', null, undefined)).toBe('plain text');
  });
});


describe('uploaded files (durable media)', () => {
  const UUID = '3f2b8c1e-5d4a-4b7e-9a10-0c2d3e4f5a6b';
  const own = (ext = 'mp4') => `user_abc/${UUID}.${ext}`;
  const fromFile = (o = {}) => valid({ media_url: undefined, media_path: own(), ...o });

  test('isOwnedMediaPath accepts only <owner>/<uuid>.<ext> under the caller', () => {
    expect(isOwnedMediaPath(own(), 'user_abc')).toBe(true);
    expect(isOwnedMediaPath(own(), 'user_other')).toBe(false);
    expect(isOwnedMediaPath(`user_abc/../user_other/${UUID}.mp4`, 'user_abc')).toBe(false);
    expect(isOwnedMediaPath('user_abc/x.mp4', 'user_abc')).toBe(false);
    expect(isOwnedMediaPath(undefined, 'user_abc')).toBe(false);
  });

  test('an uploaded video needs no link', () => {
    const res = validateCreateRequest(fromFile({ thumbnail_path: own('jpg') }), NOW, 'user_abc');
    expect(res.ok).toBe(true);
    expect(res.value).toMatchObject({ mediaUrl: null, mediaPath: own(), thumbnailPath: own('jpg') });
  });

  test("another user's file path is refused", () => {
    expect(validateCreateRequest(fromFile(), NOW, 'user_other').ok).toBe(false);
    expect(validateCreateRequest(fromFile({ thumbnail_path: own('jpg') }), NOW, 'user_other').ok).toBe(false);
  });

  test('a path cannot be used without knowing the caller', () => {
    expect(validateCreateRequest(fromFile(), NOW).ok).toBe(false);
  });

  test('nothing to publish is refused up front (an empty timeline creates nothing)', () => {
    for (const media of [{ media_url: undefined }, { media_url: '' }, { media_url: null }]) {
      const res = validateCreateRequest(valid(media), NOW, 'user_abc');
      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/choose a video/i);
    }
  });
});

describe('publish body: Instagram cover', () => {
  const base = { platform: 'instagram', account_id: 3, media_url: 'https://x.example/v.mp4' };
  test("the post's own thumbnail becomes the cover", () => {
    expect(buildPublishBody({ ...base, payload: { caption: 'c' }, thumbnail_url: 'https://x.example/t.jpg' })).toMatchObject({ cover_url: 'https://x.example/t.jpg' });
  });
  test('a hand-typed cover wins', () => {
    expect(buildPublishBody({ ...base, payload: { cover_url: 'https://x.example/mine.jpg' }, thumbnail_url: 'https://x.example/t.jpg' }).cover_url).toBe('https://x.example/mine.jpg');
  });
  test('other platforms never get a cover', () => {
    for (const platform of ['facebook', 'tiktok', 'youtube']) {
      expect(buildPublishBody({ platform, account_id: 3, media_url: 'https://x.example/v.mp4', payload: {}, thumbnail_url: 'https://x.example/t.jpg' })).not.toHaveProperty('cover_url');
    }
  });
});

describe('validateRunAt', () => {
  test('accepts a time inside the window and refuses the edges', () => {
    expect(validateRunAt(inMinutes(30), NOW).ok).toBe(true);
    expect(validateRunAt(inMinutes(0.2), NOW).ok).toBe(false);
    expect(validateRunAt(new Date(NOW.getTime() + 91 * 86400_000).toISOString(), NOW).ok).toBe(false);
    expect(validateRunAt('soon', NOW).ok).toBe(false);
    expect(validateRunAt(12345, NOW).ok).toBe(false);
  });
});

describe('validateEditPatch', () => {
  test('keeps only the platform\'s own fields, trims text and merges booleans', () => {
    const r = validateEditPatch('tiktok', { title: '  Hi  ', disable_comment: true, privacy: 'x', bogus: 1 });
    expect(r).toEqual({ ok: true, value: { title: 'Hi', disable_comment: true } });
  });
  test('YouTube and TikTok must keep a title; a null elsewhere removes the field', () => {
    expect(validateEditPatch('youtube', { title: '' }).ok).toBe(false);
    expect(validateEditPatch('youtube', { title: null }).ok).toBe(false);
    expect(validateEditPatch('instagram', { caption: null })).toEqual({ ok: true, value: { caption: null } });
  });
  test('rejects wrong types, too many tags and non-https covers', () => {
    expect(validateEditPatch('youtube', { title: 5 }).ok).toBe(false);
    expect(validateEditPatch('youtube', { tags: Array(31).fill('a') }).ok).toBe(false);
    expect(validateEditPatch('youtube', { made_for_kids: 'yes' }).ok).toBe(false);
    expect(validateEditPatch('instagram', { cover_url: 'http://x.example/c.jpg' }).ok).toBe(false);
    expect(validateEditPatch('instagram', { cover_url: 'https://x.example/c.jpg' }).ok).toBe(true);
  });
  test('refuses anything that is not an object', () => {
    for (const bad of [null, [], 'x', 3]) expect(validateEditPatch('youtube', bad).ok).toBe(false);
  });
});
