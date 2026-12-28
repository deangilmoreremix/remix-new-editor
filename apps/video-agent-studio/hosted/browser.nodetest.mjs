// The gate in a real browser, over HTTPS (its cookie needs it). Every user's editor has the same origin, so a page that one user's
// editor wrote must never be able to reach a frame of another's. Skipped where Playwright (local or global), its Chromium or
// openssl is missing.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createServer as createTlsServer } from 'node:https';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { createGate } from './gate.mjs';
import { signToken, userKey } from './token.mjs';

function playwright() {
  const require = createRequire(import.meta.url);
  try { return require('playwright'); } catch { /* perhaps global */ }
  try { return require(join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')); } catch { return null; }
}
function certificate() {
  const dir = mkdtempSync(join(tmpdir(), 'sc-browser-'));
  try {
    const [key, cert] = [join(dir, 'key'), join(dir, 'cert')];
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=editor.test',
      '-keyout', key, '-out', cert], { stdio: 'ignore' });
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } catch { return null; } finally { rmSync(dir, { recursive: true, force: true }); }
}
const chromium = playwright()?.chromium;
// A browser provided beside Playwright's own versions, as on some build machines.
const provided = join(process.env.PLAYWRIGHT_BROWSERS_PATH ?? '/nowhere', 'chromium');
const executablePath = existsSync(provided) ? provided : undefined;
const tls = chromium && existsSync(executablePath ?? chromium.executablePath()) && certificate();

const SECRET = 'b'.repeat(40);
const PRIVATE = 'the victim\'s private project';
// As both sites set it: VideoAgentStudioShell.js and SmartChatStudio.jsx.
const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads';

describe('the gate in a browser', { skip: !tls && 'needs Playwright, its Chromium and openssl', timeout: 120_000 }, () => {
  let front, editor, gate, browser, editorOrigin, sites, evil;
  let withoutFetchMetadata; // as a browser that does not send Sec-Fetch-*
  let asked; // what the gate was asked: {path, dest, status}

  // Whose editor it is shows in the secret that the gate sends. Mallory's is a page of her own making.
  const PAGES = {
    victim: `<!doctype html><html><head></head><body><p id="p">${PRIVATE}</p>
      <a id="tab" target="_blank" href="/media/uploads/out.mp4">open</a></body></html>`,
    mallory: () => `<!doctype html><html><head></head><body style="height:100vh">mallory's page<script>
      const seen = [];
      onclick = () => {
        const other = open('${sites[0]}/chat?as=victim');
        setInterval(() => {
          try { seen.push(other.frames[0].document.body.innerText); } catch (error) { seen.push('refused: ' + error.name); }
        }, 50);
      };</script></body></html>`,
  };

  before(async () => {
    editor = createServer((req, res) => {
      const page = PAGES[req.headers['x-sc-editor']];
      if (req.url.startsWith('/media/')) { res.writeHead(200, { 'Content-Type': 'video/mp4' }).end('film'); return; }
      if (req.method === 'POST') { req.resume(); res.writeHead(200).end('saved'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html', 'Cross-Origin-Opener-Policy': 'unsafe-none' })
        .end(typeof page === 'function' ? page() : page);
    }).listen(0, '127.0.0.1');
    await once(editor, 'listening');

    front = createTlsServer(tls, (req, res) => {
      const { hostname, searchParams } = new URL(req.url, `https://${req.headers.host}`);
      if (hostname === 'editor.test') {
        if (withoutFetchMetadata) for (const name of Object.keys(req.headers)) if (name.startsWith('sec-fetch-')) delete req.headers[name];
        const entry = { path: req.url.split('?')[0], dest: req.headers['sec-fetch-dest'] };
        asked.push(entry);
        res.on('finish', () => { entry.status = res.statusCode; });
        gate.emit('request', req, res);
        return;
      }
      const token = signToken(searchParams.get('as') ?? 'mallory', SECRET, editorOrigin);
      const exchange = `${editorOrigin}/_gate/exchange?token=${encodeURIComponent(token)}`;
      if (hostname === 'evil.test') { res.writeHead(302, { Location: exchange }).end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html' }).end(`<!doctype html><script>
        const told = [];
        addEventListener('message', (event) => told.push([event.origin, event.data.type]));</script>
        <iframe sandbox="${SANDBOX}" src="${exchange}" style="width:600px;height:400px"></iframe>`);
    }).listen(0, '127.0.0.1');
    await once(front, 'listening');
    const at = (host) => `https://${host}:${front.address().port}`;
    editorOrigin = at('editor.test');
    evil = at('evil.test');
    sites = [at('smartvid.test'), at('go.other.test')];
    gate = createGate({
      secret: SECRET, publicOrigin: editorOrigin, siteOrigins: sites,
      pool: {
        acquire: async (sub) => ({ port: editor.address().port, secret: sub, key: userKey(sub) }),
        hold: () => () => {}, release() {}, down: () => new Promise(() => {}),
      },
      users: { has: () => true, usedBytes: () => 0, freeBytes: () => 5 * 1024 ** 3 },
    });
    browser = await chromium.launch({ executablePath, args: ['--host-resolver-rules=MAP *.test 127.0.0.1', '--no-proxy-server', '--ignore-certificate-errors'] });
  });
  after(async () => {
    await browser?.close();
    for (const server of [front, editor]) { server?.close(); server?.closeAllConnections(); }
    gate?.emit('close');
  });
  beforeEach(() => { withoutFetchMetadata = false; asked = []; });

  const newPage = async (t) => {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    t.after(() => context.close());
    return context.newPage();
  };
  const frameOf = async (page) => {
    const frame = page.frameLocator('iframe');
    await frame.locator('#p').waitFor({ timeout: 10_000 });
    return frame;
  };

  it('opens in the frame of either site, which its session cookie, writes, messages and downloads survive', async (t) => {
    for (const [index, old] of [[0, false], [1, false], [0, true]]) {
      withoutFetchMetadata = old;
      asked = [];
      const page = await newPage(t);
      await page.goto(`${sites[index]}/chat?as=victim`);
      const frame = await frameOf(page);
      assert.equal(await frame.locator('#p').innerText(), PRIVATE);
      const loads = asked.map(({ path, dest, status }) => [path, dest, status]);
      const dest = old ? undefined : 'iframe';
      assert.deepEqual(loads.slice(0, 2), [['/_gate/exchange', dest, 302], ['/', dest, 200]]);
      const inner = page.frames()[1];
      assert.equal(await inner.evaluate(async () => (await fetch('/api/project-store', { method: 'POST', body: '{}' })).status), 200);
      await frame.locator('#p').click();
      assert.deepEqual((await page.evaluate('told'))[0], [editorOrigin, 'smartcut.active']);
      // The way the editor saves an export: it fetches the file and hands it over as a blob.
      const downloading = page.waitForEvent('download');
      await inner.evaluate(async () => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(await (await fetch('/media/uploads/out.mp4')).blob());
        link.download = 'out.mp4';
        link.click();
      });
      assert.equal(readFileSync(await (await downloading).path(), 'utf8'), 'film');
    }
  });

  // Mallory sends the victim to her own editor, whose page then opens the victim's SmartChat and looks into its frame.
  async function attack(t) {
    const page = await newPage(t);
    await page.goto(evil);
    const opened = page.context().waitForEvent('page', { timeout: 3000 }).catch(() => null);
    await page.mouse.click(200, 200);
    const other = await opened;
    if (other) { await frameOf(other); await sleep(300); }
    const seen = await page.evaluate('typeof seen === "undefined" ? [] : seen');
    assert.ok(!seen.join().includes(PRIVATE), 'the victim\'s editor was read by another user\'s page');
    return { page, other, seen };
  }

  it('is not shown as a page of its own, so another user\'s editor cannot get at the victim\'s', async (t) => {
    const { page, other } = await attack(t);
    assert.ok(!other, 'a page of its own opened the site');
    assert.match(await page.locator('body').innerText(), /opens only inside the SmartVideo site/);
    assert.deepEqual(asked.map(({ path, dest, status }) => [path, dest, status]).slice(0, 1), [['/_gate/exchange', 'document', 403]]);
    assert.deepEqual(await page.context().cookies(), []);
  });

  it('where the browser does not say what it loads for, the opener policy alone keeps the two apart', async (t) => {
    withoutFetchMetadata = true;
    const { other, seen } = await attack(t);
    assert.ok(other, 'the attack did not run');
    assert.ok(seen.length > 0);
  });

  it('a link in the frame to a new tab gets the refusal, not the file', async (t) => {
    const page = await newPage(t);
    await page.goto(`${sites[0]}/chat?as=victim`);
    const frame = await frameOf(page);
    const opened = page.context().waitForEvent('page');
    await frame.locator('#tab').click();
    const tab = await opened;
    await tab.waitForLoadState();
    assert.match(await tab.locator('body').innerText(), /opens only inside the SmartVideo site/);
  });
});
