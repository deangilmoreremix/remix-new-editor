// Patch 0008 carries the Postmill-side channel sync client verbatim (next to the copy of protocol.ts that patch 0002 creates, so its
// `./protocol` import resolves unchanged). Fails on drift: edit bridge/src/channelSync.ts, then regenerate the patch (see README).
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const PATCH = join(repo, 'services/postmill/patches/0008-smartvideo-channel-sync.patch');
const DEST = 'apps/frontend/src/components/media-tools/designer/bulk-video/channelSync.ts';

/** The added content of a file the patch creates (diff -ruN: `--- a/x`, `+++ b/x`, `@@ -0,0 +1,N @@`, N `+` lines). */
export function carriedFile(patch: string, path: string): string | null {
  const head = `+++ b/${path}\t`;
  const at = patch.indexOf(`\n${head}`);
  if (at < 0) return null;
  const rest = patch.slice(patch.indexOf('\n', at + 1) + 1);
  const hunk = /^@@ -0,0 \+1,(\d+) @@\n/.exec(rest);
  if (!hunk) return null;
  const lines = rest.slice(hunk[0].length).split('\n').slice(0, Number(hunk[1]));
  return lines.map((l) => l.slice(1)).join('\n') + '\n';
}

describe('patch 0008 carries the bridge channel sync client', () => {
  const patch = readFileSync(PATCH, 'utf8');
  it('channelSync.ts in the patch is byte-identical to bridge/src/channelSync.ts', () => {
    const carried = carriedFile(patch, DEST);
    expect(carried, `${DEST} not found in the patch`).not.toBeNull();
    expect(carried).toBe(readFileSync(join(repo, 'services/postmill/bridge/src/channelSync.ts'), 'utf8'));
  });
  it('its only import is ./protocol, which patch 0002 carries verbatim from bridge/src/protocol.ts', () => {
    const src = readFileSync(join(repo, 'services/postmill/bridge/src/channelSync.ts'), 'utf8');
    expect([...src.matchAll(/from '([^']+)'/g)].map((m) => m[1])).toEqual(['./protocol']);
  });
});
