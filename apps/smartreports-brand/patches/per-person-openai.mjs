// Build-time patch: make upstream's own AI writing (the executive summary and recommendations in an audit report) use the OpenAI key of the person
// who started the audit, and never a key of the pod's own.
//
// Why a patch at all: upstream reads one OpenAI credential from the process environment (or a Codex login), in a process that has no idea who is
// signed in. The vendored copy in apps/smartreports stays byte-for-byte upstream (verify-upstream.mjs proves it); this script is applied to a COPY
// inside the Docker build, before `next build`. It changes two upstream files (and adds two, see "public-only fetch" below):
//   src/lib/ai/providers/openai.ts   the provider takes its key from a per-request scope instead of the environment
//   src/app/api/audit/route.ts       POST /api/audit opens that scope with the key the gateway put in the x-pr-openai-key request header
// The gateway (../gateway/gateway.mjs) deletes every x-pr-* header a browser sends, then adds x-pr-openai-key only for the signed-in person's own
// stored key, on POST /api/audit only. The key lives in memory in both processes and travels only over loopback inside the container.
//
// public-only fetch (files/public-only-fetch.ts, files/instrumentation.ts): two NEW files, src/lib/public-only-fetch.ts and src/instrumentation.ts, that make the
// server's global fetch refuse private, loopback and metadata addresses on every request and every redirect. Nothing existing is edited for it. If upstream ever
// ships its own src/instrumentation.ts the patch refuses to overwrite it and fails, which is the signal to merge the two by hand.
//
// Web Vitals zero values (src/lib/agents/tools/pagespeed.ts): upstream decides each Core Web Vital "passes" with `value ? value <= limit : false`, so a measured
// value of exactly 0 (a perfect layout shift, CLS 0) is read as a failure and reported as such. The patch tests for a number instead: `typeof value === "number"`.
// A metric that was not measured at all still counts as not passed, as before.
//
// Each edit must match exactly one place. If an upstream update moves the code, this script fails loudly (and so does verify-upstream.mjs), which is
// the signal to re-check the patch; it never half-applies.
//
// Usage: node per-person-openai.mjs <path to a copy of apps/smartreports>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MARK = 'SmartVideo patch: per-person OpenAI key';
export const FETCH_MARK = 'SmartVideo patch: public-only fetch';
export const VITALS_MARK = 'SmartVideo patch: zero-value Web Vitals';

// New files: path under the service root -> contents (kept as real, type-checked TypeScript next to this script).
const read = (name) => fs.readFileSync(new URL(`./files/${name}`, import.meta.url), 'utf8');
export const NEW_FILES = {
  'src/lib/public-only-fetch.ts': read('public-only-fetch.ts'),
  'src/instrumentation.ts': read('instrumentation.ts'),
};

export const FILES = {
  'src/lib/ai/providers/openai.ts': [
    {
      find: 'import OpenAI from "openai";\n',
      replace: `import OpenAI from "openai";
import { AsyncLocalStorage } from "node:async_hooks";
`,
    },
    {
      // Added right before the Codex state block, so every helper below can see the scope.
      find: `// ---------------------------------------------------------------------------
// Codex state
// ---------------------------------------------------------------------------
`,
      replace: `// ---------------------------------------------------------------------------
// ${MARK}
//
// Only the signed-in person's own key is ever used. It is held in a per-request scope (AsyncLocalStorage, kept on globalThis so every bundle of the
// server shares one), so two people's audits running at the same time cannot see each other's key. Outside a scope - or in one with no key - there
// is no OpenAI access at all: no environment key, no OAuth token, no Codex login.
// ---------------------------------------------------------------------------

type PersonScope = { apiKey: string; client?: OpenAI };

const PERSON_KEYS_ONLY = true;
const PERSON_KEY_SHAPE = /^sk-[A-Za-z0-9_-]{20,200}$/;
const personScope: AsyncLocalStorage<PersonScope> = ((globalThis as any).__smartReportsPersonKey ??= new AsyncLocalStorage<PersonScope>());

/** Runs fn (and everything it awaits) with this person's key. A missing or malformed key means "no AI for this run". */
export function runWithPersonOpenAIKey<T>(apiKey: string | null | undefined, fn: () => T): T {
  const key = typeof apiKey === "string" && PERSON_KEY_SHAPE.test(apiKey) ? apiKey : "";
  return personScope.run({ apiKey: key }, fn);
}

function buildPersonClient(apiKey: string): OpenAI {
  // Only the key and, if the operator set it, a base URL. Never the pod's organisation id: that would pair a stranger's key with our account.
  return new OpenAI({
    apiKey,
    maxRetries: 2,
    ...(process.env.OPENAI_BASE_URL ? { baseURL: process.env.OPENAI_BASE_URL } : {}),
  });
}

// ---------------------------------------------------------------------------
// Codex state
// ---------------------------------------------------------------------------
`,
    },
    {
      find: `function getCodexCreds(): CodexCredentials | null {
  if (_codexFailed) return null;
  return getCodexCredentials();
}`,
      replace: `function getCodexCreds(): CodexCredentials | null {
  if (PERSON_KEYS_ONLY) return null; // ${MARK}: a Codex login on the pod is never used
  if (_codexFailed) return null;
  return getCodexCredentials();
}`,
    },
    {
      find: `function getClient(): OpenAI | null {
  if (_client !== undefined) return _client;
`,
      replace: `function getClient(): OpenAI | null {
  // ${MARK}
  const scope = personScope.getStore();
  if (scope) return scope.apiKey ? (scope.client ??= buildPersonClient(scope.apiKey)) : null;
  if (PERSON_KEYS_ONLY) return null;

  if (_client !== undefined) return _client;
`,
    },
    {
      find: `export function isUsingCodex(): boolean {
  return !_codexFailed && getCodexCredentials() !== null;`,
      replace: `export function isUsingCodex(): boolean {
  if (PERSON_KEYS_ONLY) return false; // ${MARK}
  return !_codexFailed && getCodexCredentials() !== null;`,
    },
  ],
  'src/lib/agents/tools/pagespeed.ts': [
    {
      find: `    const lcpPass = lcp ? lcp <= 2500 : false;
    const clsPass = cls ? cls <= 0.1 : false;
    const inpPass = inp ? inp <= 200 : false;
`,
      // A value of 0 is a measurement (and the best possible one); only a missing value is "not passed".
      replace: `    // ${VITALS_MARK}: 0 is a real, passing measurement; only a missing value is "not passed"
    const lcpPass = typeof lcp === "number" ? lcp <= 2500 : false;
    const clsPass = typeof cls === "number" ? cls <= 0.1 : false;
    const inpPass = typeof inp === "number" ? inp <= 200 : false;
`,
    },
  ],
  'src/app/api/audit/route.ts': [
    {
      find: 'import { runAuditPipeline } from "@/lib/agents/orchestrator";\n',
      replace: `import { runAuditPipeline } from "@/lib/agents/orchestrator";
// ${MARK}
import { runWithPersonOpenAIKey } from "@/lib/ai/providers/openai";
`,
    },
    {
      find: '    runAuditPipeline({\n      businessName: input.businessName,',
      // The gateway sets this header from the signed-in person's own saved key (and removes any a browser sent).
      replace: '    runWithPersonOpenAIKey(request.headers.get("x-pr-openai-key"), () => runAuditPipeline({\n      businessName: input.businessName,',
    },
    {
      find: '      customDirection: input.customDirection || undefined,\n    })\n      .then(async ({ result, scores }) => {',
      replace: '      customDirection: input.customDirection || undefined,\n    }))\n      .then(async ({ result, scores }) => {',
    },
  ],
};

/** Applies every edit to the files under `root`. Throws, changing nothing on disk, if any file is missing, already patched or does not match. */
export function applyTo(root, files = FILES, newFiles = NEW_FILES) {
  const pending = [];
  for (const [rel, text] of Object.entries(newFiles)) {
    const file = path.join(root, rel);
    if (fs.existsSync(file)) throw new Error(`per-person-openai: ${rel} already exists. Upstream added it: merge the SmartVideo version by hand.`);
    pending.push([file, text, true]);
  }
  for (const [rel, edits] of Object.entries(files)) {
    const file = path.join(root, rel);
    if (!fs.existsSync(file)) throw new Error(`per-person-openai: ${rel} not found under ${root}`);
    let text = fs.readFileSync(file, 'utf8');
    if (text.includes(MARK)) throw new Error(`per-person-openai: ${rel} is already patched`);
    edits.forEach((e, i) => {
      const n = text.split(e.find).length - 1;
      if (n !== 1) throw new Error(`per-person-openai: edit ${i + 1} of ${rel} matched ${n} places (expected exactly 1). Upstream changed: re-check this patch.`);
      text = text.replace(e.find, () => e.replace);
    });
    pending.push([file, text]);
  }
  for (const [file, text, isNew] of pending) {
    if (isNew) fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  return pending.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.argv[2];
  if (!root) { console.error('Usage: node per-person-openai.mjs <path to a copy of apps/smartreports>'); process.exit(2); }
  try { console.log(`patched ${applyTo(path.resolve(root))} files`); } catch (e) { console.error(e.message); process.exit(1); }
}
