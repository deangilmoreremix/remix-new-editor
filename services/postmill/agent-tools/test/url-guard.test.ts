import { describe, expect, it } from 'vitest';
import { checkUrl, checkUrlWithDns, isPrivateOrReservedIp } from '../url-guard';

describe('checkUrl', () => {
  it.each([
    'https://example.com/a.mp4', 'https://cdn.example.co.uk/path/file.jpg?x=1#y', 'https://EXAMPLE.com:443/x', 'https://images.pexels.com/photos/1/a.jpeg',
  ])('allows %s', (u) => expect(checkUrl(u).ok).toBe(true));

  it.each([
    ['http://example.com/a', 'scheme'], ['ftp://example.com/a', 'scheme'], ['file:///etc/passwd', 'scheme'], ['javascript:alert(1)', 'scheme'],
    ['data:text/html;base64,AAAA', 'scheme'], ['blob:https://example.com/uuid', 'scheme'], ['//example.com/a', 'not valid'], ['example.com/a', 'not valid'],
    ['https://user:pw@example.com/', 'credentials'], ['https://user@example.com/', 'credentials'],
    ['https://example.com:8443/', 'port'], ['https://example.com:22/', 'port'],
    ['https://localhost/', 'internal'], ['https://LOCALHOST./', 'internal'], ['https://app.localhost/', 'internal'], ['https://printer.local/', 'internal'],
    ['https://metadata.google.internal/computeMetadata/v1/', 'internal'], ['https://db.internal/', 'internal'], ['https://intranet/', 'Single-label'],
    ['https://127.0.0.1/', 'IP'], ['https://10.1.2.3/', 'IP'], ['https://192.168.0.1/', 'IP'], ['https://172.16.0.1/', 'IP'], ['https://169.254.169.254/latest/meta-data/', 'IP'],
    ['https://8.8.8.8/', 'IP'], ['https://2130706433/', 'IP'], ['https://0x7f000001/', 'IP'], ['https://0177.0.0.1/', 'IP'], ['https://127.1/', 'IP'], ['https://0.0.0.0/', 'IP'],
    ['https://[::1]/', 'IP'], ['https://[::ffff:127.0.0.1]/', 'IP'], ['https://[fd00::1]/', 'IP'], ['https://[2001:db8::1]/', 'IP'],
    ['https://example.com/a b', 'whitespace'], ['https://example.com/\u0000', 'whitespace'], ['https://example.com\\@evil.com/', 'backslash'], ['', 'empty'],
  ])('rejects %s', (u) => expect(checkUrl(u).ok, u).toBe(false));

  it('rejects non-strings and very long URLs', () => {
    expect(checkUrl(undefined).ok).toBe(false);
    expect(checkUrl({ href: 'https://example.com' }).ok).toBe(false);
    expect(checkUrl(`https://example.com/${'a'.repeat(3000)}`).ok).toBe(false);
  });
});

describe('isPrivateOrReservedIp', () => {
  it.each(['10.0.0.1', '127.0.0.1', '169.254.1.1', '172.31.255.255', '192.168.1.1', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fc00::1', '::ffff:10.0.0.1'])('%s is private or reserved', (ip) => expect(isPrivateOrReservedIp(ip)).toBe(true));
  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '100.63.0.1', '2606:4700:4700::1111'])('%s is public', (ip) => expect(isPrivateOrReservedIp(ip)).toBe(false));
});

describe('checkUrlWithDns', () => {
  it('rejects a public-looking name that resolves to a private address (rebinding)', async () => {
    expect((await checkUrlWithDns('https://rebind.example.com/a', async () => ['127.0.0.1'])).ok).toBe(false);
    expect((await checkUrlWithDns('https://rebind.example.com/a', async () => ['93.184.216.34', '10.0.0.5'])).ok).toBe(false);
    expect((await checkUrlWithDns('https://ok.example.com/a', async () => ['93.184.216.34'])).ok).toBe(true);
  });
  it('rejects when the name does not resolve or the resolver fails', async () => {
    expect((await checkUrlWithDns('https://x.example.com/', async () => [])).ok).toBe(false);
    expect((await checkUrlWithDns('https://x.example.com/', async () => { throw new Error('nx'); })).ok).toBe(false);
  });
  it('without a resolver only the static rules apply (documented gap)', async () => {
    expect((await checkUrlWithDns('https://rebind.example.com/a')).ok).toBe(true);
  });
});
