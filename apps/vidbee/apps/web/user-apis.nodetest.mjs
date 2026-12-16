/* global URL, setTimeout */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import { createUserApiPool, isUserId, PoolBusyError, pruneAllUsers, pruneExpiredFiles, retentionMs, userApiEnv } from './user-apis.mjs'

const A = 'a'.repeat(32)
const B = 'b'.repeat(32)
const C = 'c'.repeat(32)
const D = 'd'.repeat(32)

/** A pool whose "API processes" are records, so nothing real is started. */
const makePool = (options = {}) => {
  const started = []
  const stopped = []
  let clock = 1_000
  const pool = createUserApiPool({
    dataRoot: '/data/users',
    basePort: 4000,
    maxActive: 2,
    idleMs: 60_000,
    now: () => clock,
    waitHealthy: async () => {},
    spawnApi: ({ id, port, dataDir, downloadDir }) => {
      started.push({ id, port, dataDir, downloadDir })
      return { stop: () => stopped.push(id) }
    },
    ...options
  })
  return { pool, started, stopped, tick: (ms) => (clock += ms) }
}

describe('per-user API pool', () => {
  it('gives each user their own port and folders', async () => {
    const { pool, started } = makePool()
    const a = await pool.acquire(A)
    const b = await pool.acquire(B)
    assert.notEqual(a.url, b.url)
    assert.deepEqual(started.map((s) => s.dataDir), [`/data/users/${A}/vidbee`, `/data/users/${B}/vidbee`])
    assert.deepEqual(started.map((s) => s.downloadDir), [`/data/users/${A}/downloads`, `/data/users/${B}/downloads`])
  })

  it('reuses one process per user, including for simultaneous first requests', async () => {
    const { pool, started } = makePool()
    const [x, y] = await Promise.all([pool.acquire(A), pool.acquire(A)])
    assert.equal(x.url, y.url)
    assert.equal(started.length, 1)
  })

  it('rejects ids that are not the gate-made 32-hex form (no path tricks)', async () => {
    const { pool } = makePool()
    assert.equal(isUserId(A), true)
    for (const bad of ['', '../etc', 'A'.repeat(32), 'a'.repeat(31), undefined]) {
      assert.equal(isUserId(bad), false)
      await assert.rejects(() => pool.acquire(bad))
    }
  })

  it('at the cap, stops the least recently used idle API to make room', async () => {
    const { pool, stopped, tick } = makePool()
    const a = await pool.acquire(A)
    a.release()
    tick(10)
    const b = await pool.acquire(B)
    b.release()
    tick(10)
    await pool.acquire(C)
    assert.deepEqual(stopped, [A])
  })

  it('at the cap with every API busy, answers busy and stops nobody', async () => {
    const { pool, stopped } = makePool()
    await pool.acquire(A)
    await pool.acquire(B)
    await assert.rejects(() => pool.acquire(C), PoolBusyError)
    assert.deepEqual(stopped, [])
  })

  it('sweep stops only APIs that are idle past the limit and have no open request', async () => {
    const { pool, stopped, tick } = makePool()
    const a = await pool.acquire(A)
    const b = await pool.acquire(B)
    b.release()
    tick(61_000)
    pool.sweep()
    assert.deepEqual(stopped, [B])
    a.release()
    tick(61_000)
    pool.sweep()
    assert.deepEqual(stopped, [B, A])
  })

  it('does not leave a half-started user behind when the API never gets healthy', async () => {
    const { pool, stopped } = makePool({ waitHealthy: async () => { throw new Error('unhealthy') } })
    await assert.rejects(() => pool.acquire(D), /unhealthy/)
    assert.deepEqual(stopped, [D])
  })

  it('restarts a user whose API process exited', async () => {
    const started = []
    let onExit
    const pool = createUserApiPool({
      dataRoot: '/d',
      basePort: 4000,
      maxActive: 2,
      idleMs: 1000,
      waitHealthy: async () => {},
      spawnApi: ({ id }) => {
        started.push(id)
        return { stop() {}, onExit: (cb) => { onExit = cb } }
      }
    })
    await pool.acquire(A)
    onExit()
    await pool.acquire(A)
    assert.equal(started.length, 2)
  })
})

describe('per-user API environment', () => {
  const base = {
    PATH: '/usr/bin',
    VIDBEE_PER_USER: '1',
    VIDBEE_GATE_TOKEN: 'gate-secret',
    VIDBEE_SESSION_SECRET: 's',
    SUPABASE_JWT_SECRET: 'j',
    BEAM_AUTH_TOKEN: 'b',
    OPENAI_API_SECRET: 'o',
    VIDBEE_MAX_CONCURRENT: '9'
  }
  it("never passes the gate's secrets to a user's API", () => {
    const env = userApiEnv({ port: 4001, dataDir: '/d/a/vidbee', downloadDir: '/d/a/downloads' }, base)
    for (const key of ['VIDBEE_GATE_TOKEN', 'VIDBEE_SESSION_SECRET', 'SUPABASE_JWT_SECRET', 'BEAM_AUTH_TOKEN', 'OPENAI_API_SECRET']) {
      assert.equal(env[key], undefined, key)
    }
    assert.equal(env.PATH, '/usr/bin')
    assert.equal(env.VIDBEE_DATA_DIR, '/d/a/vidbee')
    assert.equal(env.VIDBEE_DOWNLOAD_DIR, '/d/a/downloads')
    assert.equal(env.VIDBEE_API_PORT, '4001')
    assert.equal(env.VIDBEE_API_HOST, '127.0.0.1')
  })
  it('runs at most 2 downloads at once per user by default (VIDBEE_MAX_CONCURRENT_PER_USER)', () => {
    assert.equal(userApiEnv({ port: 1, dataDir: 'd', downloadDir: 'w' }, base).VIDBEE_MAX_CONCURRENT, '2')
    assert.equal(userApiEnv({ port: 1, dataDir: 'd', downloadDir: 'w' }, { ...base, VIDBEE_MAX_CONCURRENT_PER_USER: '1' }).VIDBEE_MAX_CONCURRENT, '1')
  })
})

describe('download retention', () => {
  const DAY = 24 * 60 * 60 * 1000
  const NOW = Date.UTC(2026, 0, 10)
  /** <root>/<id>/downloads with one old and one new file (plus an old file in a sub-folder). */
  const layout = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-keep-'))
    const dl = path.join(root, A, 'downloads')
    fs.mkdirSync(path.join(dl, 'Channel'), { recursive: true })
    const write = (rel, ageDays) => {
      const file = path.join(dl, rel)
      fs.writeFileSync(file, 'x')
      const t = new Date(NOW - ageDays * DAY)
      fs.utimesSync(file, t, t)
      return file
    }
    return { root, dl, old: write('old.mp4', 4), fresh: write('new.mp4', 1), nested: write('Channel/old.webm', 5) }
  }

  it('keeps files 3 days by default (VIDBEE_RETENTION_DAYS)', () => {
    assert.equal(retentionMs({}), 3 * DAY)
    assert.equal(retentionMs({ VIDBEE_RETENTION_DAYS: '7' }), 7 * DAY)
  })

  it('deletes downloads older than the limit and the folders they leave empty, keeping newer ones', async () => {
    const { dl, old, fresh, nested } = layout()
    assert.equal(await pruneExpiredFiles(dl, 3 * DAY, NOW), 2)
    assert.equal(fs.existsSync(old), false)
    assert.equal(fs.existsSync(nested), false)
    assert.equal(fs.existsSync(path.join(dl, 'Channel')), false)
    assert.equal(fs.existsSync(fresh), true)
    assert.equal(fs.existsSync(dl), true)
  })

  it('removes an old symlink without following it', async () => {
    const { root, dl } = layout()
    const outside = path.join(root, 'outside.txt')
    fs.writeFileSync(outside, 'keep')
    const t = new Date(NOW - 10 * DAY)
    fs.utimesSync(outside, t, t)
    const link = path.join(dl, 'link')
    fs.symlinkSync(outside, link)
    fs.lutimesSync(link, t, t)
    await pruneExpiredFiles(dl, 3 * DAY, NOW)
    assert.equal(fs.existsSync(link), false)
    assert.equal(fs.readFileSync(outside, 'utf8'), 'keep')
  })

  it('starts no API for a user stopped while their expired downloads were still being cleaned', async () => {
    let finishPrune
    const { pool, started } = makePool({
      retentionMs: 3 * DAY,
      pruneDir: () => new Promise((resolve) => { finishPrune = () => resolve(0) })
    })
    const pending = pool.acquire(A)
    await new Promise((resolve) => setTimeout(resolve, 0))
    pool.stopAll() // e.g. the container shutting down
    finishPrune()
    await assert.rejects(pending, /stopped before/)
    assert.deepEqual(started, [])
  })

  it("cleans a user's downloads before their API starts, and everyone's in the sweep", async () => {
    const { root, old, fresh } = layout()
    const bDl = path.join(root, B, 'downloads')
    fs.mkdirSync(bDl, { recursive: true })
    const bOld = path.join(bDl, 'b-old.mp4')
    fs.writeFileSync(bOld, 'x')
    fs.utimesSync(bOld, new Date(NOW - 9 * DAY), new Date(NOW - 9 * DAY))
    const pool = createUserApiPool({
      dataRoot: root,
      basePort: 4000,
      maxActive: 2,
      idleMs: 60_000,
      now: () => NOW,
      waitHealthy: async () => {},
      spawnApi: () => {
        assert.equal(fs.existsSync(old), false, 'expired files are gone before the API starts')
        return { stop() {} }
      },
      retentionMs: 3 * DAY
    })
    await pool.acquire(A)
    assert.equal(fs.existsSync(fresh), true)
    assert.equal(fs.existsSync(bOld), true)
    await pool.sweep()
    assert.equal(fs.existsSync(bOld), false)
    assert.equal(await pruneAllUsers(path.join(root, 'missing'), DAY, NOW), 0)
  })
})

describe("one user cannot reach another user's downloads or files", () => {
  // Each user's API is a separate process with its own task store and folders (from the pool). This stand-in API keeps its
  // tasks in memory and resolves file paths with the real rule the API uses (host-lockdown.ts resolveFileInsideRoots).
  it('user A cannot list, cancel, read or delete user B\'s download or file', async () => {
    const { resolveFileInsideRoots } = await import('../api/src/lib/host-lockdown.ts')
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-iso-'))
    const servers = []
    const spawnApi = ({ port, dataDir, downloadDir }) => {
      fs.mkdirSync(dataDir, { recursive: true })
      fs.mkdirSync(downloadDir, { recursive: true })
      const tasks = new Map()
      const server = http.createServer(async (req, res) => {
        const url = new URL(req.url, 'http://x')
        let body = ''
        for await (const c of req) body += c
        const input = body ? JSON.parse(body) : {}
        const json = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)) }
        if (url.pathname === '/rpc/downloads/create') {
          const id = `task-${tasks.size + 1}-${path.basename(path.dirname(downloadDir))}`
          const filePath = path.join(downloadDir, `${id}.mp4`)
          fs.writeFileSync(filePath, id)
          tasks.set(id, { id, filePath, status: 'running' })
          return json(200, tasks.get(id))
        }
        if (url.pathname === '/rpc/downloads/list') return json(200, [...tasks.values()])
        if (url.pathname === '/rpc/downloads/cancel') {
          const task = tasks.get(input.id)
          if (!task) return json(200, { cancelled: false })
          task.status = 'cancelled'
          return json(200, { cancelled: true })
        }
        const file = await resolveFileInsideRoots(url.searchParams.get('path') ?? input.path ?? '', [downloadDir], [dataDir])
        if (url.pathname === '/files') return file ? (res.writeHead(200), res.end(fs.readFileSync(file))) : json(404, { message: 'File is not available.' })
        if (url.pathname === '/rpc/files/deleteFile') {
          if (!file) return json(403, { message: 'Refusing to delete files outside the managed download directory.' })
          fs.rmSync(file)
          return json(200, { success: true })
        }
        return json(404, {})
      }).listen(port, '127.0.0.1')
      servers.push(server)
      return { stop: () => server.close() }
    }
    const waitHealthy = (url) => new Promise((resolve, reject) => {
      const tryOnce = (n) => http.get(`${url}/rpc/downloads/list`, (r) => { r.resume(); resolve() }).on('error', (e) => (n > 50 ? reject(e) : setTimeout(() => tryOnce(n + 1), 20)))
      tryOnce(0)
    })
    const basePort = 20000 + Math.floor(Math.random() * 20000)
    const pool = createUserApiPool({ dataRoot: root, basePort, maxActive: 2, idleMs: 60_000, spawnApi, waitHealthy })
    const call = (base, method, route, value) => new Promise((resolve, reject) => {
      const req = http.request(`${base}${route}`, { method }, (res) => {
        let text = ''
        res.on('data', (c) => (text += c))
        res.on('end', () => resolve({ status: res.statusCode, body: text ? (() => { try { return JSON.parse(text) } catch { return text } })() : null }))
      })
      req.on('error', reject)
      req.end(value === undefined ? undefined : JSON.stringify(value))
    })
    try {
      const a = await pool.acquire(A)
      const b = await pool.acquire(B)
      const bTask = (await call(b.url, 'POST', '/rpc/downloads/create', { url: 'https://example.com/b' })).body
      assert.ok(bTask.filePath.startsWith(path.join(root, B, 'downloads')))
      // List: A sees none of B's downloads.
      assert.deepEqual((await call(a.url, 'GET', '/rpc/downloads/list')).body, [])
      // Cancel: B's id means nothing to A's API.
      assert.deepEqual((await call(a.url, 'POST', '/rpc/downloads/cancel', { id: bTask.id })).body, { cancelled: false })
      assert.equal((await call(b.url, 'GET', '/rpc/downloads/list')).body[0].status, 'running')
      // Read: B's file by absolute path, by .. and through a symlink in A's folder.
      assert.equal((await call(a.url, 'GET', `/files?path=${encodeURIComponent(bTask.filePath)}`)).status, 404)
      const dotdot = path.join(root, A, 'downloads', '..', '..', B, 'downloads', path.basename(bTask.filePath))
      assert.equal((await call(a.url, 'GET', `/files?path=${encodeURIComponent(dotdot)}`)).status, 404)
      const link = path.join(root, A, 'downloads', 'looks-mine.mp4')
      fs.symlinkSync(bTask.filePath, link)
      assert.equal((await call(a.url, 'GET', `/files?path=${encodeURIComponent(link)}`)).status, 404)
      // Delete: refused, and B's file is still there.
      assert.equal((await call(a.url, 'POST', '/rpc/files/deleteFile', { path: bTask.filePath })).status, 403)
      assert.equal(fs.existsSync(bTask.filePath), true)
      // B still reads its own file.
      assert.equal((await call(b.url, 'GET', `/files?path=${encodeURIComponent(bTask.filePath)}`)).body, bTask.id)
    } finally {
      pool.stopAll()
      servers.forEach((s) => s.closeAllConnections?.())
    }
  })
})
