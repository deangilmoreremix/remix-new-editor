// Proves apps/smartreports is still upstream's true code (apps/smartreports/UPSTREAM.md).
// Usage: node apps/smartreports-brand/verify-upstream.mjs <path-to-upstream-clone>
// (clone https://github.com/calesthio/PhantomReach at the commit named in brand.json). Exits 1 on any undocumented difference.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { applyTo, FILES as PATCHED_FILES, NEW_FILES as ADDED_FILES } from "./patches/per-person-openai.mjs";
import { applyBranding, BRAND_FILES, uncovered } from "./patches/smartreports-branding.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const ours = path.resolve(here, "../smartreports");
const brand = JSON.parse(fs.readFileSync(path.join(here, "brand.json"), "utf8"));
const upstream = process.argv[2] && path.resolve(process.argv[2]);
if (!upstream || !fs.existsSync(path.join(upstream, "package.json"))) { console.error("Pass the path to a clone of the upstream repository."); process.exit(2); }

// Build output, installs and the local SQLite data folder (created when the app runs) are never compared. These upstream paths are deliberately not vendored (UPSTREAM.md).
const skip = /(^|\/)(node_modules|\.next|dist|\.git|\.github|\.cursor|\.continue|\.aider\.conf\.yml|AGENTS\.md|CLAUDE\.md|GEMINI\.md|CONVENTIONS\.md|next-env\.d\.ts|test-results|playwright-report|data)(\/|$)/;
const allowedAdded = ["UPSTREAM.md"]; // the only file we add; nothing upstream is modified

const walk = (d, base = d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(d, e.name); const rel = path.relative(base, p);
  if (skip.test(rel)) return [];
  return e.isDirectory() ? walk(p, base) : [rel];
});
const hash = (f) => crypto.createHash("sha1").update(fs.readFileSync(f)).digest("hex");

const mine = walk(ours); const theirs = walk(upstream);
const theirSet = new Set(theirs); const mineSet = new Set(mine);
const modified = mine.filter((f) => theirSet.has(f) && hash(path.join(ours, f)) !== hash(path.join(upstream, f)));
const added = mine.filter((f) => !theirSet.has(f) && !allowedAdded.includes(f));
const missing = theirs.filter((f) => !mineSet.has(f));
const bad = modified.length + added.length + missing.length;
console.log(`${bad ? "FAIL" : "ok  "} smartreports: ${mine.filter((f) => theirSet.has(f)).length - modified.length} byte-identical${bad ? "" : ", no local changes."}`);
for (const [label, list] of [["modified", modified], ["not upstream", added], ["missing from vendored copy", missing]]) for (const f of list.slice(0, 15)) console.log(`      ${label}: ${f}`);
const head = (() => { try { return fs.readFileSync(path.join(upstream, ".git/HEAD"), "utf8").trim(); } catch { return ""; } })();
console.log(`expected upstream commit: ${brand.upstream.commit}${head ? ` (clone HEAD: ${head.slice(0, 40)})` : ""}`);

// The build-time patch (patches/per-person-openai.mjs) must still fit upstream's code, or an upstream update would silently lose per-person keys.
// Try it on a throwaway copy of the files it touches, taken from the upstream clone being verified.
let patchBad = 0;
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pr-patch-"));
  try {
    for (const rel of Object.keys(PATCHED_FILES)) { fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true }); fs.copyFileSync(path.join(upstream, rel), path.join(tmp, rel)); }
    // Files the patch adds must not exist upstream yet (if they do, the patch would overwrite upstream's own).
    for (const rel of Object.keys(ADDED_FILES)) if (fs.existsSync(path.join(upstream, rel))) { fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true }); fs.copyFileSync(path.join(upstream, rel), path.join(tmp, rel)); }
    applyTo(tmp);
    console.log("ok   build-time patches (per-person OpenAI key, public-only fetch, Web Vitals) still apply cleanly to upstream.");
    // The branding patch is tried on the whole upstream src (it edits many files, and a new visible name upstream adds later must be caught).
    fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
    fs.cpSync(path.join(upstream, "src"), path.join(tmp, "src"), { recursive: true });
    applyBranding(tmp);
    const left = uncovered(tmp);
    if (left.length) throw new Error(`the branding patch leaves the old name visible in:\n  ${left.join("\n  ")}`);
    console.log(`ok   branding patch (${Object.keys(BRAND_FILES).length} files) applies cleanly and no visible old name is left.`);
  } catch (e) { patchBad = 1; console.log(`FAIL build-time patch: ${e.message}`); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
process.exit(bad || patchBad ? 1 : 0);
