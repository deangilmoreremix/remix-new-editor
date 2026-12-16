// The video report maker in a real browser: the page is served with its real policy, Remotion's web renderer makes an MP4 from a finished audit,
// with and without a voiceover, and the browser reports nothing blocked. Needs Chromium and the built bundle (video/build-video.mjs); skipped otherwise.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { runAudit } from '../src/audit.mjs';
import { findChromium } from '../src/browser/render.mjs';
import { createKeyStore } from '../src/narrate.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';
import { goodSite, listen } from './fixture.mjs';

const exe = findChromium();
const here = fileURLToPath(new URL('.', import.meta.url));
const bundle = join(here, '../src/ui/video/video.js');
let built = existsSync(bundle);
if (!built) { try { execFileSync(process.execPath, [join(here, '../video/build-video.mjs')], { stdio: 'ignore' }); built = existsSync(bundle); } catch { built = false; } }
const skip = !exe ? 'no Chromium on this machine' : !built ? 'the video bundle is not built (esbuild is a dev dependency)' : false;

const NOW = Date.parse('2026-06-01T12:00:00Z');
const KEY = 'sk-test-person-key-0123456789abcdef';
// A short valid MP3 made by hand-free means: ffmpeg when present, else the voiceover case is skipped.
let mp3 = null;
try { mp3 = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-codec:a', 'libmp3lame', '-b:a', '64k', '-f', 'mp3', '-'], { maxBuffer: 5_000_000 }); } catch { mp3 = null; }

describe('video report in Chromium', { skip, timeout: 280_000 }, () => {
  let site; let web; let browser; let wp; let id; let dir; let sawVoiceoverBody;
  before(async () => {
    let sitePort; ({ server: site, port: sitePort } = await listen(goodSite));
    const report = await runAudit(`http://127.0.0.1:${sitePort}/`, {
      now: () => NOW, allowPrivate: ['127.0.0.1'], publicApi: false,
      probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 9e9).toISOString(), issuer: 'T' }), rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
    });
    report.screenshots = [{ name: 'desktop-fold.jpg' }];
    const shot = await sharp({ create: { width: 1366, height: 768, channels: 3, background: '#e8eef5' } }).jpeg().toBuffer();
    dir = mkdtempSync(join(tmpdir(), 'pr-video-render-'));
    const store = createJobStore({ dir, run: async (u, o) => { o.saveAsset('desktop-fold.jpg', shot, 'image/jpeg'); return report; }, now: () => NOW });
    const keys = createKeyStore(); keys.set('me', KEY);
    const speak = async (sub, text) => { sawVoiceoverBody = { sub, text }; return mp3 ? { audio: mp3 } : { note: 'no ffmpeg', code: 'FAILED' }; };
    const routes = createFreeAuditRoutes({ store, speak, keys, now: () => NOW });
    web = http.createServer((req, res) => { if (!routes.handle(req, res, { sub: 'me' })) { res.writeHead(404); res.end(); } });
    wp = await new Promise((r) => web.listen(0, '127.0.0.1', () => r(web.address().port)));
    ({ id } = store.submit('me', `http://127.0.0.1:${sitePort}/`));
    for (let i = 0; i < 300 && store.get('me', id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
    browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  });
  after(async () => { if (browser) await browser.close(); if (web) web.close(); if (site) site.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });

  async function make({ voice }) {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const problems = [];
    // The sandbox may have no route to Remotion's licence metering endpoint; that is a network failure, not a blocked-by-policy failure.
    page.on('console', (m) => { if (m.type() === 'error' && !/remotion\.pro|ERR_TUNNEL|Failed to load resource|Failed to send usage/.test(m.text())) problems.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message.slice(0, 200)}`));
    await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.effectiveDirective} ${e.blockedURI}`)); });
    await page.goto(`http://127.0.0.1:${wp}/_gate/free-audit/video?id=${id}`);
    await page.waitForSelector('text=Make the video', { timeout: 20_000 });
    await page.fill('input[type=text]', 'Test Agency');
    if (voice) await page.check('input[type=checkbox]', { timeout: 8000 });
    await page.click('text=Make the video');
    await page.waitForSelector('text=Download the video', { timeout: 240_000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Download the video')]);
    const path = join(dir, `${voice ? 'voice' : 'silent'}-${dl.suggestedFilename()}`);
    await dl.saveAs(path);
    const csp = await page.evaluate(() => window.__csp.filter((x) => !/remotion\.pro/.test(x)));
    await ctx.close();
    return { file: readFileSync(path), name: dl.suggestedFilename(), problems, csp };
  }
  const atoms = (buf) => ({ ftyp: buf.subarray(4, 8).toString('latin1') === 'ftyp', video: buf.includes(Buffer.from('avc1')), audio: buf.includes(Buffer.from('mp4a')) });

  it('makes a silent MP4 from a finished audit, with nothing blocked by the page policy', async () => {
    const r = await make({ voice: false });
    assert.match(r.name, /^phantom-reach-.+\.mp4$/);
    assert.ok(r.file.length > 100_000, `${r.file.length} bytes`);
    const a = atoms(r.file);
    assert.ok(a.ftyp && a.video, 'a real MP4 with H.264 video');
    assert.ok(!a.audio, 'a silent video has no audio track');
    assert.deepEqual(r.csp, []);
    assert.deepEqual(r.problems, []);
  });

  it('adds the voiceover made with the person’s own key, and speaks the audit’s own words', { skip: mp3 ? false : 'ffmpeg is needed to make a stand-in MP3' }, async () => {
    const r = await make({ voice: true });
    const a = atoms(r.file);
    assert.ok(a.ftyp && a.video && a.audio, 'MP4 with video and an audio track');
    assert.equal(sawVoiceoverBody.sub, 'me');
    assert.match(sawVoiceoverBody.text, /quick check/);
    assert.deepEqual(r.csp, []);
    assert.deepEqual(r.problems, []);
  });
});
