/* global process, console, URL, window, document, localStorage, performance, setInterval, clearInterval */
// Video Outreach at scale, end to end, for free.
//
// A test user (full access, no billing) generates a campaign for hundreds of contacts, each with their own website behind
// the camera bubble, in the REAL studio in a REAL browser. Every service the studio calls is a local stand-in
// (backend.js), and any request that is not to localhost is blocked and fails the test, so nothing paid can be reached.
//
// What it proves: the whole generate flow works for N contacts (site captures, voices, publish, thumbnails, page, links,
// share pack), that each website and each different greeting is requested ONCE (so a real run would be charged once),
// and that running Generate again charges nothing more.
import { test, expect, chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installBackend } from './backend.js';

const N = Number(process.env.OUTREACH_SCALE_CONTACTS || 300);
const SITES = Math.max(1, Math.min(N, Number(process.env.OUTREACH_SCALE_SITES || 100)));
const FIRST = ['Mike', 'Anna', 'Raj', 'Lena', 'Omar', 'Sofia', 'Chen', 'Ida', 'Tom', 'Zoe', 'Ravi', 'Mia', 'Luca', 'Nina', 'Ben', 'Eva', 'Sam', 'Yara', 'Dan', 'Ella'];
const FALLBACK_SITE = 'https://fallback-site.test/';
const HARNESS = '/tests/e2e/outreach-scale/harness.html';
// Harmless static hosts the page may try to load (fonts, Clerk's script). They are blocked too, just not counted as a leak.
const IGNORABLE = /fonts\.(googleapis|gstatic)\.com|clerk\.|challenges\.cloudflare\.com/;

/** The campaign for N contacts: a mix of normal, no-website, broken-website and login-wall prospects. */
function makeContacts(n) {
  return Array.from({ length: n }, (_, i) => {
    const site = i % SITES;
    const c = {
      id: `c${String(i).padStart(4, '0')}`,
      firstName: FIRST[i % FIRST.length], lastName: `Tester${i}`,
      email: `person${i}@acme-${site}.test`, company: `Acme ${site}`,
      website: `https://acme-${site}.test`,
    };
    if (i % 25 === 7) delete c.website; // no website: the fallback site
    else if (i % 40 === 13) c.website = `https://broken-${i}.test`; // the capture fails: the fallback site
    else if (i % 60 === 29) c.website = `https://login-${i}.test`; // a login wall: the fallback site
    return c;
  });
}

const greetingOf = (c) => `Hi ${c.firstName} at ${c.company}`.toLowerCase();

test.describe('Video Outreach: a full campaign at scale, free', () => {
  let tmp; let recording; let siteBrowser; let sitePage;

  test.beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-scale-'));
    recording = path.join(tmp, 'recording.webm');
    // A real 6 second recording with sound (what the sender would upload).
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=6:size=640x360:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=6',
      '-c:v', 'libvpx', '-b:v', '300k', '-c:a', 'libvorbis', '-shortest', recording]);
    // A separate browser draws the made-up websites (the stand-in for the server's screenshot service).
    siteBrowser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
    sitePage = await (await siteBrowser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  });
  test.afterAll(async () => { await siteBrowser?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  async function openStudio(browser, baseURL, { lipsync = false, contacts }) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const backend = await installBackend(context, { origin: baseURL, recording, siteBrowserPage: sitePage });
    const draft = {
      name: 'Scale test campaign', kind: 'variables', language: 'English',
      greeting: 'Hi {{firstname}} at {{company}}',
      header: 'Hi {{firstname}}, I made this for {{company}}', message: 'Here is how we can help {{company}}.',
      fallbacks: { firstname: 'there', company: 'your company' },
      video: { url: backend.recordingUrl, duration: 6, width: 640, height: 360, type: 'upload', hasAudio: true },
      sourceVideo: { url: backend.recordingUrl, duration: 6, width: 640, height: 360 },
      voice: { mode: 'stock', stockVoice: 'Wise_Woman', consent: null, fallbackUrl: backend.fallbackAudioUrl, fallbackDuration: 1.2, lipsync },
      cta: { enabled: true, label: 'Book a demo', url: 'https://calendly.com/scale-test/demo', live: false, abTest: false, labelB: '' },
      sender: { name: 'Scale Tester', title: 'Founder', company: 'Test Co' },
      background: { mode: 'website', fallbackSite: FALLBACK_SITE, bubble: { mode: 'fixed', corner: 'bottom-left' }, scroll: true, scrollBack: false, onMissing: 'fallback' },
      captions: { lang: 'en', lines: [{ startMs: 0, endMs: 2000, text: 'Hi, I looked at your website.' }, { startMs: 2000, endMs: 5000, text: 'Here are three quick ideas.' }] },
      contacts,
    };
    await context.addInitScript((d) => { if (!localStorage.getItem('outreach-draft-v1')) localStorage.setItem('outreach-draft-v1', JSON.stringify(d)); }, draft);
    const page = await context.newPage();
    const errors = []; const dialogs = [];
    page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 300)));
    page.on('crash', () => console.log('    !! the browser page crashed'));
    page.on('dialog', (d) => { dialogs.push(d.message().slice(0, 200)); d.accept(); });
    await page.goto(`${baseURL}${HARNESS}`);
    await page.waitForFunction(() => window.__harnessReady === true, null, { timeout: 60_000 });
    return { context, page, backend, errors, dialogs };
  }

  const savedDraft = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('outreach-draft-v1') || 'null'));
  const stubDb = (page) => page.evaluate(() => ({ ...window.__stubDb, tables: Object.fromEntries(Object.entries(window.__stubDb?.tables || {}).map(([k, v]) => [k, v.length])) }));

  // Presses the button, then waits for the whole run (site captures, voices, publish, thumbnails, page). The studio shows the
  // "Campaign published" message when it has finished (the message is cleared when a run starts); a later "published at" time
  // proves this run, not an earlier one, finished.
  async function generate(page, label, { stats } = {}) {
    const before = (await savedDraft(page))?.campaign?.publishedAt || '';
    const t0 = Date.now();
    // A line every 30 s says what the studio is doing, so a slow run can be told from a stuck one.
    const ticker = setInterval(async () => {
      try {
        const now = await page.evaluate(() => ({ busy: (document.querySelector('[data-outreach-busy]')?.innerText || '').replace(/\s+/g, ' ').slice(0, 90), mb: Math.round((performance.memory?.usedJSHeapSize || 0) / 1048576) }));
        console.log(`    [${label} +${Math.round((Date.now() - t0) / 1000)}s] ${now.busy || '(idle)'} | heap ${now.mb} MB${stats ? ` | voices ${stats.tts.length}, captures ${stats.siteShots.length}, stored files ${stats.uploads}` : ''}`);
      } catch { /* page busy or closed */ }
    }, 30_000);
    try {
      await page.getByRole('button', { name: label }).click();
      await page.waitForFunction((was) => {
        const d = JSON.parse(localStorage.getItem('outreach-draft-v1') || 'null');
        return !!d?.campaign?.publishedAt && d.campaign.publishedAt !== was && /Campaign published/.test(document.body?.innerText || '');
      }, before, { timeout: 20 * 60_000, polling: 1000 });
    } finally { clearInterval(ticker); }
  }
  const openGenerateStep = async (page) => {
    await page.getByRole('button', { name: /Generate & share/ }).first().click();
    await expect(page.getByRole('button', { name: /Generate campaign|Regenerate and republish/ })).toBeEnabled({ timeout: 30_000 });
  };

  test(`generates ${N} personalized videos with website backgrounds and charges nothing`, async ({ browser, baseURL }) => {
    const contacts = makeContacts(N);
    const { context, page, backend, errors, dialogs } = await openStudio(browser, baseURL, { contacts });
    const { stats } = backend;
    try {
      await openGenerateStep(page);
      const t0 = Date.now();
      await generate(page, 'Generate campaign', { stats });
      const seconds = Math.round((Date.now() - t0) / 1000);

      const d = await savedDraft(page);
      const db = await stubDb(page);
      const links = d.campaign.links;

      // ---- the campaign: one working personal link per contact
      expect(links).toHaveLength(N);
      expect(new Set(links.map((l) => l.contactId)).size).toBe(N);
      expect(new Set(links.map((l) => l.link || l.url)).size).toBe(N);
      for (const l of links) expect(l.link || l.url).toMatch(/^https?:\/\//);

      // ---- website backgrounds: every distinct site captured exactly once, plus the fallback; failures fall back
      const good = new Set(contacts.filter((c) => c.website && !/broken|login/.test(c.website)).map((c) => new URL(c.website).hostname));
      expect(new Set(stats.siteShots)).toEqual(new Set([...good, 'fallback-site.test']));
      expect(stats.siteShots.length).toBe(new Set(stats.siteShots).size); // each site once: no repeat captures
      const badSites = contacts.filter((c) => /broken|login/.test(c.website || '')).length;
      expect(stats.siteShotErrors.length).toBeGreaterThanOrEqual(Math.min(badSites, 1));
      expect(Object.keys(d.siteShots).length).toBe(good.size + 1);
      expect(Object.values(d.siteShots).every((u) => u.startsWith(baseURL))).toBe(true);

      // ---- greetings: one voiced line per DIFFERENT greeting (the rest reuse it)
      const distinct = new Set(contacts.map(greetingOf)).size;
      expect(stats.tts.length).toBe(distinct);
      expect(new Set(stats.tts.map((t) => t.toLowerCase())).size).toBe(distinct);

      // ---- lip-sync was off: nothing requested
      expect(stats.lipsync).toHaveLength(0);

      // ---- published: one campaign video, one prospect row per contact
      expect(db.tables.published_videos).toBe(1);
      expect(db.tables.outreach_prospects).toBe(N);

      // ---- every contact: their own thumbnail (animated + still) and THEIR website behind the camera bubble
      const fallbackShot = d.siteShots[FALLBACK_SITE];
      expect(fallbackShot).toBeTruthy();
      const byId = new Map(contacts.map((c) => [c.id, c]));
      let own = 0; let usedFallback = 0;
      for (const l of links) {
        expect(l.thumbnailUrl, `thumbnail for ${l.contactId}`).toMatch(new RegExp(`^${baseURL}/__stub/files/`));
        expect(l.stillUrl, `still for ${l.contactId}`).toMatch(new RegExp(`^${baseURL}/__stub/files/`));
        const c = byId.get(l.contactId);
        const shot = new URL(l.link).searchParams.get('websiteShotUrl');
        const works = c.website && !/broken|login/.test(c.website);
        if (works) { expect(shot, `${l.contactId} background`).toBe(d.siteShots[`https://${new URL(c.website).hostname}/`]); own += 1; }
        else { expect(shot, `${l.contactId} has no capture of its own, so the page shows the fallback`).toBeNull(); usedFallback += 1; }
      }
      expect(own + usedFallback).toBe(N);
      expect(usedFallback).toBeGreaterThan(0); // the broken, login-wall and no-website contacts really fell back
      // ...and the published video's background layer is their capture, with the fallback site's capture as the stand-in
      const project = JSON.stringify(await page.evaluate(() => window.__stubDb.tables.published_videos[0].project));
      expect(project).toContain('{{websiteShotUrl}}');
      expect(project).toContain(`"fallbackSrc":"${fallbackShot}"`);

      // ---- nothing tried to leave the machine (paid providers, Supabase, Clerk, screenshot services)
      const leaks = stats.blocked.filter((b) => !IGNORABLE.test(b));
      expect(leaks, `blocked requests: ${[...new Set(leaks)].slice(0, 10).join(' | ')}`).toEqual([]);
      expect(errors, errors.join('\n')).toEqual([]);

      console.log(`\n  ${N} contacts, ${good.size + 1} websites captured, ${distinct} greetings voiced, ${stats.uploads} files stored, ${seconds}s`);
      console.log(`  confirm dialogs the studio asked: ${dialogs.length} (accepted automatically)`);
      console.log(`  paid-step requests made: voice ${stats.tts.length}, lip-sync ${stats.lipsync.length}; blocked outside requests: ${stats.blocked.length} (${leaks.length} not static)`);

      // ---- show the result: screenshots of the studio and the pictures it made, when OUTREACH_SCALE_SHOTS=<folder> is set
      const shotsDir = process.env.OUTREACH_SCALE_SHOTS;
      if (shotsDir) {
        fs.mkdirSync(shotsDir, { recursive: true });
        await page.screenshot({ path: path.join(shotsDir, '01-campaign-live.png') });
        await page.locator('[data-outreach-prospects]').scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(shotsDir, '02-generated-videos.png') });
        const saved = [];
        const keep = (name, url) => { const f = backend.files.get(String(url).split('/').pop()); if (f) { fs.writeFileSync(path.join(shotsDir, name), f.body); saved.push(name); } };
        // one contact of each kind: own website, no website, broken website, login wall
        for (const id of ['c0000', 'c0001', 'c0007', 'c0013', 'c0029'].filter((x) => byId.has(x))) {
          const l = links.find((x) => x.contactId === id);
          keep(`thumbnail-${id}.jpg`, l.stillUrl);
          keep(`thumbnail-${id}.gif`, l.thumbnailUrl);
          const site = byId.get(id).website;
          if (site && !/broken|login/.test(site)) keep(`website-${new URL(site).hostname}.png`, d.siteShots[`https://${new URL(site).hostname}/`]);
        }
        keep('website-fallback.png', fallbackShot);
        fs.writeFileSync(path.join(shotsDir, 'results.json'), JSON.stringify({
          contacts: N, distinctWebsitesCaptured: good.size + 1, distinctGreetingsVoiced: distinct, voiceRequests: stats.tts.length, lipSyncRequests: stats.lipsync.length,
          websiteCaptureRequests: stats.siteShots.length, filesStored: stats.uploads, outsideRequestsBlocked: stats.blocked.length, personalLinks: links.length,
          contactsWithOwnWebsite: own, contactsOnFallbackWebsite: usedFallback, generateSeconds: seconds, samples: saved,
        }, null, 2));
        console.log(`  saved to ${shotsDir}: ${saved.join(', ')}`);
      }

      // ---- the share pack for every contact
      const packButton = page.locator('[data-outreach-share-pack]');
      const disabled = await packButton.isDisabled();
      const downloading = page.waitForEvent('download', { timeout: 90_000 }).catch(async () => {
        const say = await page.evaluate(() => (document.querySelector('[data-outreach-busy]')?.innerText || '') + ' || ' + document.body.innerText.replace(/\s+/g, ' ').slice(0, 400));
        throw new Error(`The share pack did not download (button disabled: ${disabled}). The studio says: ${say}`);
      });
      await packButton.click();
      const download = await downloading;
      const zip = path.join(tmp, 'pack.zip');
      await download.saveAs(zip);
      const entries = execFileSync('unzip', ['-Z1', zip]).toString().split('\n').filter(Boolean);
      // This run is served over http://127.0.0.1, and a QR code is only made for an https link (qrPack.js, unit tested): so the pack
      // holds the links file and the emails, one row / one email per contact.
      expect(entries.sort()).toEqual(['emails.txt', 'links.csv']);
      const csvRows = execFileSync('unzip', ['-p', zip, 'links.csv']).toString().trim().split('\n');
      expect(csvRows.length).toBe(N + 1); // header + one row each
      const emails = execFileSync('unzip', ['-p', zip, 'emails.txt']).toString();
      for (const l of links) expect(emails).toContain(l.link.split('?')[0]);
      expect(new Set(csvRows.slice(1).map((r) => r.split(',').find((c) => /\/watch\//.test(c)))).size).toBe(N);
      console.log(`  share pack: links.csv (${N} rows) and emails.txt (${N} emails); QR codes need https links, so none were made here`);

      // ---- generate again: nothing is charged twice (back on the Generate step first). Skip with OUTREACH_SCALE_REPEAT=0: on a
      // software-rendered browser this run is several times slower than the first one (thumbnail drawing), see the audit notes.
      if (process.env.OUTREACH_SCALE_REPEAT !== '0') {
        const snapshot = { shots: stats.siteShots.length, tts: stats.tts.length, lip: stats.lipsync.length };
        await openGenerateStep(page);
        await generate(page, 'Regenerate and republish', { stats });
        expect(stats.siteShots.length).toBe(snapshot.shots);
        expect(stats.tts.length).toBe(snapshot.tts);
        expect(stats.lipsync.length).toBe(snapshot.lip);
        expect((await savedDraft(page)).campaign.links).toHaveLength(N);
        expect((await stubDb(page)).tables.published_videos).toBe(1);
        console.log(`  regenerate: ${stats.siteShots.length - snapshot.shots} new captures, ${stats.tts.length - snapshot.tts} new voices (all reused)`);
      }
    } finally {
      await context.close();
    }
  });
});
