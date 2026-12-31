/**
 * Loads the REAL hook validation code of patch 0003 for the tests: `smartvideo.hook.ts` and the patched `tool-permissions.ts`
 * are produced by applying `services/postmill/patches/0003-smartvideo-agent-tools-hook.patch` to a copy of the two pristine
 * vendor files it modifies (`vendor/postmill`, never edited). Only the hook's six imports of Nest/Mastra/DB-bound modules are
 * pointed at the small stand-ins in `hookStubs.ts`; the validation logic, the policy registry and the policy lookup are upstream's
 * and the patch's own code, unmodified.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../..');
const PATCH = join(root, 'services/postmill/patches/0003-smartvideo-agent-tools-hook.patch');
const VENDOR = join(root, 'vendor/postmill/libraries/nestjs-libraries/src/chat');
const GEN_ROOT = join(here, '.gen');
const CHAT = 'libraries/nestjs-libraries/src/chat';

export const hookSourcesPresent = existsSync(PATCH) && existsSync(join(VENDOR, 'tools/tool-permissions.ts'));

export async function loadRealHook(): Promise<{
  validateSmartVideoBundle: (bundle: unknown, existing: Record<string, unknown>) => { tools: Record<string, any>; policies: Record<string, any>; assignment: { media: string[]; ops: string[] } };
  resolveToolPolicy: (name: string, input?: unknown) => unknown;
  registerExternalToolPolicy: (name: string, policy: unknown) => void;
}> {
  // One folder per call: two test files load the hook in parallel and must not delete each other's generated tree.
  const GEN = join(GEN_ROOT, `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const tree = join(GEN, 'tree');
  rmSync(GEN, { recursive: true, force: true });
  mkdirSync(join(tree, CHAT, 'tools'), { recursive: true });
  cpSync(join(VENDOR, 'tools/tool-permissions.ts'), join(tree, CHAT, 'tools/tool-permissions.ts'));
  cpSync(join(VENDOR, 'load.tools.service.ts'), join(tree, CHAT, 'load.tools.service.ts'));
  execFileSync('patch', ['-p1', '-F0', '-f', '-s', '--no-backup-if-mismatch', '-i', PATCH], { cwd: tree, stdio: 'pipe' });
  const dir = join(tree, CHAT, 'tools');
  const swap: Array<[string, string]> = [
    ["'@mastra/core/tools'", "'./hookStubs'"],
    ["'@postmill-ai/nestjs-libraries/chat/agents/media.agent'", "'./hookStubs'"],
    ["'@postmill-ai/nestjs-libraries/chat/agents/ops.agent'", "'./hookStubs'"],
    ["'@postmill-ai/nestjs-libraries/chat/tools/tool-permissions'", "'./tool-permissions'"],
    ["'@postmill-ai/nestjs-libraries/chat/tools/tool.helpers'", "'./hookStubs'"],
    ["'@postmill-ai/nestjs-libraries/chat/auth.context'", "'./hookStubs'"],
  ];
  let src = readFileSync(join(dir, 'smartvideo.hook.ts'), 'utf8');
  for (const [from, to] of swap) {
    if (!src.includes(from)) throw new Error(`hook import changed upstream: ${from}`);
    src = src.split(from).join(to);
  }
  writeFileSync(join(dir, 'smartvideo.hook.ts'), src);
  cpSync(join(here, 'hookStubs.ts'), join(dir, 'hookStubs.ts'));
  const hook = await import(/* @vite-ignore */ join(dir, 'smartvideo.hook.ts'));
  const perms = await import(/* @vite-ignore */ join(dir, 'tool-permissions.ts'));
  return { validateSmartVideoBundle: hook.validateSmartVideoBundle, resolveToolPolicy: perms.resolveToolPolicy, registerExternalToolPolicy: perms.registerExternalToolPolicy };
}
