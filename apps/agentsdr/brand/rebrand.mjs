#!/usr/bin/env bun
// Shows the vendored AgentSDR app as "SmartAgentSDR". Host layer, not upstream.
//
//   bun brand/rebrand.mjs            dry run: counts what would change, writes nothing
//   bun brand/rebrand.mjs --apply    rewrites the allowlisted files IN PLACE (run it on a build copy, e.g. in Dockerfile.beam)
//   bun brand/rebrand.mjs --check    exits 1 if an allowlisted file still contains the upstream name
//
// The repository copy under apps/agentsdr stays exactly as upstream wrote it: only the Docker build runs --apply, on its own
// copy. See brand/README.md for what is and is not renamed.
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const root = process.argv.find((a) => a.startsWith("--root="))?.slice(7) ?? process.cwd();
const { from, name } = JSON.parse(readFileSync(new URL("./brand.json", import.meta.url), "utf8"));
const apply = process.argv.includes("--apply");
const check = process.argv.includes("--check");

// Files whose user-visible text is renamed. Everything else (MCP server identity, AI prompts, HTTP headers, webhook and
// agent names created in other products, stored markers, log lines, demo-mode text, the Chrome extension) keeps the upstream name.
const ALLOW = [
  /^src\/app\/.*\.tsx$/, // pages, layouts (browser titles), sign-in / sign-up / setup / consent
  /^src\/components\/(?!demo\/).*\.tsx?$/, // sidebar, logo, settings, CRM, WhatsApp, calls, analytics
  /^src\/lib\/auth\/(server|email)\.ts$/, // app name, auth email subjects and bodies
  /^src\/lib\/platform\/catalog\.ts$/, // Settings > integrations copy
  /^src\/lib\/meetings\/types\.ts$/, // Google Calendar connection errors
  /^src\/lib\/crm\/callRequested\.ts$/, // "call them" alert email
  /^src\/app\/api\/outreach\/mailboxes\/\[id\]\/send-test\/route\.ts$/, // test email subject and body
  /^src\/app\/api\/mcp\/route\.ts$/, // error text shown in the AI assistant
];
const SKIP_FILE = /\.test\.tsx?$/;
// Lines that keep the upstream name on purpose.
const SKIP_LINE = [/^\s*(\/\/|\*|\/\*|\{\/\*)/, /Call Recorder/, /github\.com\/Kandid-ai/];
// "AgentSDR" as a word of its own: not "SmartAgentSDR", not "X-AgentSDR-Send-Id", not ".../AgentSDR".
const WORD = new RegExp(`(?<![\\w/-])${from}(?![\\w-])`, "g");

const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    if (n === "node_modules" || n === ".next" || n === ".git") return [];
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

let files = 0, changed = 0, hits = 0;
const left = [];
for (const abs of walk(join(root, "src"))) {
  const rel = relative(root, abs).split(sep).join("/");
  if (SKIP_FILE.test(rel) || !ALLOW.some((r) => r.test(rel))) continue;
  files++;
  const lines = readFileSync(abs, "utf8").split("\n");
  let dirty = false;
  const out = lines.map((line, i) => {
    if (SKIP_LINE.some((r) => r.test(line)) || !WORD.test(line)) { WORD.lastIndex = 0; return line; }
    WORD.lastIndex = 0;
    if (check) { left.push(`${rel}:${i + 1}: ${line.trim().slice(0, 110)}`); return line; }
    hits += line.match(WORD).length;
    dirty = true;
    return line.replace(WORD, name);
  });
  if (dirty) { changed++; if (apply) writeFileSync(abs, out.join("\n")); }
}

if (check) {
  if (left.length) { console.error(`brand check: ${left.length} line(s) still say ${from}:\n${left.join("\n")}`); process.exit(1); }
  console.log(`brand check: ok (${files} files)`);
} else {
  console.log(`${apply ? "rebranded" : "dry run:"} ${hits} occurrence(s) in ${changed} of ${files} allowlisted file(s)${apply ? "" : " (pass --apply to write)"}`);
}
