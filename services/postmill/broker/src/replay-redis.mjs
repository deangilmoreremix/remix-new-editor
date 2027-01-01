// Shared single-use store for the handoff `jti` and the OIDC authorization code, backed by Redis, so a replay is refused on EVERY broker
// instance and across restarts (the in-memory guard in tokens.mjs only protects one process). Node built-ins only: a minimal RESP client
// that sends one `SET key 1 NX EX ttl` per consume over a fresh connection (volume is one call per login, so no pool is needed).
//
// Fails CLOSED: if Redis cannot be reached, answers an error, or times out, `consume` returns false, so the login is refused instead of
// risking a replay. A bad configuration (unparsable URL) throws at startup.
import { connect as netConnect } from 'node:net'
import { connect as tlsConnect } from 'node:tls'
import { createHash } from 'node:crypto'
import { nowSec } from './tokens.mjs'

const resp = (...args) => `*${args.length}\r\n${args.map((a) => `$${Buffer.byteLength(String(a))}\r\n${a}\r\n`).join('')}`

/** Parse a redis:// or rediss:// URL into connection settings. Throws on anything else. */
export function parseRedisUrl(raw) {
  const u = new URL(String(raw))
  if (u.protocol !== 'redis:' && u.protocol !== 'rediss:') throw new Error('SSO replay store: the Redis URL must be redis:// or rediss://')
  return {
    tls: u.protocol === 'rediss:',
    host: u.hostname,
    port: Number(u.port || 6379),
    username: decodeURIComponent(u.username || ''),
    password: decodeURIComponent(u.password || ''),
    db: Number((u.pathname || '/').slice(1) || 0) || 0,
  }
}

/** Send commands on one connection and resolve with the reply line of the LAST one. Rejects on error replies, timeout or socket errors. */
export function redisCommands(settings, commands, { timeoutMs = 2000 } = {}) {
  return new Promise((resolve, reject) => {
    const socket = (settings.tls ? tlsConnect : netConnect)({ host: settings.host, port: settings.port })
    let buf = ''
    let replies = 0
    let settled = false
    const done = (err, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket.destroy()
      err ? reject(err) : resolve(value)
    }
    const timer = setTimeout(() => done(new Error('redis timeout')), timeoutMs)
    socket.setEncoding('utf8')
    socket.on('error', (e) => done(e))
    socket.on('close', () => done(new Error('redis closed')))
    socket.on(settings.tls ? 'secureConnect' : 'connect', () => socket.write(commands.map((c) => resp(...c)).join('')))
    socket.on('data', (chunk) => {
      buf += chunk
      // Every reply this client expects is a single line: +OK, :n, -ERR ..., or a null bulk ($-1).
      let i
      while ((i = buf.indexOf('\r\n')) !== -1) {
        const line = buf.slice(0, i)
        buf = buf.slice(i + 2)
        if (line.startsWith('-')) return done(new Error(`redis: ${line.slice(1, 80)}`))
        if (++replies === commands.length) return done(null, line)
      }
    })
  })
}

/**
 * Same `consume(id, exp)` contract as createReplayGuard in tokens.mjs, but asynchronous and shared. `exp` is the token's own expiry (epoch
 * seconds): the id is remembered until then plus a small margin.
 */
export function createRedisReplayGuard({ url, prefix = 'smartvideo:sso:replay:', now = nowSec, timeoutMs = 2000, marginSec = 5 } = {}) {
  const settings = parseRedisUrl(url)
  const setup = []
  if (settings.password) setup.push(settings.username ? ['AUTH', settings.username, settings.password] : ['AUTH', settings.password])
  if (settings.db) setup.push(['SELECT', settings.db])
  return {
    async consume(id, exp) {
      if (typeof id !== 'string' || !id || typeof exp !== 'number') return false
      const ttl = Math.max(1, Math.ceil(exp - now()) + marginSec)
      const key = prefix + createHash('sha256').update(id).digest('hex')
      try {
        const reply = await redisCommands(settings, [...setup, ['SET', key, '1', 'NX', 'EX', ttl]], { timeoutMs })
        return reply === '+OK'
      } catch {
        return false
      }
    },
  }
}
