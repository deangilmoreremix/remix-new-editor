import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = path.resolve(__dirname, '../../../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const clipNames = (src, constName) => {
  const block = src.split(`const ${constName} = `)[1].split('};')[0];
  return [...block.matchAll(/\[\s*'([^']+)'/g)].map((m) => m[1]);
};

describe('landing videos are never shown twice', () => {
  const engines = clipNames(read('src/components/landing/sections/SixEnginesSection.jsx'), 'ENGINE_CLIPS');
  const apps = clipNames(read('src/components/landing/sections/AppsGridSection.jsx'), 'APP_CLIPS');
  const steps = clipNames(read('src/components/landing/sections/WorkflowSection.jsx'), 'STEP_CLIPS');

  it('engine tiles use six distinct files', () => {
    expect(engines.length).toBe(6);
    expect(new Set(engines).size).toBe(engines.length);
  });

  it('no file is shared between engines, apps grid and workflow steps', () => {
    const all = [...engines, ...new Set(apps), ...steps];
    expect(new Set(all).size).toBe(all.length);
  });

  it('no two files in public/landing-videos have identical bytes', () => {
    const dir = path.join(root, 'public/landing-videos');
    const seen = new Map();
    const dupes = [];
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.mp4'))) {
      const h = crypto.createHash('sha1').update(fs.readFileSync(path.join(dir, f))).digest('hex');
      if (seen.has(h)) dupes.push([seen.get(h), f]);
      else seen.set(h, f);
    }
    expect(dupes).toEqual([]);
  });
});
