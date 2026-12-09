// [host patch] SmartVid lock-down rules (src/lib/host-lockdown.ts). Plain Node runs this file (type stripping, no workspace
// install): `node --test apps/vidbee/apps/api/tests/host-lockdown.nodetest.mjs`, part of `npm run test:vidbee-gate`.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { EventEmitter } from 'node:events'
import http from 'node:http'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { describe, it } from 'node:test'

const {
  assertDownloadSpace,
  assertPublicHttpUrl,
  downloadLimitArgs,
  downloadSpaceLimits,
  fetchPublicHttp,
  folderBytes,
  isPublicAddress,
  lockDownloadPath,
  lockRuntimeSettings,
  lockTaskInput,
  maxConcurrentDownloads,
  publicOnlyLookup,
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

describe("the server's own fetches (feeds, image proxy)", () => {
  // A stand-in for http.request: answers from `responses` in order and records each request's options.
  const fakeRequest = (responses) => {
    const calls = []
    const request = (url, options, onResponse) => {
      calls.push({ url: String(url), options })
      const req = new EventEmitter()
      req.end = () => {
        const next = responses.shift()
        const res = new PassThrough()
        res.statusCode = next.status
        res.headers = next.headers ?? {}
        setImmediate(() => {
          onResponse(res)
          res.end(next.body ?? '')
        })
      }
      return req
    }
    return { calls, request }
  }
  const dns = (table) => async (host) => {
    if (!(host in table)) throw new Error('ENOTFOUND')
    return table[host]
  }

  it('connect through a lookup that refuses private answers and hands the socket only checked addresses', async () => {
    const lookup = publicOnlyLookup(dns({ 'cdn.example': ['93.184.216.34', '2606:4700::1111'], 'rebind.example': ['93.184.216.34', '127.0.0.1'] }))
    const call = (host, options) => new Promise((resolve) => lookup(host, options, (error, address, family) => resolve({ error, address, family })))
    assert.deepEqual(await call('cdn.example', {}), { error: null, address: '93.184.216.34', family: 4 })
    assert.deepEqual((await call('cdn.example', { all: true })).address, [{ address: '93.184.216.34', family: 4 }, { address: '2606:4700::1111', family: 6 }])
    assert.deepEqual((await call('cdn.example', { all: true, family: 6 })).address, [{ address: '2606:4700::1111', family: 6 }])
    assert.equal((await call('rebind.example', {})).error.code, 'url_internal')
    assert.equal((await call('nowhere.example', {})).error.code, 'url_unresolvable')
  })

  it('never open a connection when the name resolves to a private address at connect time (real http.request)', async () => {
    const error = await new Promise((resolve) => {
      const req = http.request('http://rebind.example:8080/', { lookup: publicOnlyLookup(async () => ['127.0.0.1']), agent: false }, () => resolve(null))
      req.on('error', resolve)
      req.end()
    })
    assert.equal(error?.code, 'url_internal')
  })

  it('refuse a name whose DNS answer turns private between the check and the connection (DNS rebinding)', async () => {
    let calls = 0
    const rebinding = async () => (++calls === 1 ? ['93.184.216.34'] : ['127.0.0.1'])
    await assert.rejects(fetchPublicHttp('http://rebind.example/a.png', { lookup: rebinding, maxRedirects: 0 }), { code: 'url_internal' })
    assert.equal(calls, 2) // the pre-check, then the connection's own lookup, which refused
  })

  it('check every redirect hop and stop at one that leads to an internal address', async () => {
    const { calls, request } = fakeRequest([{ status: 302, headers: { location: 'http://inside.example/latest/meta-data' } }])
    const lookup = dns({ 'feed.example': ['93.184.216.34'], 'inside.example': ['169.254.169.254'] })
    await assert.rejects(fetchPublicHttp('https://feed.example/rss', { lookup, request }), { code: 'url_internal' })
    assert.equal(calls.length, 1)
    const literal = fakeRequest([{ status: 301, headers: { location: 'http://127.0.0.1:3200/health' } }])
    await assert.rejects(fetchPublicHttp('https://feed.example/rss', { lookup, request: literal.request }), { code: 'url_invalid' }) // port 3200
    const loopback = fakeRequest([{ status: 307, headers: { location: 'http://[::1]/' } }])
    await assert.rejects(fetchPublicHttp('https://feed.example/rss', { lookup, request: loopback.request }), { code: 'url_internal' })
    assert.equal(loopback.calls.length, 1)
  })

  it('follow public redirects, keep the host name for Host and TLS, and return a fetch-style response', async () => {
    const { calls, request } = fakeRequest([
      { status: 301, headers: { location: '/moved' } },
      { status: 302, headers: { location: 'https://cdn.example/x.xml' } },
      { status: 200, headers: { 'content-type': 'application/rss+xml' }, body: '<rss/>' }
    ])
    const lookup = dns({ 'feed.example': ['93.184.216.34'], 'cdn.example': ['93.184.216.35'] })
    const res = await fetchPublicHttp('http://feed.example/rss', { lookup, request, headers: { Accept: '*/*' } })
    assert.equal(res.status, 200)
    assert.equal(res.ok, true)
    assert.equal(res.url, 'https://cdn.example/x.xml')
    assert.equal(res.headers.get('content-type'), 'application/rss+xml')
    assert.equal(await res.text(), '<rss/>')
    assert.deepEqual(calls.map((c) => c.url), ['http://feed.example/rss', 'http://feed.example/moved', 'https://cdn.example/x.xml'])
    for (const { options } of calls) {
      assert.equal(typeof options.lookup, 'function')
      assert.equal(options.agent, false)
      assert.deepEqual(options.headers, { Accept: '*/*' })
    }
  })

  it('return the last redirect as is once the redirect budget is spent', async () => {
    const { calls, request } = fakeRequest([
      { status: 302, headers: { location: '/1' } },
      { status: 302, headers: { location: '/2' } }
    ])
    const res = await fetchPublicHttp('https://feed.example/', { lookup: dns({ 'feed.example': ['93.184.216.34'] }), request, maxRedirects: 1 })
    assert.equal(res.status, 302)
    assert.equal(res.ok, false)
    assert.equal(calls.length, 2)
  })
})

describe('disk space for downloads', () => {
  const MB = 1024 * 1024
  it('default to 4096 MB per user and 2048 MB kept free, and follow the environment', () => {
    assert.deepEqual(downloadSpaceLimits({}), { maxUserMb: 4096, minFreeMb: 2048 })
    assert.deepEqual(downloadSpaceLimits({ VIDBEE_MAX_USER_MB: '1000', VIDBEE_MIN_FREE_MB: '500' }), { maxUserMb: 1000, minFreeMb: 500 })
  })
  it('count the files in a download folder, nested ones too, without following symlinks', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-space-'))
    fs.mkdirSync(path.join(dir, 'sub'))
    fs.writeFileSync(path.join(dir, 'a.mp4'), Buffer.alloc(1000))
    fs.writeFileSync(path.join(dir, 'sub', 'b.mp4'), Buffer.alloc(500))
    fs.symlinkSync(bobVideo, path.join(dir, 'link.mp4'))
    const total = await folderBytes(dir)
    assert.ok(total >= 1500 && total < 1500 + 4096, String(total))
    assert.equal(await folderBytes(path.join(dir, 'missing')), 0)
  })
  it('refuse a download once the user folder is full or the disk is low, and allow it otherwise', async () => {
    const env = { VIDBEE_MAX_USER_MB: '100', VIDBEE_MIN_FREE_MB: '50' }
    const at = (used, free) => ({ used: async () => used, free: async () => free })
    await assertDownloadSpace('/x', env, at(99 * MB, 1000 * MB))
    await assertDownloadSpace('/x', env, at(0, null)) // free space unknown: only the user cap applies
    await assert.rejects(assertDownloadSpace('/x', env, at(100 * MB, 1000 * MB)), { name: 'DownloadSpaceError', code: 'user_quota', category: 'disk-full' })
    await assert.rejects(assertDownloadSpace('/x', env, at(0, 49 * MB)), { code: 'disk_low', category: 'disk-full' })
  })
})
