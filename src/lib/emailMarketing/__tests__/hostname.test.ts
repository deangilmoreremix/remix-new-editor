import { describe, expect, it } from 'vitest';
import { isPrivateAddress, parsePublicHostname } from '../hostname';

describe('parsePublicHostname', () => {
  it('accepts public names and strips scheme, path, trailing dot, :443', () => {
    expect(parsePublicHostname('Example.COM')).toEqual({ ok: true, hostname: 'example.com' });
    expect(parsePublicHostname('https://www.example.co.uk/path?x=1')).toEqual({ ok: true, hostname: 'www.example.co.uk' });
    expect(parsePublicHostname('example.com.')).toEqual({ ok: true, hostname: 'example.com' });
    expect(parsePublicHostname('example.com:443')).toEqual({ ok: true, hostname: 'example.com' });
    expect(parsePublicHostname('xn--bcher-kva.com')).toMatchObject({ ok: true });
  });
  it.each([
    '', '   ', 'localhost', 'foo.localhost', '127.0.0.1', '10.0.0.5', '169.254.169.254', '[::1]', '::1', '2001:db8::1',
    '0x7f000001', '2130706433', '192.168.1.1', 'printer.local', 'db.internal', 'nas.lan', 'host.home.arpa', 'a.corp',
    'example.com:8080', 'user:pw@example.com', 'single', 'bad_name.com', '-bad.example.com', 'a..b.com', 'exa mple.com',
    'foo.test', 'x.example', 'abc.onion',
  ])('refuses %j', (v) => {
    expect(parsePublicHostname(v).ok).toBe(false);
  });
  it('refuses non-strings and very long input', () => {
    expect(parsePublicHostname(undefined).ok).toBe(false);
    expect(parsePublicHostname({}).ok).toBe(false);
    expect(parsePublicHostname(`${'a'.repeat(70)}.com`).ok).toBe(false);
    expect(parsePublicHostname('a'.repeat(400)).ok).toBe(false);
  });
});

describe('isPrivateAddress', () => {
  it.each([
    '0.0.0.0', '10.1.2.3', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.0.1', '100.64.0.1', '224.0.0.1', '255.255.255.255',
    '::', '::1', 'fe80::1', 'fc00::1', 'fd12:3456::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2001:db8::1', 'not-an-ip', '999.1.1.1',
  ])('treats %s as non-public', (ip) => expect(isPrivateAddress(ip)).toBe(true));
  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '100.63.255.255', '93.184.216.34', '2606:4700:4700::1111', '2001:4860:4860::8888', '::ffff:8.8.8.8'])('treats %s as public', (ip) => expect(isPrivateAddress(ip)).toBe(false));
});
