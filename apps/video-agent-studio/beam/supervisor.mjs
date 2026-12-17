/* global process, console, setTimeout, setInterval, clearTimeout, fetch, URL, Buffer */
// ChatCut multi-tenant supervisor (host code, not part of the vendored OpenChatCut tree).
//
// OpenChatCut is a single-user, local-first editor: one SQLite store, one settings file, one set of saved LLM keys. Running it as one
// shared Beam pod would put every customer in the same workspace. This supervisor is the only thing the Beam port exposes. It
//
//   1. signs people in: /__sso?token=... takes the 60-second token that netlify/functions/chatcut-session.js signed after it checked the
//      person's Clerk login and access, and trades it for an 8-hour HttpOnly session cookie (a token works once);
//   2. gives every person a private editor: one OpenChatCut process per person on a loopback port, with its own data folder
//      (<CHATCUT_USERS_DIR>/<opaque id>), started on demand and stopped after CHATCUT_USER_IDLE_MINUTES idle minutes;
//   3. proxies HTTP and WebSocket traffic to that person's editor only, after the cookie is checked.
//
// The editor trusts requests that come from loopback with a loopback Host/Origin, so the proxy rewrites those two headers; the vendored
// source stays unpatched. The session cookie is never forwarded to the editor.
//
// Known limit (see README.md): every editor listens on 127.0.0.1 inside one container, so code running inside one person's editor could
// reach another person's loopback port. The ids are unguessable and the cap keeps few editors alive, but this is not a sandbox.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const AUDIENCE = 'chatcut'
export const COOKIE_NAME = 'cc_session'
export const SESSION_SECONDS = 8 * 60 * 60
const USER_ID = /^[a-f0-9]{32}$/
const MIN_SECRET_LENGTH = 32

export const isUserId = (value) => typeof value === 'string' && USER_ID.test(value)

// ---- Tokens and cookies ------------------------------------------------------------------------------------------------------------

const b64 = (value) => Buffer.from(value).toString('base64url')
const mac = (secret, body) => createHmac('sha256', secret).update(body).digest('base64url')
const sameMac = (a, b) => {
  const left = Buffer.from(String(a))
  const right = Buffer.from(String(b))
  return left.length === right.length && timingSafeEqual(left, right)
}

/** `base64url(JSON claims).base64url(HMAC-SHA256)`, the same format netlify/functions/_shared/smartagentsdrToken.js signs. */
export const signToken = (claims, secret) => {
  const body = b64(JSON.stringify(claims))
  return `${body}.${mac(secret, body)}`
}

/** The claims of a well-signed, unexpired token made for this audience, or null. */
export const verifyToken = (token, secret, { now = Date.now, audience = AUDIENCE } = {}) => {
  if (typeof token !== 'string' || !secret) return null
  const [body, signature, extra] = token.split('.')
  if (!body || !signature || extra !== undefined || !sameMac(signature, mac(secret, body))) return null
  let claims
  try {
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
  } catch {
    return null
  }
  const seconds = Math.floor(now() / 1000)
  if (!claims || claims.v !== 1 || claims.aud !== audience || typeof claims.sub !== 'string' || !claims.sub) return null
  if (!Number.isFinite(claims.exp) || claims.exp <= seconds || !claims.jti) return null
  return claims
}

/** Opaque per-person id: the only thing that ever names a folder. No name, email or Clerk id appears on disk. */
export const userIdFor = (sub, secret) => createHmac('sha256', secret).update(`chatcut-user:${sub}`).digest('hex').slice(0, 32)

/** Cookie value for a signed-in person: `base64url({uid,exp}).mac`, signed with a key derived from the sign-in secret. */
const sessionKey = (secret) => createHmac('sha256', secret).update('chatcut-session-cookie').digest()
export const makeSession = (uid, secret, { now = Date.now, seconds = SESSION_SECONDS } = {}) => {
  const body = b64(JSON.stringify({ uid, exp: Math.floor(now() / 1000) + seconds }))
  return `${body}.${mac(sessionKey(secret), body)}`
}
/** The person's id from a session cookie value, or null (bad signature, expired, or not an id this supervisor makes). */
export const readSession = (value, secret, { now = Date.now } = {}) => {
  if (typeof value !== 'string') return null
  const [body, signature, extra] = value.split('.')
  if (!body || !signature || extra !== undefined || !sameMac(signature, mac(sessionKey(secret), body))) return null
  try {
    const { uid, exp } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    return isUserId(uid) && Number.isFinite(exp) && exp > Math.floor(now() / 1000) ? uid : null
  } catch {
    return null
  }
}

export const parseCookies = (header) => {
  const out = {}
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim()
  }
  return out
}

/** A token's `jti` works once: remembered until the token would have expired anyway. */
export const createReplayGuard = ({ now = Date.now } = {}) => {
  const seen = new Map()
  return (jti, exp) => {
    const t = now()
    for (const [key, until] of seen) if (until <= t) seen.delete(key)
    if (seen.has(jti)) return false
    seen.set(jti, exp * 1000)
    return true
  }
}

// ---- One private editor per person -------------------------------------------------------------------------------------------------

export class PoolBusyError extends Error {
  constructor() {
    super('All ChatCut workspaces are in use.')
    this.name = 'PoolBusyError'
  }
}

/** Environment a person's editor runs with: no host secrets, the person's own folders, a loopback bind. */
const SECRET_ENV = /^(CHATCUT_.*|.*_SECRET|.*_SECRET_KEY|.*_PRIVATE_KEY|BEAM_.*TOKEN.*|SUPABASE_.*|CLERK_.*)$/i
export const editorEnv = ({ port, dataDir }, env = process.env) => {
  const clean = Object.fromEntries(Object.entries(env).filter(([key]) => !SECRET_ENV.test(key)))
  return {
    ...clean,
    HOME: path.join(dataDir, 'home'),
    BROWSER: 'none',
    OPENCHATCUT_DATA_DIR: dataDir,
    OPENCHATCUT_SETTINGS_FILE: path.join(dataDir, 'settings.env'),
    OPENCHATCUT_PORT: String(port),
    PORT: String(port),
  }
}

/** Poll the editor's front page until it answers (default: up to 120 s; a cold Vite start is slow). */
export const defaultWaitReady = async (url, { timeoutMs = 120_000, intervalMs = 500 } = {}) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { headers: { Host: new URL(url).host } })
      if (res.status < 500) return
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  throw new Error(`ChatCut editor at ${url} did not become ready`)
}

/** Start one real editor: Vite with the vendored config on a loopback port (the config pins 5199, so the port is passed on the command line). */
export const defaultSpawnEditor = ({ port, dataDir }) => {
  mkdirSync(path.join(dataDir, 'home'), { recursive: true })
  const appDir = process.env.CHATCUT_APP_DIR || '/app'
  const child = spawn(
    path.join(appDir, 'node_modules/.bin/vite'),
    ['--config', 'config/vite.config.ts', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: appDir, env: editorEnv({ port, dataDir }), stdio: 'inherit' },
  )
  return { stop: () => child.kill('SIGTERM'), onExit: (callback) => child.once('exit', callback) }
}

/**
 * @param {object} options
 * @param {string} options.dataRoot folder that holds one sub-folder per person
 * @param {number} options.basePort first loopback port handed to an editor
 * @param {number} options.maxActive most editors running at once
 * @param {number} options.idleMs stop an editor this long after its last request
 */
export const createEditorPool = ({
  dataRoot,
  basePort,
  maxActive,
  idleMs,
  spawnEditor = defaultSpawnEditor,
  waitReady = defaultWaitReady,
  now = Date.now,
  sweepEveryMs = 0,
}) => {
  const entries = new Map()
  let nextPort = 0
  // Ports rotate through a range wider than maxActive so a port that is still shutting down is not handed out again at once.
  const takePort = () => basePort + (nextPort++ % (maxActive * 4))

  const stopEntry = (entry) => {
    entry.stopped = true
    if (entries.get(entry.id) === entry) entries.delete(entry.id)
    entry.handle?.stop()
  }
  const makeRoom = () => {
    if (entries.size < maxActive) return
    const idle = [...entries.values()].filter((e) => e.active === 0).sort((a, b) => a.lastUsed - b.lastUsed)[0]
    if (!idle) throw new PoolBusyError()
    stopEntry(idle)
  }
  const start = (id) => {
    makeRoom()
    const port = takePort()
    const entry = { id, url: `http://127.0.0.1:${port}`, port, active: 0, lastUsed: now(), ready: Promise.resolve() }
    entries.set(id, entry)
    entry.ready = (async () => {
      try {
        entry.handle = spawnEditor({ id, port, dataDir: path.join(dataRoot, id) })
        entry.handle.onExit?.(() => {
          if (entries.get(id) === entry) entries.delete(id)
        })
        await waitReady(entry.url)
      } catch (error) {
        stopEntry(entry)
        throw error
      }
    })()
    return entry
  }
  const sweep = () => {
    for (const entry of [...entries.values()]) if (entry.active === 0 && now() - entry.lastUsed > idleMs) stopEntry(entry)
  }
  if (sweepEveryMs > 0) setInterval(sweep, sweepEveryMs).unref()

  return {
    /** The person's editor, started if needed. Call `release()` when the request or socket ends. Throws PoolBusyError when full. */
    async acquire(id) {
      if (!isUserId(id)) throw new Error('Invalid user id.')
      const entry = entries.get(id) ?? start(id)
      entry.active += 1
      entry.lastUsed = now()
      let released = false
      const release = () => {
        if (released) return
        released = true
        entry.active -= 1
        entry.lastUsed = now()
      }
      try {
        await entry.ready
      } catch (error) {
        release()
        throw error
      }
      return { url: entry.url, port: entry.port, release }
    },
    sweep,
    size: () => entries.size,
    stopAll() {
      for (const entry of [...entries.values()]) stopEntry(entry)
    },
  }
}

// ---- The server --------------------------------------------------------------------------------------------------------------------

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers })
  res.end(JSON.stringify(body))
}

/** What the frame shows when its session is missing or over: the host page hears it and signs the person in again (see ChatCutPage.js). */
const REAUTH_PAGE = '<!doctype html><meta charset="utf-8"><title>ChatCut</title><body style="margin:0;background:#09090b;color:#a1a1aa;font:14px system-ui;display:grid;place-items:center;height:100vh">Signing you in\u2026<script>try{parent.postMessage({type:"chatcut:reauth"},"*")}catch(e){}</script>'
const signInRequired = (req, res) => {
  const wantsPage = String(req.headers.accept || '').includes('text/html') && req.method === 'GET'
  if (!wantsPage) return json(res, 401, { error: 'sign_in_required' })
  res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(REAUTH_PAGE)
}

const HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade'])

/** Request headers for the editor: no session cookie, loopback Host and Origin, no forwarding headers. */
export const upstreamHeaders = (incoming, port) => {
  const out = {}
  for (const [key, value] of Object.entries(incoming)) {
    const k = key.toLowerCase()
    if (HOP.has(k) || k === 'host' || k.startsWith('x-forwarded-') || k === 'forwarded' || k === 'x-real-ip') continue
    out[key] = value
  }
  const cookies = Object.entries(parseCookies(incoming.cookie)).filter(([name]) => name !== COOKIE_NAME)
  if (cookies.length) out.cookie = cookies.map(([n, v]) => `${n}=${v}`).join('; ')
  else delete out.cookie
  out.host = `127.0.0.1:${port}`
  if (incoming.origin) out.origin = `http://127.0.0.1:${port}`
  return out
}

/** Response headers to the browser: keep the editor's, but let only the host pages frame it. */
export const downstreamHeaders = (upstream, frameAncestors) => {
  const out = {}
  for (const [key, value] of Object.entries(upstream)) {
    const k = key.toLowerCase()
    if (HOP.has(k) || k === 'x-frame-options' || k === 'set-cookie') continue
    out[key] = value
  }
  const csp = String(out['content-security-policy'] || out['Content-Security-Policy'] || '')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s && !/^frame-ancestors\b/i.test(s))
  csp.push(`frame-ancestors ${frameAncestors}`)
  delete out['Content-Security-Policy']
  out['content-security-policy'] = csp.join('; ')
  return out
}

/**
 * @param {object} options
 * @param {{acquire: (id: string) => Promise<{url: string, port: number, release: () => void}>}} options.pool
 */
export const createSupervisor = ({ env = process.env, pool, now = Date.now } = {}) => {
  const secret = env.CHATCUT_SSO_SECRET || ''
  const frameAncestors = env.CHATCUT_FRAME_ANCESTORS || "'self' https://smartvid.app https://go.smartvid.app"
  const configured = secret.length >= MIN_SECRET_LENGTH
  const disabled = env.CHATCUT_DISABLED === '1'
  const firstUse = createReplayGuard({ now })

  const sessionUser = (req) => readSession(parseCookies(req.headers.cookie)[COOKIE_NAME], secret, { now })

  const exchange = (req, res, url) => {
    const claims = verifyToken(url.searchParams.get('token'), secret, { now })
    if (!claims || !firstUse(claims.jti, claims.exp)) return json(res, 401, { error: 'invalid_token' })
    const uid = userIdFor(claims.sub, secret)
    const cookie = `${COOKIE_NAME}=${makeSession(uid, secret, { now })}; Path=/; Max-Age=${SESSION_SECONDS}; HttpOnly; Secure; SameSite=Lax`
    res.writeHead(302, { Location: '/', 'Set-Cookie': cookie, 'Cache-Control': 'no-store' })
    res.end()
  }

  const busy = (res) => json(res, 503, { error: 'busy' }, { 'Retry-After': '30' })

  const handle = async (req, res) => {
    const url = new URL(req.url || '/', 'http://chatcut.invalid')
    if (url.pathname === '/__health') return json(res, 200, { status: 'ok' })
    if (!configured) return json(res, 503, { error: 'not_configured' })
    if (disabled) return json(res, 503, { error: 'disabled' }, { 'X-ChatCut-Disabled': '1' })
    if (url.pathname === '/__sso') return exchange(req, res, url)
    const uid = sessionUser(req)
    if (!uid) return signInRequired(req, res)

    let lease
    try {
      lease = await pool.acquire(uid)
    } catch (error) {
      if (error instanceof PoolBusyError) return busy(res)
      console.error('[chatcut] editor failed to start:', error?.message)
      return json(res, 502, { error: 'editor_unavailable' })
    }
    const upstream = http.request(
      { host: '127.0.0.1', port: lease.port, method: req.method, path: req.url, headers: upstreamHeaders(req.headers, lease.port) },
      (up) => {
        res.writeHead(up.statusCode || 502, downstreamHeaders(up.headers, frameAncestors))
        up.pipe(res)
        up.once('end', lease.release)
        up.once('error', lease.release)
      },
    )
    res.once('close', lease.release)
    upstream.once('error', () => {
      lease.release()
      if (!res.headersSent) json(res, 502, { error: 'editor_unavailable' })
      else res.destroy()
    })
    req.pipe(upstream)
  }

  const upgrade = async (req, socket, head) => {
    const deny = (status, text) => {
      socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    }
    const uid = configured && !disabled ? sessionUser(req) : null
    if (!uid) return deny(401, 'Unauthorized')
    let lease
    try {
      lease = await pool.acquire(uid)
    } catch (error) {
      return error instanceof PoolBusyError ? deny(503, 'Service Unavailable') : deny(502, 'Bad Gateway')
    }
    const target = net.connect(lease.port, '127.0.0.1')
    const done = () => {
      lease.release()
      socket.destroy()
      target.destroy()
    }
    target.once('error', done)
    socket.once('error', done)
    socket.once('close', done)
    target.once('connect', () => {
      const headers = upstreamHeaders(req.headers, lease.port)
      headers.connection = 'Upgrade'
      headers.upgrade = req.headers.upgrade || 'websocket'
      const lines = Object.entries(headers).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => `${k}: ${x}`) : [`${k}: ${v}`]))
      target.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines.join('\r\n')}\r\n\r\n`)
      if (head?.length) target.write(head)
      target.pipe(socket)
      socket.pipe(target)
    })
  }

  return { handle, upgrade }
}

export const createServerFromEnv = (env = process.env) => {
  const pool = createEditorPool({
    dataRoot: env.CHATCUT_USERS_DIR || '/data/users',
    basePort: Number(env.CHATCUT_EDITOR_BASE_PORT || 5300),
    maxActive: Number(env.CHATCUT_MAX_ACTIVE_USERS || 2),
    idleMs: Number(env.CHATCUT_USER_IDLE_MINUTES || 15) * 60_000,
    sweepEveryMs: 60_000,
  })
  const supervisor = createSupervisor({ env, pool })
  const server = http.createServer((req, res) => {
    supervisor.handle(req, res).catch((error) => {
      console.error('[chatcut] request failed:', error?.message)
      if (!res.headersSent) json(res, 500, { error: 'server_error' })
      else res.destroy()
    })
  })
  server.on('upgrade', (req, socket, head) => {
    supervisor.upgrade(req, socket, head).catch(() => socket.destroy())
  })
  process.once('SIGTERM', () => {
    pool.stopAll()
    server.close()
  })
  return { server, pool }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8080)
  createServerFromEnv().server.listen(port, '0.0.0.0', () => console.log(`[chatcut] supervisor listening on ${port}`))
}
