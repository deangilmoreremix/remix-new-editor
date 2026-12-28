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
import { signSession, signToken, userKey } from './token.mjs';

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
      const fetched = [];
      setInterval(async () => { try { fetched.push(await (await fetch('/')).text()); } catch {} }, 50);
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
      const exchange = `${editorOrigin}/_gate/exchange`;
      if (hostname === 'evil.test') {
        // `how` she tries to have her own editor signed in here.
        const form = `<form method="post" enctype="text/plain" action="${editorOrigin}/_gate/exchange">
          <textarea name="${token}"></textarea></form>`;
        const ways = {
          form: `<!doctype html>${form}<script>document.forms[0].submit()</script>`,
          fetch: `<!doctype html><script>fetch('${editorOrigin}/_gate/exchange', { method: 'POST', mode: 'no-cors', credentials: 'include',
            body: '${token}' }).finally(() => location.replace('${editorOrigin}/'));</script>`,
        };
        const way = ways[searchParams.get('how')];
        if (way) res.writeHead(200, { 'Content-Type': 'text/html' }).end(way);
        else res.writeHead(302, { Location: `${exchange}?token=${encodeURIComponent(token)}` }).end();
        return;
      }
      // A public page of the site, on which its author chose the frame's address.
      if (searchParams.has('frame')) {
        res.writeHead(200, { 'Content-Type': 'text/html' })
          .end(`<!doctype html><iframe sandbox="${SANDBOX}" src="${evil}/?how=${searchParams.get('frame')}" style="width:600px;height:400px"></iframe>`);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' }).end(`<!doctype html><script>
        const told = [];
        addEventListener('message', (event) => {
          told.push([event.origin, event.data.type]);
          if (event.origin === '${editorOrigin}' && event.data.type === 'smartcut.exchange') {
            event.source.postMessage({ type: 'smartcut.token', token: '${token}' }, '${editorOrigin}');
          }
        });</script>
        <iframe sandbox="${SANDBOX}" src="${exchange}#/editor/7" style="width:600px;height:400px"></iframe>`);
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
      const [dest, own] = old ? [] : ['iframe', 'empty'];
      assert.deepEqual(loads.slice(0, 3), [['/_gate/exchange', dest, 200], ['/_gate/exchange', own, 204], ['/', dest, 200]]);
      assert.equal(page.frames()[1].url(), `${editorOrigin}/#/editor/7`);
      const inner = page.frames()[1];
      assert.equal(await inner.evaluate(async () => (await fetch('/api/project-store', { method: 'POST', body: '{}' })).status), 200);
      await frame.locator('#p').click();
      assert.deepEqual(await page.evaluate('told'), ['exchange', 'signed-in', 'active'].map((type) => [editorOrigin, `smartcut.${type}`]));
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
  async function attack(t, start = (page) => page.goto(evil)) {
    const page = await newPage(t);
    await start(page);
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
    // She is signed in here already, as on a shared computer: no address does that any more.
    const { other, seen } = await attack(t, async (page) => {
      const context = page.context();
      await context.addCookies([{ name: '__Host-sc_session', value: signSession('mallory', SECRET, editorOrigin), url: editorOrigin, secure: true, sameSite: 'None' }]);
      await page.goto(editorOrigin);
      await context.clearCookies();
    });
    assert.ok(other, 'the attack did not run');
    assert.ok(seen.length > 0);
  });

  // The same, but in a frame that a public page of the site gives her: with one click, or with none once the victim opens SmartChat.
  async function framedAttack(t, how, click) {
    const page = await newPage(t);
    await page.goto(`${sites[0]}/p/hers?frame=${how}`);
    await sleep(500);
    if (how) assert.deepEqual(asked.map(({ path, status }) => [path, status])[0], ['/_gate/exchange', 403]);
    const inner = page.frames()[1];
    let popup = null;
    if (click) {
      const opened = page.context().waitForEvent('page', { timeout: 1500 }).catch(() => null);
      await page.mouse.click(200, 200);
      popup = await opened;
      if (popup) await frameOf(popup);
    } else {
      const own = await page.context().newPage();
      await own.goto(`${sites[0]}/chat?as=victim`);
      await frameOf(own);
    }
    await sleep(300);
    const got = await inner.evaluate(click ? 'seen' : 'fetched').catch(() => []);
    assert.ok(!got.join().includes(PRIVATE), 'the victim\'s editor was read by another user\'s page');
    assert.ok(!popup, 'her editor ran on the site');
  }
  for (const [way, how] of [['by its address', ''], ['by a form', 'form'], ['by a request', 'fetch']]) {
    for (const old of [false, true]) {
      for (const click of [true, false]) {
        const name = `${way}, ${click ? 'then reads a frame after one click' : 'then asks for the page with no click'}${old ? ', old browser' : ''}`;
        it(`a framed page of hers cannot sign in her editor ${name}`, async (t) => {
          withoutFetchMetadata = old;
          await framedAttack(t, how, click);
        });
      }
    }
  }

  it('the sign-in page takes a token only from the site around it', async (t) => {
    const page = await newPage(t);
    await page.goto(`${sites[0]}/p/hers?frame=`);
    await sleep(300);
    // From the frame itself: as good as from any window that is not the site's page around it.
    const token = signToken('mallory', SECRET, editorOrigin);
    await page.frames()[1].evaluate((value) => window.postMessage({ type: 'smartcut.token', token: value }, '*'), token);
    await sleep(300);
    assert.deepEqual(asked.map(({ path, status }) => [path, status]), [['/_gate/exchange', 200]]);
    const before = page.frames()[1].url();
    await page.evaluate(([value, to]) => frames[0].postMessage({ type: 'smartcut.token', token: value }, to), ['not a token', editorOrigin]);
    await page.frames()[1].getByText('Reopen SmartCut to keep editing').waitFor({ timeout: 5000 });
    assert.equal(page.frames()[1].url(), before);
    assert.deepEqual(await page.context().cookies(), []);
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
