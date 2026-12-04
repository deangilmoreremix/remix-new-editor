/**
 * [host patch] SmartVid hosted lock-down (not upstream).
 *
 * Upstream VidBee is a single-user app: whoever uses it may point yt-dlp at any folder, config file, cookie file or proxy
 * on the server. SmartVid runs one API per signed-in user on a shared server (apps/web/user-apis.mjs), so none of that may
 * come from the browser. This module holds every rule in one place:
 *   - runtime settings: the download folder is the user's own, and cookies / yt-dlp config / proxy are never taken from a
 *     client (a yt-dlp config can run commands with --exec);
 *   - paths: a custom download folder must stay inside the user's download folder, also after following symlinks;
 *   - URLs: only http(s) to public hosts reach yt-dlp or a feed fetch (no loopback, private, link-local or metadata ranges);
 *   - limits: --max-filesize and --match-filter duration, and the per-user download concurrency.
 *
 * Only node: imports, so it is tested directly (tests/host-lockdown.nodetest.mjs) without the workspace packages.
 */
import { lookup as dnsLookup } from 'node:dns/promises'
import { existsSync, realpathSync, statSync } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'

/** Settings that are fixed on the server whatever a client sends. */
export const LOCKED_RUNTIME_SETTINGS = {
  browserForCookies: 'none',
  configPath: '',
  cookiesPath: '',
  proxy: ''
} as const

/** Whether `target` is `base` or inside it (lexically). */
export const isInsideDir = (base: string, target: string): boolean => {
  const relative = path.relative(path.resolve(base), path.resolve(target))
  return (
    relative === '' ||
    !(relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative))
  )
}

const realOrResolved = (target: string): string => {
  try {
    return realpathSync(target)
  } catch {
    return path.resolve(target)
  }
}

/** The real path of `target`, or of its deepest existing ancestor joined with the rest (for folders not created yet). */
const realPathOfNearest = (target: string): string => {
  let existing = path.resolve(target)
  const rest: string[] = []
  while (!existsSync(existing)) {
    const parent = path.dirname(existing)
    if (parent === existing) {
      break
    }
    rest.unshift(path.basename(existing))
    existing = parent
  }
  return path.join(realOrResolved(existing), ...rest)
}

/**
 * Runtime settings with the server's own download folder and no client-chosen cookies, yt-dlp config or proxy.
 *
 * @param settings Settings from a client, a stored task or the settings file (may be undefined).
 * @param downloadDir This API's download folder.
 */
export const lockRuntimeSettings = <T extends object>(
  settings: T | undefined,
  downloadDir: string
): T & typeof LOCKED_RUNTIME_SETTINGS & { downloadPath: string } => ({
  ...((settings ?? {}) as T),
  ...LOCKED_RUNTIME_SETTINGS,
  downloadPath: downloadDir
})

/**
 * A download folder inside `downloadDir` (relative paths are taken from it), or `downloadDir` itself when the requested
 * one is empty or would leave it, including through a symlink or `..`.
 */
export const lockDownloadPath = (requested: string | undefined | null, downloadDir: string): string => {
  const root = path.resolve(downloadDir)
  const trimmed = typeof requested === 'string' ? requested.trim() : ''
  if (!trimmed) {
    return root
  }
  const candidate = path.resolve(root, trimmed)
  if (!isInsideDir(root, candidate)) {
    return root
  }
  if (!isInsideDir(realOrResolved(root), realPathOfNearest(candidate))) {
    return root
  }
  return candidate
}

/**
 * The real path of an existing regular file that lies inside one of `roots` and outside every `privateDirs` entry, after
 * resolving symlinks and `..` on both sides; null otherwise. This is the only way a file is served, opened, deleted or
 * read for a transcript, so a user can never name a file in another user's folder (or this user's own private data).
 */
export const resolveFileInsideRoots = async (
  rawPath: string,
  roots: readonly string[],
  privateDirs: readonly string[] = []
): Promise<string | null> => {
  const trimmed = typeof rawPath === 'string' ? rawPath.trim() : ''
  if (!trimmed || trimmed.includes('\0')) {
    return null
  }
  try {
    const real = await realpath(path.resolve(trimmed))
    const realRoots = await Promise.all(roots.map((root) => realpath(root).catch(() => null)))
    if (!realRoots.some((root) => root !== null && root !== real && isInsideDir(root, real))) {
      return null
    }
    const realPrivate = await Promise.all(privateDirs.map((dir) => realpath(dir).catch(() => path.resolve(dir))))
    if (realPrivate.some((dir) => isInsideDir(dir, real))) {
      return null
    }
    return (await stat(real)).isFile() ? real : null
  } catch {
    return null
  }
}

/** Synchronous resolveFileInsideRoots, for callers that cannot await. */
export const resolveFileInsideRootsSync = (
  rawPath: string | null | undefined,
  roots: readonly string[],
  privateDirs: readonly string[] = []
): string | null => {
  const trimmed = typeof rawPath === 'string' ? rawPath.trim() : ''
  if (!trimmed || trimmed.includes('\0')) {
    return null
  }
  try {
    const real = realpathSync(path.resolve(trimmed))
    const realRoots = roots.map((root) => {
      try {
        return realpathSync(root)
      } catch {
        return null
      }
    })
    if (!realRoots.some((root) => root !== null && root !== real && isInsideDir(root, real))) {
      return null
    }
    if (privateDirs.some((dir) => isInsideDir(realOrResolved(dir), real))) {
      return null
    }
    return statSync(real).isFile() ? real : null
  } catch {
    return null
  }
}

interface LockableTaskInput {
  rawArgs?: readonly string[]
  options?: unknown
}

/**
 * A queued task as it may run here: raw yt-dlp argv is dropped, the download folder is locked inside `downloadDir` and the
 * runtime settings are locked. Applied to every task at run time, so tasks created before this patch, retries and RSS
 * items are covered too.
 */
export const lockTaskInput = <T extends LockableTaskInput>(input: T, downloadDir: string): T => {
  const { rawArgs: _dropped, ...rest } = input
  const options = (input.options ?? {}) as { customDownloadPath?: string; settings?: object }
  const lockedOptions = {
    ...options,
    customDownloadPath: options.customDownloadPath
      ? lockDownloadPath(options.customDownloadPath, downloadDir)
      : undefined,
    settings: lockRuntimeSettings(options.settings, downloadDir)
  }
  return { ...rest, options: lockedOptions } as unknown as T
}

// ---- URLs ----------------------------------------------------------------------------------------------------------

/** Ports a media URL may use (as services/opengrab-worker/gateway/urlcheck.py). */
const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443'])
const BLOCKED_HOSTS = new Set(['localhost', 'metadata', 'metadata.google.internal', 'instance-data'])
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home.arpa']

const blocked = new net.BlockList()
const BLOCKED_V4: Array<[string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local, including 169.254.169.254 (cloud metadata)
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4] // reserved and broadcast
]
const BLOCKED_V6: Array<[string, number]> = [
  ['::', 96], // unspecified, loopback and IPv4-compatible
  ['64:ff9b::', 96], // NAT64: can reach any IPv4 address
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8] // multicast
]
for (const [network, prefix] of BLOCKED_V4) {
  blocked.addSubnet(network, prefix, 'ipv4')
}
for (const [network, prefix] of BLOCKED_V6) {
  blocked.addSubnet(network, prefix, 'ipv6')
}

/** The IPv4 address inside an IPv4-mapped IPv6 address (::ffff:a.b.c.d or ::ffff:hhhh:hhhh), else null. */
const mappedIpv4 = (address: string): string | null => {
  const match = /^(?:0{1,4}:){5}ffff:(.+)$/i.exec(address) ?? /^::ffff:(.+)$/i.exec(address)
  if (!match) {
    return null
  }
  const tail = match[1]
  if (net.isIPv4(tail)) {
    return tail
  }
  const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(tail)
  if (!hex) {
    return null
  }
  const high = Number.parseInt(hex[1], 16)
  const low = Number.parseInt(hex[2], 16)
  return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`
}

/** Whether an IP address is a public unicast address (not private, loopback, link-local, metadata, reserved or multicast). */
export const isPublicAddress = (address: string): boolean => {
  const ip = address.replace(/^\[|\]$/g, '').split('%')[0]
  const family = net.isIP(ip)
  if (family === 4) {
    return !blocked.check(ip, 'ipv4')
  }
  if (family === 6) {
    const v4 = mappedIpv4(ip)
    if (v4) {
      return net.isIPv4(v4) && !blocked.check(v4, 'ipv4')
    }
    return !blocked.check(ip, 'ipv6')
  }
  return false
}

const UNSAFE_URL_MESSAGES: Record<string, string> = {
  url_internal: 'This address points to a private or internal network and cannot be downloaded.',
  url_unresolvable: 'This address could not be found.',
  url_scheme: 'Only http(s) links can be downloaded.',
  url_invalid: 'This is not a valid public http(s) link.'
}

export class UnsafeUrlError extends Error {
  readonly code: string
  constructor(code: string) {
    super(UNSAFE_URL_MESSAGES[code] ?? UNSAFE_URL_MESSAGES.url_invalid)
    this.name = 'UnsafeUrlError'
    this.code = code
  }
}

export type HostLookup = (host: string) => Promise<string[]>

const defaultLookup: HostLookup = async (host) =>
  (await dnsLookup(host, { all: true, verbatim: true })).map((record) => record.address)

/**
 * Throw UnsafeUrlError unless `raw` is an http(s) URL to a public host: every address the host resolves to must be public.
 * A first layer only: yt-dlp may still follow redirects chosen by the remote site (see UPSTREAM.md).
 *
 * @returns The parsed URL.
 */
export const assertPublicHttpUrl = async (raw: string, lookup: HostLookup = defaultLookup): Promise<URL> => {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text || text.length > 4096 || /\s/.test(text)) {
    throw new UnsafeUrlError('url_invalid')
  }
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw new UnsafeUrlError('url_invalid')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UnsafeUrlError('url_scheme')
  }
  if (url.username || url.password || !ALLOWED_PORTS.has(url.port)) {
    throw new UnsafeUrlError('url_invalid')
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '')
  if (!host || BLOCKED_HOSTS.has(host) || BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    throw new UnsafeUrlError('url_internal')
  }
  if (net.isIP(host)) {
    if (!isPublicAddress(host)) {
      throw new UnsafeUrlError('url_internal')
    }
    return url
  }
  let addresses: string[]
  try {
    addresses = await lookup(host)
  } catch {
    throw new UnsafeUrlError('url_unresolvable')
  }
  if (addresses.length === 0) {
    throw new UnsafeUrlError('url_unresolvable')
  }
  // One private record is enough to refuse: the resolver may hand yt-dlp that one.
  if (!addresses.every(isPublicAddress)) {
    throw new UnsafeUrlError('url_internal')
  }
  return url
}

// ---- Limits --------------------------------------------------------------------------------------------------------

type Env = Record<string, string | undefined>

const positive = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

/** Size and length limits for one download (VIDBEE_MAX_FILE_MB, default 2048; VIDBEE_MAX_DURATION_S, default 7200). */
export const downloadLimits = (env: Env = process.env) => ({
  maxFileMb: Math.floor(positive(env.VIDBEE_MAX_FILE_MB, 2048)),
  maxDurationSeconds: Math.floor(positive(env.VIDBEE_MAX_DURATION_S, 7200))
})

/** yt-dlp arguments that enforce downloadLimits(). A video whose length is unknown (e.g. a live stream) is skipped too. */
export const downloadLimitArgs = (env: Env = process.env): string[] => {
  const { maxFileMb, maxDurationSeconds } = downloadLimits(env)
  return ['--max-filesize', `${maxFileMb}M`, '--match-filter', `duration<=${maxDurationSeconds}`]
}

/** Downloads one user's API runs at once (VIDBEE_MAX_CONCURRENT, default 2). */
export const maxConcurrentDownloads = (env: Env = process.env): number =>
  Math.floor(positive(env.VIDBEE_MAX_CONCURRENT, 2))
