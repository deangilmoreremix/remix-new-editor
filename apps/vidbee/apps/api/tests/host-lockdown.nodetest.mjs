// [host patch] SmartVid lock-down rules (src/lib/host-lockdown.ts). Plain Node runs this file (type stripping, no workspace
// install): `node --test apps/vidbee/apps/api/tests/host-lockdown.nodetest.mjs`, part of `npm run test:vidbee-gate`.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

const {
  assertPublicHttpUrl,
  downloadLimitArgs,
  isPublicAddress,
  lockDownloadPath,
  lockRuntimeSettings,
  lockTaskInput,
  maxConcurrentDownloads,
  resolveFileInsideRoots,
  resolveFileInsideRootsSync
} = await import('../src/lib/host-lockdown.ts')

// Two users laid out the way apps/web/user-apis.mjs lays them out: <users>/<id>/{vidbee,downloads}.
const users = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-lock-'))
const dirsOf = (id) => {
  const dataDir = path.join(users, id, 'vidbee')
  const downloadDir = path.join(users, id, 'downloads')
  fs.mkdirSync(dataDir, { recursive: true })
  fs.mkdirSync(downloadDir, { recursive: true })
  return { dataDir, downloadDir }
}
const alice = dirsOf('a'.repeat(32))
const bob = dirsOf('b'.repeat(32))
const bobVideo = path.join(bob.downloadDir, 'secret.mp4')
fs.writeFileSync(bobVideo, 'bob')
const aliceVideo = path.join(alice.downloadDir, 'mine.mp4')
fs.writeFileSync(aliceVideo, 'alice')

describe('runtime settings from a client', () => {
  it('always use the server download folder and never a client cookie file, yt-dlp config or proxy', () => {
    const evil = {
      downloadPath: bob.downloadDir,
      cookiesPath: path.join(bob.dataDir, 'settings-files/cookies/x.txt'),
      configPath: '/tmp/evil.conf',
      proxy: 'http://169.254.169.254',
      browserForCookies: 'chrome',
      embedSubs: false
    }
    const locked = lockRuntimeSettings(evil, alice.downloadDir)
    assert.equal(locked.downloadPath, alice.downloadDir)
    assert.equal(locked.cookiesPath, '')
    assert.equal(locked.configPath, '')
    assert.equal(locked.proxy, '')
    assert.equal(locked.browserForCookies, 'none')
    assert.equal(locked.embedSubs, false) // harmless preferences are kept
    assert.equal(lockRuntimeSettings(undefined, alice.downloadDir).downloadPath, alice.downloadDir)
  })
})

describe('custom download folders', () => {
  it('stay inside the user download folder', () => {
    assert.equal(lockDownloadPath(path.join(alice.downloadDir, 'Channel'), alice.downloadDir), path.join(alice.downloadDir, 'Channel'))
    assert.equal(lockDownloadPath('Channel/Sub', alice.downloadDir), path.join(alice.downloadDir, 'Channel/Sub'))
    assert.equal(lockDownloadPath('', alice.downloadDir), alice.downloadDir)
    assert.equal(lockDownloadPath(undefined, alice.downloadDir), alice.downloadDir)
  })
  it("never reach another user's folder, by absolute path, .. or a symlink", () => {
    assert.equal(lockDownloadPath(bob.downloadDir, alice.downloadDir), alice.downloadDir)
    assert.equal(lockDownloadPath('../../' + 'b'.repeat(32) + '/downloads', alice.downloadDir), alice.downloadDir)
    assert.equal(lockDownloadPath('/etc', alice.downloadDir), alice.downloadDir)
    const link = path.join(alice.downloadDir, 'to-bob')
    fs.symlinkSync(bob.downloadDir, link)
    try {
      assert.equal(lockDownloadPath(link, alice.downloadDir), alice.downloadDir)
      assert.equal(lockDownloadPath(path.join(link, 'not-yet-created'), alice.downloadDir), alice.downloadDir)
    } finally {
      fs.unlinkSync(link)
    }
  })
  it('lock every queued task when it runs, including tasks stored before this patch', () => {
    const stored = {
      url: 'https://example.com/v',
      rawArgs: ['--exec', 'id'],
      options: { type: 'video', customDownloadPath: bob.downloadDir, settings: { configPath: '/tmp/evil.conf', proxy: 'socks5://x' } }
    }
    const locked = lockTaskInput(stored, alice.downloadDir)
    assert.equal('rawArgs' in locked, false)
    assert.equal(locked.url, stored.url)
    assert.equal(locked.options.type, 'video')
    assert.equal(locked.options.customDownloadPath, alice.downloadDir)
    assert.equal(locked.options.settings.configPath, '')
    assert.equal(locked.options.settings.proxy, '')
    assert.equal(locked.options.settings.downloadPath, alice.downloadDir)
    assert.equal(lockTaskInput({ url: 'u' }, alice.downloadDir).options.customDownloadPath, undefined)
  })
})

describe("files are served, deleted and transcribed only from the caller's own download folder", () => {
  const roots = [alice.downloadDir]
  const privateDirs = [alice.dataDir]
  it("refuses user B's file when user A names it, directly, with .. or through a symlink", async () => {
    assert.equal(await resolveFileInsideRoots(aliceVideo, roots, privateDirs), fs.realpathSync(aliceVideo))
    assert.equal(await resolveFileInsideRoots(bobVideo, roots, privateDirs), null)
    assert.equal(await resolveFileInsideRoots(path.join(alice.downloadDir, '..', '..', 'b'.repeat(32), 'downloads', 'secret.mp4'), roots, privateDirs), null)
    const link = path.join(alice.downloadDir, 'innocent.mp4')
    fs.symlinkSync(bobVideo, link)
    try {
      assert.equal(await resolveFileInsideRoots(link, roots, privateDirs), null)
      assert.equal(resolveFileInsideRootsSync(link, roots, privateDirs), null)
    } finally {
      fs.unlinkSync(link)
    }
    assert.equal(resolveFileInsideRootsSync(bobVideo, roots, privateDirs), null)
    assert.equal(resolveFileInsideRootsSync(aliceVideo, roots, privateDirs), fs.realpathSync(aliceVideo))
  })
  it('refuses private data, folders, the root itself, missing files and odd input', async () => {
    const nested = dirsOf('c'.repeat(32))
    const dataInside = path.join(nested.downloadDir, '.vidbee')
    fs.mkdirSync(dataInside, { recursive: true })
    fs.writeFileSync(path.join(dataInside, 'vidbee.db'), 'db')
    assert.equal(await resolveFileInsideRoots(path.join(dataInside, 'vidbee.db'), [nested.downloadDir], [dataInside]), null)
    assert.equal(await resolveFileInsideRoots(alice.downloadDir, roots, privateDirs), null)
    assert.equal(await resolveFileInsideRoots(path.join(alice.downloadDir, 'missing.mp4'), roots, privateDirs), null)
    assert.equal(await resolveFileInsideRoots('', roots, privateDirs), null)
    assert.equal(await resolveFileInsideRoots(`${aliceVideo}\0x`, roots, privateDirs), null)
  })
})

describe('download URLs', () => {
  const lookupTo = (...addresses) => async () => addresses
  it('accept public http(s) links', async () => {
    assert.equal((await assertPublicHttpUrl('https://www.youtube.com/watch?v=x', lookupTo('142.250.1.1'))).hostname, 'www.youtube.com')
    assert.ok(await assertPublicHttpUrl('http://93.184.216.34/v.mp4'))
    assert.ok(await assertPublicHttpUrl('https://[2606:4700::1111]/', lookupTo()))
  })
  it('refuse other schemes, credentials, odd ports and internal names', async () => {
    for (const url of ['file:///etc/passwd', 'ftp://example.com/x', 'javascript:alert(1)', 'https://user:pw@example.com/', 'https://example.com:22/', 'http://localhost/x', 'http://metadata.google.internal/', 'http://printer.local/', 'not a url', '']) {
      await assert.rejects(assertPublicHttpUrl(url, lookupTo('93.184.216.34')), { name: 'UnsafeUrlError' }, url)
    }
  })
  it('refuse loopback, private, link-local and metadata addresses, written as literals or reached through DNS', async () => {
    for (const url of ['http://127.0.0.1/', 'http://10.1.2.3/', 'http://172.20.0.1/', 'http://192.168.1.1/', 'http://169.254.169.254/latest/meta-data/', 'http://100.100.100.200/', 'http://0.0.0.0/', 'http://[::1]/', 'http://[fd00::1]/', 'http://[fe80::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:a9fe:a9fe]/', 'http://2130706433/']) {
      await assert.rejects(assertPublicHttpUrl(url, lookupTo('93.184.216.34')), { code: 'url_internal' }, url)
    }
    await assert.rejects(assertPublicHttpUrl('https://evil.example/', lookupTo('93.184.216.34', '169.254.169.254')), { code: 'url_internal' })
    await assert.rejects(assertPublicHttpUrl('https://nowhere.example/', async () => { throw new Error('ENOTFOUND') }), { code: 'url_unresolvable' })
  })
  it('classify addresses', () => {
    assert.equal(isPublicAddress('8.8.8.8'), true)
    assert.equal(isPublicAddress('2001:4860:4860::8888'), true)
    for (const ip of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '::1', '::', 'fc00::1', '::ffff:10.0.0.1', '64:ff9b::a00:1', 'not-an-ip']) {
      assert.equal(isPublicAddress(ip), false, ip)
    }
  })
})

describe('download limits', () => {
  it('default to 2048 MB, 2 hours and 2 downloads at once, and follow the environment', () => {
    assert.deepEqual(downloadLimitArgs({}), ['--max-filesize', '2048M', '--match-filter', 'duration<=7200'])
    assert.deepEqual(downloadLimitArgs({ VIDBEE_MAX_FILE_MB: '500', VIDBEE_MAX_DURATION_S: '600' }), ['--max-filesize', '500M', '--match-filter', 'duration<=600'])
    assert.deepEqual(downloadLimitArgs({ VIDBEE_MAX_FILE_MB: 'x', VIDBEE_MAX_DURATION_S: '-1' }), ['--max-filesize', '2048M', '--match-filter', 'duration<=7200'])
    assert.equal(maxConcurrentDownloads({}), 2)
    assert.equal(maxConcurrentDownloads({ VIDBEE_MAX_CONCURRENT: '3' }), 3)
  })
})
