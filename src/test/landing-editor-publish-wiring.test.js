import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

describe('Landing pages: the editor\'s own Publish button publishes', () => {
  const src = fs.readFileSync('src/components/LandingPagesStudio.js', 'utf8');

  it('wires onPublish to the shared publish toggle, not to Save', () => {
    expect(src).toMatch(/onPublish:\s*\(\)\s*=>\s*setPublished\(true\)/);
    expect(src).not.toMatch(/onPublish:\s*\(\)\s*=>\s*saveBtn\.click\(\)/);
  });

  it('the shared step saves with the requested flag (an already-live page stays live) and never throws on a missing template', () => {
    const i = src.indexOf('const setPublished');
    expect(i).toBeGreaterThan(0);
    const body = src.slice(i, i + 1400);
    expect(body).toContain('save(want === wasPublished ? {} : { published: want })');
    expect(body).toContain('tpl ? sampleSections');
    expect(body).toContain('Not published');
    expect(body).not.toContain('published: !wasPublished'); // the editor's Publish must never flip a live page offline
  });
});
