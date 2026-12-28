// The SmartSales AI studio embeds its hosted workspace. netlify.toml's Content-Security-Policy frame-src held a per-version Beam
// per-version address that changes on every deploy, so the browser blocked the real pod and the
// workspace area stayed blank. This pins the stable address and keeps the policy narrow.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const toml = readFileSync(resolve(process.cwd(), 'netlify.toml'), 'utf8');
const POD = 'https://smartvideo-smartsales-ai-4b15d30-latest-8080.app.beam.cloud';
const csp = (toml.match(/Content-Security-Policy = "([^"]*frame-src[^"]*)"/) || [])[1] || '';
const frameSrc = (csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('frame-src ')) || '');

describe('netlify.toml frame-src for the SmartSales AI workspace', () => {
  it('allows the pod stable address', () => {
    expect(frameSrc).toContain("'self'");
    expect(frameSrc).toContain(POD);
  });
  it('no longer lists the dead per-version or old latest-80 address, and has no wildcard or http origin', () => {
    expect(frameSrc).not.toContain('9bd58132-7888-4ac4-96a4-bfd2286ca3f6');
    expect(frameSrc).not.toContain('smartvideo-smartsales-ai-4b15d30-latest-80.app');
    expect(frameSrc).not.toMatch(/\*|http:\/\//);
  });
  it('keeps the SmartReports pod it already allowed', () => {
    expect(frameSrc).toContain('https://b6f1eeea-ce34-4200-a56d-b988b318bb38-3000.app.beam.cloud');
  });
  it('keeps frame-ancestors limited to the known SmartVideo origins', () => {
    expect(csp).toContain("frame-ancestors 'self' https://smartvid.app");
    expect(csp).not.toContain('frame-ancestors *');
  });
});
