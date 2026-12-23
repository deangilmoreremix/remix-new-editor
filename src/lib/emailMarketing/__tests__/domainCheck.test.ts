import { describe, expect, it, vi } from 'vitest';
import { DomainCheckError, buildReports, parseDohAddresses, parseDohMx, parseDohTxt, parseRdap, runDomainCheck, type DomainIo, type TlsInfo } from '../domainCheck';

const goodTls: TlsInfo = {
  protocol: 'TLSv1.3', authorized: true, authorizationError: '', issuer: 'Test CA', subject: 'example.com',
  validFrom: '2026-01-01T00:00:00Z', validTo: new Date(Date.now() + 60 * 86_400_000).toISOString(), daysLeft: 60, altNames: ['example.com', '*.example.com'],
};
const key = `v=DKIM1; k=rsa; p=${'A'.repeat(392)}`;
function fakeIo(zone: Record<string, string[]>, over: Partial<DomainIo> = {}): DomainIo & { tlsCalls: string[] } {
  const tlsCalls: string[] = [];
  return {
    tlsCalls,
    txt: async (n) => zone[n] || [],
    mx: async () => [{ exchange: 'mx2.example.com', priority: 20 }, { exchange: 'mx1.example.com', priority: 10 }],
    addresses: async () => ['93.184.216.34'],
    tls: async (ip, host) => { tlsCalls.push(`${ip}|${host}`); return goodTls; },
    rdap: async () => parseRdap({ events: [{ eventAction: 'registration', eventDate: '2015-01-01T00:00:00Z' }, { eventAction: 'expiration', eventDate: '2030-01-01T00:00:00Z' }], entities: [{ roles: ['registrar'], vcardArray: ['vcard', [['fn', {}, 'text', 'Example Registrar']]] }] }),
    ...over,
  };
}

describe('runDomainCheck', () => {
  it('builds a strong report from fixture records', async () => {
    const io = fakeIo({
      'example.com': ['v=spf1 include:_spf.example.net -all'],
      '_spf.example.net': ['v=spf1 ip4:203.0.113.0/24 -all'],
      '_dmarc.example.com': ['v=DMARC1; p=reject; rua=mailto:d@example.com'],
      'google._domainkey.example.com': [key],
    });
    const r = await runDomainCheck('https://Example.com/', io);
    expect(r.domain).toBe('example.com');
    expect(r.spf.data?.status).toBe('ok');
    expect(r.spf.data?.lookups).toBe(1);
    expect(r.dkim.data?.anyFound).toBe(true);
    expect(r.mx.data?.records[0].exchange).toBe('mx1.example.com');
    expect(r.certificate.data?.findings.some((f) => f.level === 'ok')).toBe(true);
    expect(r.registration.data?.registrar).toBe('Example Registrar');
    expect(r.readiness.level).toBe('strong');
    expect(io.tlsCalls).toEqual(['93.184.216.34|example.com']);
    const reports = buildReports(r);
    expect(reports.map((x) => x.title)).toHaveLength(5);
  });
  it('reports missing records and says "selector not found" honestly', async () => {
    const r = await runDomainCheck('bare.example.org', fakeIo({}, { mx: async () => [] }));
    expect(r.spf.data?.status).toBe('missing');
    expect(r.dmarc.data?.status).toBe('missing');
    expect(r.dkim.data?.anyFound).toBe(false);
    expect(r.dkim.data?.note).toMatch(/Selector not found/);
    expect(r.dkim.data?.note).toMatch(/does not prove DKIM is missing/);
    expect(r.readiness.level).toBe('needs-work');
    expect(JSON.stringify(r)).not.toMatch(/guarantee|inbox placement is/i);
  });
  it('flags multiple SPF records and too many lookups', async () => {
    const r1 = await runDomainCheck('multi.example.org', fakeIo({ 'multi.example.org': ['v=spf1 -all', 'v=spf1 ~all'] }));
    expect(r1.spf.data?.status).toBe('multiple');
    const many = 'v=spf1 ' + Array.from({ length: 11 }, (_, i) => `include:i${i}.example.net`).join(' ') + ' -all';
    const r2 = await runDomainCheck('big.example.org', fakeIo({ 'big.example.org': [many] }));
    expect(r2.spf.data?.lookupsExceeded).toBe(true);
  });
  it('refuses invalid names and never touches the network', async () => {
    const io = fakeIo({});
    const spy = vi.spyOn(io, 'txt');
    await expect(runDomainCheck('127.0.0.1', io)).rejects.toMatchObject({ code: 'invalid-domain' });
    await expect(runDomainCheck('localhost', io)).rejects.toBeInstanceOf(DomainCheckError);
    expect(spy).not.toHaveBeenCalled();
    expect(io.tlsCalls).toEqual([]);
  });
  it('refuses a name that resolves to a private or metadata address before TLS', async () => {
    for (const addrs of [['10.0.0.8'], ['169.254.169.254'], ['93.184.216.34', '127.0.0.1'], ['::1']]) {
      const io = fakeIo({}, { addresses: async () => addrs });
      await expect(runDomainCheck('rebind.example.org', io)).rejects.toMatchObject({ code: 'private-address' });
      expect(io.tlsCalls).toEqual([]);
    }
  });
  it('still checks mail records for a domain with no website, and survives a failing section', async () => {
    const io = fakeIo({ 'nosite.example.org': ['v=spf1 -all'] }, { addresses: async () => [], rdap: async () => { throw new Error('RDAP 503'); } });
    const r = await runDomainCheck('nosite.example.org', io);
    expect(r.certificate.status).toBe('unavailable');
    expect(r.registration.status).toBe('unavailable');
    expect(r.spf.data?.status).toBe('ok');
  });
});

describe('DoH and RDAP parsing', () => {
  it('joins quoted TXT chunks', () => {
    expect(parseDohTxt({ Status: 0, Answer: [{ type: 16, data: '"v=spf1 include:a.example " "-all"' }, { type: 5, data: 'cname.' }] })).toEqual(['v=spf1 include:a.example -all']);
  });
  it('parses MX and addresses', () => {
    expect(parseDohMx({ Answer: [{ type: 15, data: '10 Mail.Example.com.' }] })).toEqual([{ priority: 10, exchange: 'mail.example.com' }]);
    expect(parseDohAddresses({ Answer: [{ type: 1, data: '1.2.3.4' }, { type: 28, data: '2606::1' }, { type: 5, data: 'x' }] })).toEqual(['1.2.3.4', '2606::1']);
  });
  it('computes domain age from RDAP', () => {
    const r = parseRdap({ events: [{ eventAction: 'registration', eventDate: '2020-01-01T00:00:00Z' }] }, Date.parse('2021-01-01T00:00:00Z'));
    expect(r.ageDays).toBe(366);
    expect(parseRdap({}).ageDays).toBeNull();
  });
});
