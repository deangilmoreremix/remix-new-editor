import { describe, expect, it } from 'vitest';
import { countSpfLookups, parseDkim, parseDmarc, parseSpf, selectDmarc, selectSpf } from '../dnsRecords';

describe('SPF', () => {
  it('reads mechanisms and the all qualifier', () => {
    const p = parseSpf('v=spf1 include:_spf.google.com ip4:203.0.113.0/24 -all');
    expect(p.all).toBe('-');
    expect(p.includes).toEqual(['_spf.google.com']);
    expect(p.findings.some((f) => /hard fail/.test(f.message))).toBe(true);
  });
  it('treats ~all as soft fail (ok) and +all / ?all as faults', () => {
    expect(parseSpf('v=spf1 mx ~all').findings[0].level).toBe('ok');
    expect(parseSpf('v=spf1 +all').findings.some((f) => f.level === 'problem')).toBe(true);
    expect(parseSpf('v=spf1 a ?all').findings.some((f) => f.level === 'warning' && /neutral/.test(f.message))).toBe(true);
  });
  it('warns when there is no all or redirect, and on ptr', () => {
    expect(parseSpf('v=spf1 a mx').findings.some((f) => /no "all"/.test(f.message))).toBe(true);
    expect(parseSpf('v=spf1 ptr -all').findings.some((f) => /ptr/.test(f.message))).toBe(true);
    expect(parseSpf('v=spf1 redirect=_spf.example.net').findings.some((f) => /no "all"/.test(f.message))).toBe(false);
  });
  it('selects exactly one record: none, one, or multiple', () => {
    expect(selectSpf(['hello', 'google-site-verification=x']).status).toBe('missing');
    expect(selectSpf(['v=spf1 -all', 'other']).status).toBe('ok');
    const multi = selectSpf(['v=spf1 -all', 'V=SPF1 ~all']);
    expect(multi.status).toBe('multiple');
  });
  it('counts include/a/mx/redirect lookups recursively and flags more than 10', async () => {
    const zone: Record<string, string[]> = {
      'a.example': ['v=spf1 include:b.example include:c.example a mx -all'],
      'b.example': ['v=spf1 a mx ptr -all'],
      'c.example': ['v=spf1 include:d.example -all'],
      'd.example': ['v=spf1 a:x.example exists:y.example ~all'],
    };
    const get = async (n: string) => zone[n] || [];
    const r = await countSpfLookups('a.example', zone['a.example'][0], get);
    // a.example: include,include,a,mx = 4; b: a,mx,ptr = 3; c: include = 1; d: a, exists = 2
    expect(r.lookups).toBe(10);
    expect(r.exceeded).toBe(false);
    const over = await countSpfLookups('a.example', 'v=spf1 include:b.example include:c.example a mx a mx -all', get);
    expect(over.exceeded).toBe(true);
  });
  it('does not loop and reports an include with no record', async () => {
    const get = async (n: string) => (n === 'loop.example' ? ['v=spf1 include:gone.example include:a.example -all'] : []);
    const r = await countSpfLookups('a.example', 'v=spf1 include:loop.example -all', get);
    expect(r.problems.join(' ')).toMatch(/loops back/);
    expect(r.problems.join(' ')).toMatch(/gone\.example has no SPF/);
  });
});

describe('DMARC', () => {
  it('parses policy, subdomain policy, pct and rua', () => {
    const p = parseDmarc('v=DMARC1; p=quarantine; sp=none; pct=50; rua=mailto:a@x.com,mailto:b@x.com; adkim=s');
    expect(p.policy).toBe('quarantine');
    expect(p.subdomainPolicy).toBe('none');
    expect(p.pct).toBe(50);
    expect(p.rua).toHaveLength(2);
    expect(p.adkim).toBe('s');
    expect(p.findings.some((f) => /sp=none/.test(f.message))).toBe(true);
    expect(p.findings.some((f) => /pct=50/.test(f.message))).toBe(true);
  });
  it('flags p=none, a missing policy and non-mailto report addresses', () => {
    expect(parseDmarc('v=DMARC1; p=none; rua=mailto:r@x.com').findings.some((f) => f.level === 'warning')).toBe(true);
    expect(parseDmarc('v=DMARC1; rua=mailto:r@x.com').findings[0].level).toBe('problem');
    expect(parseDmarc('v=DMARC1; p=reject; rua=https://x').findings.some((f) => /mailto/.test(f.message))).toBe(true);
  });
  it('clamps a bad pct and selects a single record', () => {
    expect(parseDmarc('v=DMARC1; p=reject; pct=900').pct).toBe(100);
    expect(parseDmarc('v=DMARC1; p=reject; pct=abc').pct).toBe(100);
    expect(selectDmarc(['v=DMARC1; p=none', 'v=DMARC1; p=reject']).status).toBe('multiple');
    expect(selectDmarc(['v=spf1 -all']).status).toBe('missing');
    expect(selectDmarc(['v=DMARC1; p=none']).status).toBe('ok');
  });
});

describe('DKIM', () => {
  const key2048 = `v=DKIM1; k=rsa; p=${'A'.repeat(392)}`;
  it('finds a key record, a revoked key and a short key', () => {
    expect(parseDkim('google', [key2048])).toMatchObject({ found: true, revoked: false, weakKey: false });
    expect(parseDkim('s1', ['v=DKIM1; p='])).toMatchObject({ found: true, revoked: true });
    expect(parseDkim('k1', [`v=DKIM1; p=${'B'.repeat(216)}`]).weakKey).toBe(true);
  });
  it('reports not found for unrelated TXT', () => {
    expect(parseDkim('default', ['v=spf1 -all']).found).toBe(false);
    expect(parseDkim('default', []).found).toBe(false);
  });
});
