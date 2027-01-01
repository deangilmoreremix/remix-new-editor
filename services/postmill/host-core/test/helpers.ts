/** TEST-ONLY. Real Ed25519 keys and Postgres-shaped fakes; nothing under src/ imports this file. */
import { generateKeyPairSync } from 'node:crypto'
import { FakeClock } from '../../muapi/test/helpers'
import { createApprovalServiceFromEnv } from '../src/config'
import { createInMemoryApprovalRows } from '../src/store'

export function newKeyEnv(extra: Record<string, string> = {}) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  return {
    POSTMILL_APPROVAL_SIGNING_KEY: (privateKey.export({ type: 'pkcs8', format: 'pem' }) as string).replace(/\n/g, '\\n'),
    POSTMILL_APPROVAL_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'pem' }) as string,
    ...extra,
  } as Record<string, string>
}

export function makeHost(extraEnv: Record<string, string> = {}, extraOpts: Record<string, unknown> = {}) {
  const clock = new FakeClock()
  const rows = createInMemoryApprovalRows()
  const audit: any[] = []
  const env = newKeyEnv(extraEnv)
  const host = createApprovalServiceFromEnv(env, { rows, now: () => clock.now(), audit: (e) => audit.push(e), ...extraOpts })
  return { ...host, clock, rows, audit, env }
}

export const POST_BODY = (over: Record<string, unknown> = {}) => ({
  postId: 'post-1',
  asset: { type: 'video', url: 'https://cdn.example.com/v.mp4' },
  copy: { master: 'Hello world', platforms: { youtube: { title: 'My title' } }, title: 'My title' },
  destinations: [
    { id: 'd1', platform: 'youtube', accountId: '101', accountName: 'Main channel', enabled: true },
    { id: 'd2', platform: 'tiktok', accountId: '202', enabled: true },
  ],
  ...over,
})
