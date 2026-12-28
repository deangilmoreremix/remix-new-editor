// Keeps the three bridge files that patch 0002 CREATES inside the Postmill frontend byte-identical to bridge/src.
// `node services/postmill/bridge/scripts/patchSync.mjs` rewrites the patch; the unit test calls `checkPatch` and fails on drift.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const BRIDGE_SRC = join(here, '..', 'src');
export const PATCH_FILE = join(here, '..', '..', 'patches', '0002-smartvideo-bulk-create-video-output.patch');
export const DEST_DIR = 'apps/frontend/src/components/media-tools/designer/bulk-video';
export const SHARED_FILES = ['client.ts', 'protocol.ts', 'videoOptions.ts'];

const section = (name, text) => {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return [
    `diff --git a/${DEST_DIR}/${name} b/${DEST_DIR}/${name}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${DEST_DIR}/${name}`,
    `@@ -0,0 +1,${lines.length} @@`,
    ...lines.map((l) => `+${l}`),
  ].join('\n') + '\n';
};

/** The patch text with every shared-file section regenerated from bridge/src. */
export function renderPatch(patch) {
  const marker = /^diff --git a\/(\S+) b\/\S+$/gm;
  const starts = [...patch.matchAll(marker)].map((m) => ({ file: m[1], at: m.index }));
  let out = '';
  starts.forEach((s, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].at : patch.length;
    const name = s.file.startsWith(`${DEST_DIR}/`) ? s.file.slice(DEST_DIR.length + 1) : null;
    out += name && SHARED_FILES.includes(name) ? section(name, readFileSync(join(BRIDGE_SRC, name), 'utf8')) : patch.slice(s.at, end);
  });
  return patch.slice(0, starts[0]?.at ?? 0) + out;
}

export function checkPatch() {
  const current = readFileSync(PATCH_FILE, 'utf8');
  return { current, expected: renderPatch(current), inSync: renderPatch(current) === current };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { current, expected, inSync } = checkPatch();
  if (!inSync) writeFileSync(PATCH_FILE, expected);
  console.log(inSync ? 'patch already in sync' : 'patch rewritten from services/postmill/bridge/src');
  void current;
}
