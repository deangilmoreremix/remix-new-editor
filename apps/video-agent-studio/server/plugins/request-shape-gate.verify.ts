import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { requestShapeAllowed } from './request-shape-gate';
import { externalMcpToken } from '../editor-auth';

function req(overrides: Record<string, unknown> = {}): IncomingMessage {
  return {
    method: 'POST',
    url: '/api/keys',
    socket: { remoteAddress: '127.0.0.1' },
    headers: {
      host: '127.0.0.1:5199',
      origin: 'http://127.0.0.1:5199',
      'sec-fetch-site': 'same-origin',
    },
    ...overrides,
  } as unknown as IncomingMessage;
}

const ok = req();
assert.equal(requestShapeAllowed(ok), true, 'same-origin loopback write allowed');

const readOnly = req({ method: 'GET' });
assert.equal(requestShapeAllowed(readOnly), true, 'same-origin reads allowed');
for (const method of ['GET', 'HEAD', 'OPTIONS']) {
  const allowed = (headers: Record<string, string>) => requestShapeAllowed(req({ method, headers }));
  const local = { host: '127.0.0.1:5199' };
  assert.equal(allowed(local), true, 'native local tools');
  assert.equal(allowed({ ...local, 'sec-fetch-site': 'none' }), true);
  assert.equal(allowed({ ...local, origin: 'null' }), false);
  assert.equal(allowed({ ...local, origin: 'http://127.0.0.1:5200' }), false);
  assert.equal(allowed({ ...local, origin: 'https://127.0.0.1:5199' }), false);
  assert.equal(allowed({ host: 'rebound.example:5199' }), false);
  for (const site of ['same-site', 'cross-site', 'unexpected']) {
    assert.equal(allowed({ ...local, 'sec-fetch-site': site }), false);
  }
}

const crossSite = req({ headers: { ...ok.headers, 'sec-fetch-site': 'cross-site' } });
assert.equal(requestShapeAllowed(crossSite), false, 'cross-site write blocked');

const noOrigin = req({ headers: { host: '127.0.0.1:5199', 'sec-fetch-site': 'same-origin' } });
assert.equal(requestShapeAllowed(noOrigin), false, 'write without origin blocked');

const foreignOrigin = req({
  headers: { host: '127.0.0.1:5199', origin: 'http://evil.example', 'sec-fetch-site': 'same-origin' },
});
assert.equal(requestShapeAllowed(foreignOrigin), false, 'foreign origin blocked');

const nonLoopback = req({ socket: { remoteAddress: '10.0.0.5' } });
assert.equal(requestShapeAllowed(nonLoopback), false, 'non-loopback socket blocked');

const bearer = req({ url: '/api/external-mcp/mcp', headers: { authorization: 'Bearer abc' } });
assert.equal(requestShapeAllowed(bearer), false, 'an arbitrary bearer token does not bypass the origin gate');

const scopedElsewhere = req({ headers: { authorization: `Bearer ${externalMcpToken()}` } });
assert.equal(requestShapeAllowed(scopedElsewhere), false, 'the MCP token is scoped to its endpoint');

const externalMcp = req({
  url: '/api/external-mcp/mcp',
  headers: { authorization: `Bearer ${externalMcpToken()}` },
});
assert.equal(requestShapeAllowed(externalMcp), true, 'the exact MCP token reaches its own endpoint');

{
  // [smartvideo] The hosted editor's iframe navigation passes the shape gate; nothing else cross-site does.
  const previous = process.env.OPENCHATCUT_EDITOR_URL;
  process.env.OPENCHATCUT_EDITOR_URL = 'https://smartchat-test-5199.app.beam.cloud';
  try {
    const hosted = { host: 'smartchat-test-5199.app.beam.cloud', 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe' };
    assert.equal(requestShapeAllowed(req({ method: 'GET', url: '/', headers: hosted })), true, 'hosted iframe shell navigation');
    assert.equal(requestShapeAllowed(req({ method: 'GET', url: '/api/keys', headers: hosted })), false, 'hosted API read from another site');
    assert.equal(requestShapeAllowed(req({ method: 'POST', url: '/', headers: hosted })), false, 'hosted cross-site write');
  } finally {
    if (previous === undefined) delete process.env.OPENCHATCUT_EDITOR_URL;
    else process.env.OPENCHATCUT_EDITOR_URL = previous;
  }
}

console.log('request-shape-gate.verify: ok');
