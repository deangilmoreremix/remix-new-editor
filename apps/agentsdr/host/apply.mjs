#!/usr/bin/env bun
// Makes the vendored app sign in through SmartVideo only. Host layer, not upstream (see host/README.md).
//
//   bun host/apply.mjs            dry run: reports what would change, writes nothing
//   bun host/apply.mjs --apply    patches the tree IN PLACE (run it on a build copy, e.g. in Dockerfile.beam)
//   bun host/apply.mjs --check    exits 1 unless the tree is fully patched
//
// Every edit is anchored to exact upstream text and must match exactly once: if upstream changes and an anchor is
// missing, this fails the build instead of quietly leaving a login open.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const root = process.argv.find((a) => a.startsWith("--root="))?.slice(7) ?? process.cwd();
const apply = process.argv.includes("--apply");
const check = process.argv.includes("--check");
const { frameAncestors } = JSON.parse(readFileSync(join(HERE, "hosts.json"), "utf8"));

/** [file, anchor (exact upstream text), replacement, marker proving it is applied] */
const PATCHES = [
  ["src/lib/auth/server.ts", 'import { jwt, organization } from "better-auth/plugins";', 'import { jwt, organization } from "better-auth/plugins";\nimport { clerkSso } from "./clerkSso";', 'from "./clerkSso"'],
  // No email + password: no sign-in, sign-up, verification or password reset endpoints.
  ["src/lib/auth/server.ts", "  emailAndPassword: {\n    enabled: true,", "  emailAndPassword: {\n    enabled: false,", "  emailAndPassword: {\n    enabled: false,"],
  // No Google either: it would be a second way in that skips SmartVideo.
  ["src/lib/auth/server.ts", "const googleConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);", "const googleConfigured = false; // SmartVideo single sign-on is the only way in", "const googleConfigured = false;"],
  ["src/lib/auth/server.ts", "  plugins: [\n    organization({", "  plugins: [\n    clerkSso(),\n    organization({", "    clerkSso(),"],
  // First-run setup lets whoever arrives first create the admin of an empty instance: closed.
  ["src/lib/auth/setup.ts", "  const [anyUser] = await db.select({ id: users.id }).from(users).limit(1);\n  return !anyUser;", "  return false; // SmartVideo single sign-on creates every account; nobody can claim an empty instance", "SmartVideo single sign-on creates every account"],
  // Only the SmartVideo sites may frame the app (clickjacking).
  ["next.config.ts", "  async redirects() {", `  async headers() {\n    return [{ source: "/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors ${frameAncestors.join(" ")}" }] }];\n  },\n\n  async redirects() {`, "frame-ancestors"],
];

const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const overlay = walk(join(HERE, "overlay")).map((abs) => ({ abs, rel: relative(join(HERE, "overlay"), abs).split(sep).join("/") }));

const problems = [];
let changes = 0;
for (const [file, anchor, replacement, marker] of PATCHES) {
  const path = join(root, file);
  if (!existsSync(path)) { problems.push(`missing file ${file}`); continue; }
  const text = readFileSync(path, "utf8");
  if (text.includes(marker) && !text.includes(anchor)) continue; // already applied
  const n = text.split(anchor).length - 1;
  if (n !== 1) { problems.push(`${file}: anchor matched ${n} times (expected 1): ${JSON.stringify(anchor.slice(0, 70))}`); continue; }
  changes++;
  if (apply) writeFileSync(path, text.replace(anchor, () => replacement));
}
for (const { abs, rel } of overlay) {
  const dest = join(root, rel);
  const want = readFileSync(abs, "utf8");
  if (existsSync(dest) && readFileSync(dest, "utf8") === want) continue;
  changes++;
  if (apply) { mkdirSync(dirname(dest), { recursive: true }); writeFileSync(dest, want); }
}

if (check || apply) {
  // Verify the result from the files themselves, not from what this script meant to do.
  for (const [file, , , marker] of PATCHES) {
    const path = join(root, file);
    if (!existsSync(path) || !readFileSync(path, "utf8").includes(marker)) problems.push(`not applied: ${file} (${JSON.stringify(marker.slice(0, 50))})`);
  }
  for (const { rel } of overlay) {
    const dest = join(root, rel);
    if (!existsSync(dest) || readFileSync(dest, "utf8") !== readFileSync(join(HERE, "overlay", rel), "utf8")) problems.push(`not applied: ${rel}`);
  }
  if (readFileSync(join(root, "src/lib/auth/server.ts"), "utf8").includes("enabled: true,\n    requireEmailVerification")) problems.push("email + password is still enabled");
}

if (problems.length) {
  console.error(`sso host layer: ${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(check ? "sso host layer: ok (login disabled, setup closed, SSO entry in place)" : `${apply ? "applied" : "dry run:"} ${changes} change(s)${apply ? "" : " (pass --apply to write)"}`);
