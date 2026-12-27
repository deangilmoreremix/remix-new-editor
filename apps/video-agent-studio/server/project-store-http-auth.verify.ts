import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import {
  hostedShellNavigationAuthorized,
  projectStoreHttpAuthorized,
  projectStoreReadAuthorized,
  resetProjectStoreHttpAuthForTests,
  trustedLoopback,
} from './project-store-http-auth.ts';

function request(options: {
  host?: string;
  origin?: string;
  remoteAddress?: string;
  secFetchSite?: string;
  method?: string;
  url?: string;
  mode?: string;
  dest?: string;
} = {}): IncomingMessage {
  const headers: Record<string, string> = { host: options.host ?? 'localhost:5199' };
  if (options.origin !== undefined) headers.origin = options.origin;
  if (options.secFetchSite !== undefined) headers['sec-fetch-site'] = options.secFetchSite;
  if (options.mode !== undefined) headers['sec-fetch-mode'] = options.mode;
  if (options.dest !== undefined) headers['sec-fetch-dest'] = options.dest;
  return {
    method: options.method ?? 'GET',
    url: options.url ?? '/',
    headers,
    socket: { remoteAddress: options.remoteAddress ?? '127.0.0.1' },
  } as unknown as IncomingMessage;
}

resetProjectStoreHttpAuthForTests();

for (const host of ['LOCALHOST', '127.0.0.1:5199', '[::1]', '[::1]:65535']) {
  assert.equal(trustedLoopback(request({ host })), true, host);
}
for (const host of ['', 'rebound.example:5199', '[::1].example:5199', 'localhost:invalid', '127.0.0.1:65536']) {
  assert.equal(trustedLoopback(request({ host })), false, host);
}
assert.equal(trustedLoopback(request({ remoteAddress: '192.0.2.1' })), false);

// ── WRITE authorization: loopback + same-origin + browser-enforced ──────────
assert.equal(projectStoreHttpAuthorized(request({
  origin: 'http://localhost:5199',
  secFetchSite: 'same-origin',
})), true, 'same-origin loopback editor request may write');
assert.equal(projectStoreHttpAuthorized(request({
  origin: 'http://127.0.0.1:5199',
  secFetchSite: 'same-origin',
  host: '127.0.0.1:5199',
})), true, '127.0.0.1 loopback editor request may write');
assert.equal(projectStoreHttpAuthorized(request({
  origin: 'http://localhost:5202',
  secFetchSite: 'same-origin',
  host: 'localhost:5202',
})), true, 'other local dev ports may write');
assert.equal(projectStoreHttpAuthorized(request({
  origin: 'http://localhost:5199',
  secFetchSite: 'same-origin',
  remoteAddress: '192.168.1.10',
})), false, 'writes must stay loopback-only on the socket');
assert.equal(projectStoreHttpAuthorized(request({
  origin: 'http://evil.test',
  secFetchSite: 'same-origin',
})), false, 'a cross-origin page must not write (Origin mismatch)');
assert.equal(projectStoreHttpAuthorized(request({
  origin: 'http://localhost:5199',
  secFetchSite: 'cross-site',
})), false, 'cross-site form posts must not write (Sec-Fetch-Site enforced)');
assert.equal(projectStoreHttpAuthorized(request({
  origin: 'http://localhost:5199',
  secFetchSite: 'none',
})), true, 'a browser-enforced same-origin request with direct-navigation marker may write');
assert.equal(projectStoreHttpAuthorized(request({
  origin: 'http://localhost:5199',
})), false, 'missing Sec-Fetch-Site never authorizes writes');
assert.equal(projectStoreHttpAuthorized(request({
  origin: 'http://localhost:5199',
  secFetchSite: 'same-origin',
  remoteAddress: '::1',
})), true, 'IPv6 loopback writes are trusted');
assert.equal(projectStoreHttpAuthorized(request({})), false,
  'missing headers never authorize writes');

// ── READ authorization: loopback + browser-enforced (no Origin needed) ──────
assert.equal(projectStoreReadAuthorized(request({ secFetchSite: 'same-origin' })), true,
  'same-origin browser request may read');
assert.equal(projectStoreReadAuthorized(request({ secFetchSite: 'same-origin', host: '127.0.0.1:5202' })), true,
  '127.0.0.1 host may read');
assert.equal(projectStoreReadAuthorized(request({ secFetchSite: 'same-origin', host: 'localhost:5202' })), true,
  'other dev ports may read');
assert.equal(projectStoreReadAuthorized(request({ secFetchSite: 'none' })), true,
  'direct local navigation (curl) may read');
assert.equal(projectStoreReadAuthorized(request({ secFetchSite: 'cross-site' })), false,
  'cross-site pages must not read (Sec-Fetch-Site enforced)');
assert.equal(projectStoreReadAuthorized(request({ secFetchSite: 'same-origin', remoteAddress: '192.168.1.10' })), false,
  'read authorization stays loopback-only on the socket');
assert.equal(projectStoreReadAuthorized(request({})), false,
  'missing Sec-Fetch-Site never authorizes reads');

// ── [smartvideo] Hosted editor (Beam): OPENCHATCUT_EDITOR_URL trusts that host ──
const hostedUrl = 'https://smartchat-test-5199.app.beam.cloud';
const hostedHost = 'smartchat-test-5199.app.beam.cloud';
const previousEditorUrl = process.env.OPENCHATCUT_EDITOR_URL;
try {
  delete process.env.OPENCHATCUT_EDITOR_URL;
  assert.equal(projectStoreHttpAuthorized(request({
    host: hostedHost, origin: hostedUrl, secFetchSite: 'same-origin',
  })), false, 'a public host is rejected while OPENCHATCUT_EDITOR_URL is unset');

  process.env.OPENCHATCUT_EDITOR_URL = hostedUrl;
  assert.equal(projectStoreHttpAuthorized(request({
    host: hostedHost, origin: hostedUrl, secFetchSite: 'same-origin',
  })), true, 'the configured editor host may write, relayed over loopback');
  assert.equal(projectStoreHttpAuthorized(request({
    host: hostedHost, origin: 'https://evil.example', secFetchSite: 'same-origin',
  })), false, 'a mismatched Origin is still rejected');
  assert.equal(projectStoreHttpAuthorized(request({
    host: hostedHost, origin: hostedUrl, secFetchSite: 'cross-site',
  })), false, 'cross-site requests are still rejected');
  assert.equal(projectStoreHttpAuthorized(request({
    host: hostedHost, origin: hostedUrl, secFetchSite: 'same-origin', remoteAddress: '203.0.113.7',
  })), false, 'the socket must still be loopback');
  assert.equal(projectStoreHttpAuthorized(request({
    host: 'other.app.beam.cloud', origin: 'https://other.app.beam.cloud', secFetchSite: 'same-origin',
  })), false, 'only the configured host is trusted, not its neighbours');
  assert.equal(projectStoreHttpAuthorized(request({
    origin: 'http://localhost:5199', secFetchSite: 'same-origin',
  })), true, 'loopback hosts keep working when a hosted URL is configured');

  // The SmartVideo parent page navigates an <iframe> to the hosted editor: a cross-site document request.
  const nav = (o: Parameters<typeof request>[0] = {}) => request({
    host: hostedHost, secFetchSite: 'cross-site', mode: 'navigate', dest: 'iframe', ...o,
  });
  assert.equal(hostedShellNavigationAuthorized(nav()), true, 'the hosted iframe navigation to / is allowed');
  assert.equal(hostedShellNavigationAuthorized(nav({ url: '/index.html', dest: 'document' })), true, 'index.html as a document');
  assert.equal(hostedShellNavigationAuthorized(nav({ method: 'HEAD' })), true, 'HEAD of the shell');
  assert.equal(hostedShellNavigationAuthorized(nav({ url: '/index.html?x=1' })), true, 'a query string on the shell is fine');
  assert.equal(hostedShellNavigationAuthorized(nav({ url: '//index.html' })), false, '//index.html is not the shell');
  assert.equal(hostedShellNavigationAuthorized(nav({ url: '/\\index.html' })), false, 'a backslash spelling is not the shell');
  assert.equal(hostedShellNavigationAuthorized(nav({ url: '//' })), false, '// is not the shell');
  assert.equal(hostedShellNavigationAuthorized(nav({ url: '/./index.html' })), false, 'dot segments are not the shell');
  assert.equal(hostedShellNavigationAuthorized(nav({ url: '/api/projects' })), false, 'API paths are not navigations to allow');
  assert.equal(hostedShellNavigationAuthorized(nav({ url: '/media?path=/etc/passwd' })), false, 'media reads stay blocked');
  assert.equal(hostedShellNavigationAuthorized(nav({ method: 'POST' })), false, 'writes are never allowed this way');
  assert.equal(hostedShellNavigationAuthorized(nav({ mode: 'cors' })), false, 'a cross-site fetch is not a navigation');
  assert.equal(hostedShellNavigationAuthorized(nav({ dest: 'script' })), false, 'cross-site script loads stay blocked');
  assert.equal(hostedShellNavigationAuthorized(nav({ dest: 'empty' })), false, 'cross-site fetch() stays blocked');
  assert.equal(hostedShellNavigationAuthorized(nav({ origin: hostedUrl })), false, 'a request carrying Origin is not a plain navigation');
  assert.equal(hostedShellNavigationAuthorized(nav({ remoteAddress: '203.0.113.7' })), false, 'the socket must still be loopback');
  assert.equal(hostedShellNavigationAuthorized(nav({ host: 'other.app.beam.cloud' })), false, 'only the configured host');
  assert.equal(hostedShellNavigationAuthorized(request({ origin: undefined, secFetchSite: 'cross-site', mode: 'navigate', dest: 'iframe' })), false,
    'a loopback host is not a hosted navigation');
  delete process.env.OPENCHATCUT_EDITOR_URL;
  assert.equal(hostedShellNavigationAuthorized(nav()), false, 'nothing is allowed while OPENCHATCUT_EDITOR_URL is unset');
  process.env.OPENCHATCUT_EDITOR_URL = hostedUrl;
} finally {
  if (previousEditorUrl === undefined) delete process.env.OPENCHATCUT_EDITOR_URL;
  else process.env.OPENCHATCUT_EDITOR_URL = previousEditorUrl;
}

resetProjectStoreHttpAuthForTests();

console.log('project store HTTP trust verification passed');
