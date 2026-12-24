import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || "/tmp"), "agentsdr-help-"));
execFileSync("node", [path.join(here, "build.mjs"), OUT], { stdio: "pipe", env: { ...process.env, HELP_STRICT: "1" } }); // strict: an unresolved link or missing menu page fails the build
const HELP = process.env.HELP_BASE || JSON.parse(fs.readFileSync(path.join(here, "help.json"), "utf8")).paths.help; // the same base the child build uses (it inherits the environment)
const HELP_RE = HELP.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const brand = JSON.parse(fs.readFileSync(path.join(here, "../agentsdr/brand/brand.json"), "utf8"));
const docsJson = JSON.parse(fs.readFileSync(path.join(here, "../agentsdr/docs/docs.json"), "utf8"));
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const pages = walk(OUT).filter((f) => f.endsWith("index.html"));
const navCount = docsJson.navigation.tabs.flatMap((t) => t.groups.flatMap((g) => g.pages)).length;
const read = (f) => fs.readFileSync(f, "utf8");
const prose = (h) => h.replace(/<(pre|code|script|footer)\b[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ");

test("every page in the docs menu is built, plus the landing and about pages", () => assert.equal(pages.length, navCount + 2));
test("the upstream product name never appears in page prose (attribution lives in the footer and About page)", () => {
  for (const f of pages.filter((p) => !p.endsWith("about/index.html"))) assert.ok(!new RegExp(`(?<![\\w/.@-])${brand.from}(?![\\w-])`).test(prose(read(f))), f);
});
test("the new brand name is used", () => assert.ok(read(path.join(OUT, "quickstart/index.html")).includes(brand.name)));
test("code, commands and host names keep their original names", () => {
  const all = pages.map(read).join("\n");
  assert.ok(/<code[^>]*>[^<]*agentsdr/i.test(all), "identifiers inside code must stay as upstream wrote them");
  assert.ok(!all.includes(`${brand.name}.example`));
});
test("no unconverted MDX components leak into the output", () => {
  for (const f of pages) assert.ok(!/&lt;\/?(Steps?|Cards?|CardGroup|Accordion|AccordionGroup|Frame|Info|Note|Tip|Warning|Check|Tabs?)\b/.test(read(f)), f);
});
test("every internal link resolves to a built page or asset", () => {
  let checked = 0;
  for (const f of pages) for (const m of read(f).matchAll(new RegExp(`(?:href|src)="(${HELP_RE}[^"#]*)`, "g"))) {
    const p = path.join(OUT, m[1].slice(HELP.length));
    assert.ok(fs.existsSync(p), `${f} -> ${m[1]}`); checked++;
  }
  assert.ok(checked > 100, `only ${checked} links were inspected: the link pattern no longer matches the built pages`);
});
test("links to a heading on a page (#section) land on a heading id that exists", () => {
  let checked = 0;
  const ids = new Map(pages.map((f) => [f, new Set([...read(f).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))]));
  for (const f of pages) for (const m of read(f).matchAll(new RegExp(`href="(${HELP_RE}[^"#]*)#([^"]+)"`, "g"))) {
    const target = path.join(OUT, m[1].slice(HELP.length), m[1].endsWith("/") ? "index.html" : "");
    if (ids.has(target)) { assert.ok(ids.get(target).has(m[2]), `${f} -> ${m[1]}#${m[2]}`); checked++; }
  }
  assert.ok(checked > 0, "no cross-page #fragment links were inspected: the link pattern no longer matches the built pages");
  // same-page links (href="#section") must land on a heading of that same page
  for (const f of pages) for (const m of read(f).matchAll(/href="#([^"]+)"/g)) {
    if (/^(top|main|content)$/.test(m[1])) continue;
    assert.ok(ids.get(f).has(m[1]), `${f} -> #${m[1]}`);
  }
});
test("the search index holds each page's full text, not only its start", () => {
  const idx = JSON.parse(read(path.join(OUT, "assets/search-index.json")));
  assert.ok(idx.some((p) => p.x.length > 1800));
});
test("links to the original website and docs site are gone", () => {
  for (const f of pages) assert.ok(!/href="https?:\/\/((www|docs)\.)?agentsdr\.ai/.test(read(f)), f);
});
test("search index covers every page and carries no upstream name in titles", () => {
  const idx = JSON.parse(read(path.join(OUT, "assets/search-index.json")));
  assert.equal(idx.length, navCount);
  assert.ok(idx.every((p) => !new RegExp(`(?<![\\w/.@-])${brand.from}(?![\\w-])`).test(p.t + p.d)));
});
test("images and the film the pages use are shipped; missing upstream images are left out, not broken", () => {
  assert.ok(fs.existsSync(path.join(OUT, "assets/video/agentsdr-film.mp4")));
  // Every Google setup screenshot a page points at is shipped with it.
  const google = [...pages.map(read).join("\n").matchAll(/assets\/screenshots\/google\/[a-z0-9-]+\.jpg/g)].map((m) => m[0]);
  assert.ok(google.length > 0);
  for (const rel of google) assert.ok(fs.existsSync(path.join(OUT, rel)), `${rel}: referenced but not shipped`);
});

test("a video's cover picture is shipped and addressed under the help site", () => {
  const posters = [...pages.map(read).join("\n").matchAll(/poster="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(posters.length > 0);
  for (const href of posters) {
    const rel = href.replace(/^\/smartagentsdr-help\//, "");
    assert.notEqual(rel, href, `${href}: not under the help site`);
    assert.ok(fs.existsSync(path.join(OUT, rel)), `${href}: not shipped`);
  }
});

test("menu directions match the app's side menu", () => {
  const all = pages.map(read).join("\n");
  assert.doesNotMatch(all, /CRM → Pipeline|Workspace → Sending rules/);
});

test("screenshots retaken from the rebranded app replace upstream's, and every replacement matches a file upstream has", () => {
  const ovr = path.join(here, "overrides");
  const files = walk(ovr).map((f) => path.relative(ovr, f));
  assert.ok(files.length >= 33, "the retaken app screenshots are present");
  for (const rel of files) {
    assert.ok(fs.existsSync(path.join(here, "../agentsdr/docs", rel)), `${rel}: no such upstream image, so it would never be used`);
    const shipped = path.join(OUT, rel);
    if (fs.existsSync(shipped)) assert.ok(fs.readFileSync(shipped).equals(fs.readFileSync(path.join(ovr, rel))), `${rel}: the build must ship the retaken image`);
  }
  const used = files.filter((r) => fs.existsSync(path.join(OUT, r)));
  assert.ok(used.length >= 30, "the pages use the retaken screenshots");
});
