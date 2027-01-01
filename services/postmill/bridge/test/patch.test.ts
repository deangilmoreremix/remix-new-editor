import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { DEST_DIR, PATCH_FILE, SHARED_FILES, carriedBody, checkPatch } from '../scripts/patchSync.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const upstreamDir = 'apps/frontend/src/components/media-tools/designer';
const dialog = join(repo, 'vendor/postmill', upstreamDir, 'bulk-create-dialog.tsx');
const haveVendor = existsSync(dialog);
const havePatch = spawnSync('patch', ['--version']).status === 0;
const tmp: string[] = [];
afterAll(() => { for (const d of tmp) rmSync(d, { recursive: true, force: true }); });

describe('patch 0002 (Bulk Create video output)', () => {
  it('carries bridge/src verbatim for the files it creates in the Postmill frontend', () => {
    const { inSync } = checkPatch();
    expect(inSync, 'run: node services/postmill/bridge/scripts/patchSync.mjs').toBe(true);
    const patch = readFileSync(PATCH_FILE, 'utf8');
    for (const name of SHARED_FILES) {
      // Patch 0072 edits protocol.ts after this patch created it (thread approvals): 0002 carries bridge/src with those hunks reversed.
      const body = carriedBody(name).replace(/\n$/, '').split('\n').map((l) => `+${l}`).join('\n');
      expect(patch).toContain(`+++ b/${DEST_DIR}/${name}\n@@ -0,0 +1,${body.split('\n').length} @@\n${body}\n`);
    }
  });

  it('touches only the dialog and the three new bulk-video files, never the PNG backend', () => {
    const files = [...readFileSync(PATCH_FILE, 'utf8').matchAll(/^\+\+\+ b\/(\S+)$/gm)].map((m) => m[1]);
    expect(files).toEqual([`${upstreamDir}/bulk-create-dialog.tsx`, ...SHARED_FILES.map((n) => `${DEST_DIR}/${n}`)]);
  });

  it.skipIf(!haveVendor || !havePatch)('applies to a pristine copy of upstream and leaves the PNG request path as it was', () => {
    const root = mkdtempSync(join(tmpdir(), 'pm-patch-'));
    tmp.push(root);
    mkdirSync(join(root, upstreamDir), { recursive: true });
    cpSync(dialog, join(root, upstreamDir, 'bulk-create-dialog.tsx'));
    execFileSync('patch', ['-p1', '--silent', '-i', PATCH_FILE], { cwd: root });
    for (const name of SHARED_FILES) expect(readFileSync(join(root, DEST_DIR, name), 'utf8')).toBe(carriedBody(name));
    const before = readFileSync(dialog, 'utf8');
    const after = readFileSync(join(root, upstreamDir, 'bulk-create-dialog.tsx'), 'utf8');
    // The original network calls and request bodies are byte-identical.
    for (const keep of ["fetch('/media/designs/bulk-generate'", "fetch('/media/designs/bulk-create', {", "`/media/designs/bulk-create/${jobId}`", 'nameBase: current.designName', 'sourceTemplateId:']) {
      expect(before).toContain(keep);
      expect(after).toContain(keep);
    }
    // ...and the only place a video batch is started is the bridge client, never a /media/designs call.
    expect(after.match(/\/media\/designs\//g)?.length).toBe(before.match(/\/media\/designs\//g)?.length);
    expect(after).toContain('client.startBatch(');
  });
});
