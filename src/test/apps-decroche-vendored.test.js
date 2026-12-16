// apps-decroche-vendored.test.js
//
// The vendored Décroche app (apps/decroche) is not part of the Vite build, so nothing else in the test suite would notice
// if a root .gitignore rule silently swallowed part of it — which is exactly what happened during the first import
// (`output/` swallowed src/Ai/Output, `*.jpg` swallowed docs/demo-poster.jpg). These checks fail if the vendored tree is
// incomplete, renamed, or if the provenance record drifts.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const APP = join(ROOT, 'apps/decroche');

describe('vendored Décroche app', () => {
  it('is a complete Symfony app, not a stub', () => {
    for (const path of [
      'composer.json',
      'composer.lock',
      'symfony.lock',
      'bin/console',
      'public/index.php',
      'config/packages/security.yaml',
      'config/packages/doctrine.yaml',
      'migrations',
      'src/Controller/CallController.php',
      'src/Entity/Company.php',
      'src/Entity/Member.php',
      'src/Voice/PocketTtsSynthesizer.php',
      'templates/base.html.twig',
      'translations',
    ]) {
      expect(existsSync(join(APP, path)), `${path} is missing from apps/decroche`).toBe(true);
    }
  });

  it('keeps the AI output schema classes the root gitignore used to swallow', () => {
    const dir = join(APP, 'src/Ai/Output');
    expect(existsSync(dir)).toBe(true);
    const files = readdirSync(dir).filter((f) => f.endsWith('.php'));
    // 18 classes at the vendored commit; the exact set matters less than "the folder was not emptied by git".
    expect(files.length).toBeGreaterThanOrEqual(15);
    expect(files).toContain('CoachReport.php');
    expect(files).toContain('Output.php');
    expect(existsSync(join(APP, 'tests/Unit/Ai/Output/CoachReportTest.php'))).toBe(true);
  });

  it('keeps the upstream licence and provenance record', () => {
    const licence = readFileSync(join(APP, 'LICENSE'), 'utf8');
    expect(licence).toContain('GNU AFFERO GENERAL PUBLIC LICENSE');
    expect(licence).toContain('Version 3, 19 November 2007');

    const upstream = readFileSync(join(APP, 'UPSTREAM.md'), 'utf8');
    expect(upstream).toContain('https://github.com/mbetixio/decroche');
    expect(upstream).toContain('78d172b1e50d71d16f8e23b9a91592b6baee9bed');
    expect(upstream).toContain('AGPL-3.0');
  });

  it('does not vendor upstream git metadata, CI, dependencies or runtime state', () => {
    for (const path of ['.git', '.github', 'vendor', 'var']) {
      expect(existsSync(join(APP, path)), `${path} must not be vendored`).toBe(false);
    }
  });

  it('has a real test suite and the upstream migrations', () => {
    const tests = readdirSync(join(APP, 'tests/Functional')).filter((f) => f.endsWith('.php'));
    expect(tests.length).toBeGreaterThan(10);
    const migrations = readdirSync(join(APP, 'migrations')).filter((f) => /^Version\d+\.php$/.test(f));
    expect(migrations.length).toBeGreaterThanOrEqual(4);
  });

  it('is not tracked by the parent git with any of its files ignored', () => {
    // `git check-ignore` exits 0 when a path is ignored. A vendored file that is ignored is a silent data loss bug.
    const probes = [
      'apps/decroche/src/Ai/Output/CoachReport.php',
      'apps/decroche/docs/demo-poster.jpg',
      'apps/decroche/.env',
    ];
    for (const probe of probes) {
      let ignored = false;
      try {
        execFileSync('git', ['check-ignore', '-q', probe], { cwd: ROOT, stdio: 'ignore' });
        ignored = true;
      } catch {
        ignored = false;
      }
      expect(ignored, `${probe} is ignored by git and would be lost`).toBe(false);
    }
  });

  it('ships the real voice assets the personas use', () => {
    const voices = join(APP, 'public/voices');
    expect(existsSync(join(voices, 'fr'))).toBe(true);
    const fr = readdirSync(join(voices, 'fr'));
    expect(fr.length).toBeGreaterThan(0);
    const size = fr.reduce((sum, f) => sum + statSync(join(voices, 'fr', f)).size, 0);
    expect(size).toBeGreaterThan(1024);
  });
});
