// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { handle, rateLimited } from '../bizintel-domain-check.mts'
import type { DomainIo } from '../../../src/lib/emailMarketing/domainCheck'

const io = (addresses: string[] = ['93.184.216.34']): DomainIo => ({
  txt: async (n) => (n === 'ok.example.com' ? ['v=spf1 -all'] : []),
  mx: async () => [],
  addresses: async () => addresses,
  tls: async () => ({ protocol: 'TLSv1.3', authorized: true, authorizationError: '', issuer: 'CA', subject: 's', validFrom: '', validTo: new Date(Date.now() + 9e9).toISOString(), daysLeft: 100, altNames: ['ok.example.com'] }),
  rdap: async () => null,
})
let n = 0
const verify = async (token: string) => (token === 'good' ? { userId: `user_${n}` } : null)
const post = (body: unknown, h: Record<string, string> = { authorization: 'Bearer good' }) =>
  new Request('https://x.test/api/bizintel/domain-check', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'x-nf-client-connection-ip': `198.51.100.${++n}`, ...h } })

describe('bizintel-domain-check handler', () => {
  it('requires a signed-in customer', async () => {
    const res = await handle(post({ domain: 'ok.example.com' }, {}), io(), verify)
    expect(res.status).toBe(401)
    expect((await handle(post({ domain: 'ok.example.com' }, { authorization: 'Bearer bad' }), io(), verify)).status).toBe(401)
  })
  it('rejects non-POST, bad JSON and bad hostnames', async () => {
    expect((await handle(new Request('https://x.test/', { method: 'GET' }), io(), verify)).status).toBe(405)
    expect((await handle(post('{nope'), io(), verify)).status).toBe(400)
    expect((await handle(post({ domain: '169.254.169.254' }), io(), verify)).status).toBe(400)
    expect((await handle(post({ domain: 'localhost' }), io(), verify)).status).toBe(400)
  })
  it('refuses a domain that resolves to an internal address', async () => {
    const res = await handle(post({ domain: 'rebind.example.com' }), io(['10.0.0.1']), verify)
    expect(res.status).toBe(422)
  })
  it('returns a report with no-store', async () => {
    const res = await handle(post({ domain: 'ok.example.com' }), io(), verify)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = await res.json()
    expect(body.report.spf.data.status).toBe('ok')
  })
  it('rate limits per caller', async () => {
    const now = 1_000_000
    expect([1, 2, 3, 4].map(() => rateLimited('ip:t', 4, now))).toEqual([false, false, false, false])
    expect(rateLimited('ip:t', 4, now + 1)).toBe(true)
    expect(rateLimited('ip:t', 4, now + 61_000)).toBe(false)
  })
})
