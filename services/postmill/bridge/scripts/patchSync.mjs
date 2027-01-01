// Keeps the three bridge files that patch 0002 CREATES inside the Postmill frontend byte-identical to bridge/src.
// `node services/postmill/bridge/scripts/patchSync.mjs` rewrites the patch; the unit test calls `checkPatch` and fails on drift.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const BRIDGE_SRC = join(here, '..', 'src');
export const PATCH_FILE = join(here, '..', '..', 'patches', '0002-smartvideo-bulk-create-video-output.patch');
export const DEST_DIR = 'apps/frontend/src/components/media-tools/designer/bulk-video';
export const SHARED_FILES = ['client.ts', 'protocol.ts', 'videoOptions.ts'];

export const PATCH_DIR = dirname(PATCH_FILE);

/**
 * Later patches (those after 0002 in apply order) may edit a shared file this patch creates (0072 edits protocol.ts for thread approvals). Their
 * hunks for `name`, in apply order. 0002 itself then carries the file as it was BEFORE them, i.e. bridge/src with these hunks reversed.
 */
export function laterHunks(name) {
  const dest = `${DEST_DIR}/${name}`;
  const hunks = [];
  for (const f of readdirSync(PATCH_DIR).filter((x) => x.endsWith('.patch')).sort()) {
    if (f <= basename(PATCH_FILE)) continue;
    const text = readFileSync(join(PATCH_DIR, f), 'utf8');
    const heads = [...text.matchAll(/^diff (?:-ruN|--git) a\/(\S+) b\/\S+$/gm)];
    heads.forEach((m, i) => {
      if (m[1] === dest) hunks.push({ patch: f, text: text.slice(m.index, i + 1 < heads.length ? heads[i + 1].index : text.length) });
    });
  }
  return hunks;
}

/** What 0002 must carry for `name`: bridge/src with every later patch's hunks for it reversed (last first). Plain bridge/src when none. */
export function carriedBody(name) {
  const current = readFileSync(join(BRIDGE_SRC, name), 'utf8');
  const hunks = laterHunks(name);
  if (hunks.length === 0) return current;
  const dir = mkdtempSync(join(tmpdir(), 'pm-sync-'));
  try {
    const target = join(dir, DEST_DIR, name);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, current);
    for (const [i, h] of [...hunks].reverse().entries()) {
      const file = join(dir, `h${i}.patch`);
      writeFileSync(file, h.text);
      execFileSync('patch', ['-R', '-p1', '-F0', '--no-backup-if-mismatch', '--silent', '-i', file], { cwd: dir, stdio: 'pipe' });
    }
    return readFileSync(target, 'utf8');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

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
    out += name && SHARED_FILES.includes(name) ? section(name, carriedBody(name)) : patch.slice(s.at, end);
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
