import { describe, expect, it } from 'vitest';
import {
  BRIDGE_PROTOCOL_VERSION, NonceCache, findForbiddenContent, isSpendAuthorization, normalizeOrigin, parseEnvelope, urlSchemeOf, validatePayload,
} from '../src/protocol';
import { envelope, rows, startPayload } from './helpers';

const guard = (v: unknown, schemes: string[] = ['https']) => findForbiddenContent(v, 'payload', { allowedSchemes: schemes });

describe('content guard', () => {
  it('accepts plain data and https links', () => {
    expect(guard({ rows: [{ businessName: 'Acme 50% off: today', logoUrl: 'https://cdn.example.com/a.png?w=100' }], n: 3, ok: true, none: null })).toBeNull();
  });

  it.each(['apiKey', 'api_key', 'x-api-key', 'Authorization', 'password', 'client_secret', 'accessToken', 'muapiKey', 'privateKey', 'token', 'key'])(
    'rejects a secret-named key: %s', (key) => {
      expect(guard({ rows: [{ [key]: 'v' }] })).toMatchObject({ code: 'secret-key' });
    });

  it.each([
    'sk-abcdefghijklmnopqrstuvwxyz123456',
    'Bearer abcdef.ghijkl',
    'AKIAABCDEFGHIJKLMNOP',
    'ghp_abcdefghijklmnopqrstuvwxyz0123',
    'xoxb-1234567890-abcdefghij',
    'AIzaSyA-abcdefghijklmnopqrstuvwxyz0123456',
    'sk_live_abcdefghijklmnop1234',
    '-----BEGIN PRIVATE KEY-----',
    'eyJhbGciOiJFZERTQSJ9.eyJpc3MiOiJhIn0.c2ln',
  ])('rejects a key-shaped value: %s', (value) => {
    expect(guard({ note: value })).toMatchObject({ code: 'secret-value' });
  });

  it('rejects credentials hidden in a URL query', () => {
    expect(guard({ u: 'https://cdn.example.com/a.png?api_key=abc123' })).toMatchObject({ code: 'secret-value' });
    expect(guard({ u: 'https://cdn.example.com/a.png?x=1&access_token=abc' })).toMatchObject({ code: 'secret-value' });
  });

  it.each(['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\tscript:alert(1)', ' \u200bjavascript:1', 'data:text/html;base64,AAAA', 'http://example.com/a.png', 'file:///etc/passwd', 'ftp://x/y', 'blob:https://smartvid.app/1', 'custom://x', 'vbscript:x'])(
    'rejects a non-allowed scheme inbound: %s', (value) => {
      expect(guard({ u: value })).toMatchObject({ code: 'bad-scheme' });
    });

  it('allows blob: only where the caller allows it (host -> Postmill)', () => {
    expect(guard({ u: 'blob:https://smartvid.app/1' }, ['https', 'blob'])).toBeNull();
    expect(guard({ u: 'javascript:1' }, ['https', 'blob'])).toMatchObject({ code: 'bad-scheme' });
  });

  it('treats ordinary text containing a colon as text', () => {
    expect(guard({ t: 'Offer: free shipping', u: 'mailto:hi@example.com', p: 'Tel: +1 555' })).toBeNull();
    expect(urlSchemeOf('Offer: 50%')).toBeNull();
  });

  it('rejects functions, symbols, accessors, class instances and prototype keys', () => {
    expect(guard({ f: () => 1 })).toMatchObject({ code: 'function' });
    expect(guard({ s: Symbol('x') })).toMatchObject({ code: 'function' });
    expect(guard({ get a() { return 1; } })).toMatchObject({ code: 'function' });
    expect(guard({ d: new Date() })).toMatchObject({ code: 'bad-structure' });
    expect(guard({ b: new Blob(['x']) })).toMatchObject({ code: 'bad-structure' });
    expect(guard(JSON.parse('{"__proto__": {"x": 1}}'))).toMatchObject({ code: 'bad-structure' });
    expect(guard({ c: { constructor: 1 } })).toMatchObject({ code: 'bad-structure' });
    expect(guard({ n: Infinity })).toMatchObject({ code: 'bad-structure' });
    expect(guard({ n: 1n })).toMatchObject({ code: 'bad-structure' });
  });

  it('bounds depth and size', () => {
    let deep: unknown = 'x';
    for (let i = 0; i < 20; i++) deep = { a: deep };
    expect(guard(deep)).toMatchObject({ code: 'too-large' });
    expect(guard(Array.from({ length: 25_000 }, () => 1))).toMatchObject({ code: 'too-large' });
  });

  it('reports where the problem is', () => {
    expect(guard({ rows: [{}, { logoUrl: 'http://x/y.png' }] })).toEqual({ code: 'bad-scheme', path: 'payload.rows[1].logoUrl' });
  });
});

describe('envelope parsing', () => {
  const now = 1_800_000_000_000;
  const good = () => envelope('start-batch', startPayload(), { now });
  const parse = (d: unknown, over: Partial<Parameters<typeof parseEnvelope>[1]> = {}) => parseEnvelope(d, { direction: 'to-host', now, ...over });

  it('accepts a well-formed message', () => {
    const r = parse(good());
    expect(r.ok).toBe(true);
  });

  it('rejects non-objects, wrong version, unknown type, wrong direction, unknown app', () => {
    expect(parse('hi')).toMatchObject({ code: 'bad-envelope' });
    expect(parse(null)).toMatchObject({ code: 'bad-envelope' });
    expect(parse([])).toMatchObject({ code: 'bad-envelope' });
    expect(parse({ ...good(), v: 2 })).toMatchObject({ code: 'bad-version' });
    expect(parse({ ...good(), type: 'explode' })).toMatchObject({ code: 'unknown-type' });
    expect(parse({ ...good(), type: 'progress' })).toMatchObject({ code: 'bad-direction' });
    expect(parse(good(), { direction: 'to-postmill' })).toMatchObject({ code: 'bad-direction' });
    expect(parse({ ...good(), appId: 'evil' })).toMatchObject({ code: 'unknown-app' });
  });

  it('rejects stray envelope fields', () => {
    expect(parse({ ...good(), extra: 1 })).toMatchObject({ code: 'bad-envelope' });
  });

  it('rejects expired and too-far-ahead expiry', () => {
    expect(parse({ ...good(), expiresAt: now - 1 })).toMatchObject({ code: 'expired' });
    expect(parse({ ...good(), expiresAt: now + 61_000 })).toMatchObject({ code: 'expiry-too-far' });
    expect(parse({ ...good(), expiresAt: 'soon' })).toMatchObject({ code: 'expired' });
    expect(parse({ ...good(), expiresAt: undefined })).toMatchObject({ code: 'expired' });
  });

  it('rejects malformed batch ids and nonces', () => {
    expect(parse({ ...good(), batchId: 'short' })).toMatchObject({ code: 'bad-batch-id' });
    expect(parse({ ...good(), batchId: 'has spaces in it!' })).toMatchObject({ code: 'bad-batch-id' });
    expect(parse({ ...good(), nonce: 'tiny' })).toMatchObject({ code: 'bad-nonce' });
    expect(parse({ ...good(), nonce: undefined })).toMatchObject({ code: 'bad-nonce' });
  });

  it('runs the content guard on the payload (secret, scheme)', () => {
    const withKey = envelope('start-batch', startPayload({ rows: rows(1, { logoUrl: 'sk-abcdefghijklmnopqrstuvwxyz1234' }) }), { now });
    expect(parse(withKey)).toMatchObject({ code: 'forbidden-content' });
    const withHttp = envelope('start-batch', startPayload({ rows: rows(1, { logoUrl: 'http://cdn.example.com/a.png' }) }), { now });
    expect(parse(withHttp)).toMatchObject({ code: 'forbidden-content' });
    const injected = { ...good(), payload: { ...startPayload(), apiKey: 'x' } };
    expect(parse(injected)).toMatchObject({ code: 'forbidden-content' });
  });

  it('does not mistake a random nonce or batch id for key material', () => {
    // A nonce that starts like an OpenAI key is a valid nonce; only payloads are scanned for key shapes.
    const env = { ...good(), nonce: 'sk-aaaaaaaaaaaaaaaaaaaaaaaa', batchId: 'AKIAABCDEFGHIJKLMNOP' };
    expect(parse(env).ok).toBe(true);
  });

  it('only lets the capabilities token carry a JWT', () => {
    const caps = {
      token: 'eyJhbGciOiJFZERTQSJ9.eyJpc3MiOiJhIn0.c2ln', tokenExpiresAt: now + 1000, aspectRatios: ['16:9'], modes: { free: true, hybrid: false, full: false },
      fields: [{ target: 'businessName', label: 'Business name', kind: 'text', required: true }], masters: [{ id: 'm', label: 'M' }], maxRows: 200,
    };
    const env = { v: BRIDGE_PROTOCOL_VERSION, type: 'capabilities', appId: 'smartvid', batchId: 'batch_0123456789', nonce: 'n'.repeat(20), expiresAt: now + 5000, payload: caps };
    expect(parse(env, { direction: 'to-postmill' }).ok).toBe(true);
    const sneaky = { ...env, payload: { ...caps, masters: [{ id: 'm', label: 'eyJhbGciOiJFZERTQSJ9.eyJpc3MiOiJhIn0.c2ln' }] } };
    expect(parse(sneaky, { direction: 'to-postmill' })).toMatchObject({ code: 'forbidden-content' });
    // ...and a host -> Postmill message cannot carry a token under any other type.
    const prog = { ...env, type: 'progress', payload: { state: 'idle', counts: { rows: 0, ready: 0, invalid: 0, duplicates: 0, rendered: 0, failed: 0, cancelled: 0, queued: 0 }, token: 'x' } };
    expect(parse(prog, { direction: 'to-postmill' })).toMatchObject({ code: 'forbidden-content' });
  });

  it('validates payload shapes', () => {
    expect(validatePayload('start-batch', startPayload())).toBeNull();
    expect(validatePayload('start-batch', startPayload({ rows: [] }))).toMatch(/rows/);
    expect(validatePayload('start-batch', startPayload({ rows: rows(201) }))).toMatch(/rows/);
    expect(validatePayload('start-batch', startPayload({ aspectRatios: ['4:5' as never] }))).toMatch(/aspect/);
    expect(validatePayload('start-batch', startPayload({ aspectRatios: ['16:9', '16:9'] }))).toMatch(/aspect/);
    expect(validatePayload('start-batch', startPayload({ mode: 'turbo' as never }))).toMatch(/mode/);
    expect(validatePayload('start-batch', startPayload({ fieldMap: { a: 'nope' as never } }))).toMatch(/fieldMap/);
    expect(validatePayload('start-batch', startPayload({ fieldMap: { a: 'headline', b: 'headline' } }))).toMatch(/unique/);
    expect(validatePayload('start-batch', startPayload({ rows: [{ businessName: 5 as never }] }))).toMatch(/cells/);
    expect(validatePayload('start-batch', startPayload({ rows: [{ businessName: 'x'.repeat(3000) }] }))).toMatch(/cells/);
    expect(validatePayload('cancel', {})).toBeNull();
    expect(validatePayload('cancel', { x: 1 })).toMatch(/no payload/);
    expect(validatePayload('retry-row', { rowIndex: 2, aspect: '9:16' })).toBeNull();
    expect(validatePayload('retry-row', { rowIndex: -1 })).toMatch(/retry/);
    expect(validatePayload('row-done', { rowIndex: 0, aspect: '16:9', status: 'done', label: 'x' })).toMatch(/delivery/);
    expect(validatePayload('row-done', { rowIndex: 0, aspect: '16:9', status: 'done', label: 'x', delivery: { kind: 'uploaded', url: 'blob:https://a/1', mimeType: 'video/mp4', extension: 'mp4', bytes: 1 } })).toMatch(/delivery/);
  });

  it('knows a spend authorization when it sees one', () => {
    expect(isSpendAuthorization({ approved: true, maxJobs: 3, maxSpendUsd: 1.5 })).toBe(true);
    for (const bad of [null, {}, { approved: false, maxJobs: 3, maxSpendUsd: 1 }, { approved: true, maxJobs: 0, maxSpendUsd: 1 }, { approved: true, maxJobs: 1.5, maxSpendUsd: 1 }, { approved: true, maxJobs: 1, maxSpendUsd: 0 }, { approved: true, maxJobs: 1, maxSpendUsd: NaN }, { approved: 'yes', maxJobs: 1, maxSpendUsd: 1 }]) {
      expect(isSpendAuthorization(bad)).toBe(false);
    }
  });
});

describe('nonce cache and origins', () => {
  it('refuses a second sighting until the entry would have expired, and fails closed when full', () => {
    const c = new NonceCache(2);
    expect(c.reserve('a', 100, 10)).toBe(true);
    expect(c.reserve('a', 100, 10)).toBe('replay');
    expect(c.reserve('b', 100, 10)).toBe(true);
    expect(c.reserve('c', 100, 10)).toBe('full');
    expect(c.reserve('c', 300, 200)).toBe(true); // expired entries are reclaimed
    expect(c.size).toBeLessThanOrEqual(2);
  });

  it('accepts only exact origins', () => {
    expect(normalizeOrigin('https://smartvid.app')).toBe('https://smartvid.app');
    expect(normalizeOrigin('http://localhost:4200')).toBe('http://localhost:4200');
    for (const bad of ['*', 'null', 'https://smartvid.app/', 'https://smartvid.app/path', 'http://smartvid.app', 'https://*.smartvid.app', 'javascript:1', '', 'https://user@smartvid.app']) {
      expect(normalizeOrigin(bad)).toBeNull();
    }
  });
});

describe('dialog gaps: status, retry-all, features, downloadUrl', () => {
  const delivery = (over: Record<string, unknown> = {}) => ({ kind: 'uploaded', url: 'https://cdn.example.com/storage/v1/object/public/b/a.mp4', mimeType: 'video/mp4', extension: 'mp4', bytes: 10, ...over });
  const rowDone = (d: unknown) => validatePayload('row-done', { rowIndex: 0, aspect: '16:9', status: 'done', label: 'A', delivery: d });

  it('status is a Postmill -> host message with an empty payload', () => {
    expect(validatePayload('status', {})).toBeNull();
    expect(validatePayload('status', { x: 1 })).not.toBeNull();
    expect(parseEnvelope(envelope('status', {}), { direction: 'to-host', now: Date.now() }).ok).toBe(true);
    expect(parseEnvelope(envelope('status', {}), { direction: 'to-postmill', now: Date.now() })).toMatchObject({ ok: false, code: 'bad-direction' });
  });

  it('retry-row takes one row or exactly { all: true }', () => {
    expect(validatePayload('retry-row', { rowIndex: 2, aspect: '9:16' })).toBeNull();
    expect(validatePayload('retry-row', { all: true })).toBeNull();
    for (const bad of [{ all: false }, { all: 'yes' }, { all: true, rowIndex: 1 }, {}, { rowIndex: -1 }]) expect(validatePayload('retry-row', bad)).not.toBeNull();
  });

  it('capabilities may carry a known spendRefused code (0148); any other value is refused', () => {
    const caps = (spendRefused: unknown) => ({
      token: 't', tokenExpiresAt: 1, aspectRatios: ['16:9'], modes: { free: true, hybrid: false, full: false }, fields: [], masters: [{ id: 'm', label: 'M' }], maxRows: 10, spendRefused,
    });
    for (const ok of ['daily_cap', 'monthly_cap', 'ledger_unavailable', undefined]) expect(validatePayload('capabilities', caps(ok))).toBeNull();
    for (const bad of ['ledger_not_configured', 'daily', 5, null, { code: 'daily_cap' }, 'Daily cap of $500 reached']) expect(validatePayload('capabilities', caps(bad))).toBe('bad spendRefused');
  });

  it('capabilities may list features (additive); junk is refused', () => {
    const caps = (features: unknown) => ({
      token: 't', tokenExpiresAt: 1, aspectRatios: ['16:9'], modes: { free: true, hybrid: false, full: false }, fields: [], masters: [{ id: 'm', label: 'M' }], maxRows: 10, features,
    });
    expect(validatePayload('capabilities', caps(['status', 'retry-all']))).toBeNull();
    expect(validatePayload('capabilities', caps(undefined))).toBeNull();
    for (const bad of ['status', [1], ['x'.repeat(33)], new Array(17).fill('a')]) expect(validatePayload('capabilities', caps(bad))).toBe('bad features');
  });

  it('a delivery may carry a downloadUrl only for an uploaded file, https, on the same origin as the file', () => {
    expect(rowDone(delivery())).toBeNull();
    expect(rowDone(delivery({ downloadUrl: 'https://cdn.example.com/storage/v1/object/public/b/a.mp4?download=a.mp4' }))).toBeNull();
    for (const downloadUrl of ['https://evil.example.net/a.mp4?download=a.mp4', 'http://cdn.example.com/a.mp4', 'javascript:alert(1)', 'not a url', '']) {
      expect(rowDone(delivery({ downloadUrl })), downloadUrl).toBe('bad delivery');
    }
    expect(rowDone({ ...delivery({ kind: 'blob-url', url: 'blob:https://smartvid.app/1' }), downloadUrl: 'https://smartvid.app/x' })).toBe('bad delivery');
  });

  it('the content guard still refuses a credential smuggled in a downloadUrl', () => {
    const env = { v: 1, type: 'row-done', appId: 'smartvid', batchId: 'batch_0123456789', nonce: 'n'.repeat(18), expiresAt: Date.now() + 10_000, payload: { rowIndex: 0, aspect: '16:9', status: 'done', label: 'A', delivery: delivery({ downloadUrl: 'https://cdn.example.com/a.mp4?download=a.mp4&api_key=abcd' }) } };
    expect(parseEnvelope(env, { direction: 'to-postmill', now: Date.now() })).toMatchObject({ ok: false, code: 'forbidden-content' });
  });
});
