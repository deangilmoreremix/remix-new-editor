// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SmartDramaStudio } from '../SmartDramaStudio.js';

describe('SmartDrama inside this app', () => {
  it('frames the studio from this address, under the studio banner', () => {
    const el = SmartDramaStudio();
    const frame = el.querySelector('iframe');
    expect(frame.getAttribute('src')).toBe('/smartdrama-app/');
    expect(el.querySelector('[data-studio-header="microdrama"]')).not.toBeNull();
    expect(frame.parentElement.className).toBe('studio-short-host');
    el.cleanup();
  });

  it('serves the frame and its backend files ahead of the app catch-all', () => {
    const toml = readFileSync('netlify.toml', 'utf8');
    const catchAll = toml.indexOf('from = "/*"\nto = "/index.html"');
    expect(catchAll).toBeGreaterThan(0);
    for (const [from, to] of [
      ['/smartdrama-app/*', 'https://go.smartvid.app/smartdrama-app/:splat'],
      ['/profile/*', 'https://smartvideo-microdrama-d41928b-latest-8000.app.beam.cloud/profile/:splat'],
    ]) {
      const at = toml.indexOf(`from = "${from}"\n  to = "${to}"\n  status = 200`);
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(catchAll);
    }
  });
});
