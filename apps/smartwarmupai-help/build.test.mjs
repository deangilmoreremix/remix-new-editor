import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || "/tmp"), "help-"));
execFileSync("node", [path.join(here, "build.mjs"), OUT], { stdio: "pipe" });
const brand = JSON.parse(fs.readFileSync(path.join(here, "../smartwarmupai-brand/brand.json"), "utf8"));
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const pages = walk(OUT).filter((f) => f.endsWith("index.html"));
const OMITTED = ["development", "guides/warmbly-cloud", "guides/billing", "guides/ai-credits", "guides/partnership"]; // the self-hosting section, the cloud-link guide and the billing guides: SmartWarmupAI is hosted with no billing, see isOmitted in build.mjs
const srcCount = walk(path.join(here, "content/docs")).filter((f) => /\.mdx?$/.test(f)).length + walk(path.join(here, "agent")).filter((f) => f.endsWith(".md")).length - walk(path.join(here, "content/docs/development")).filter((f) => f.endsWith(".mdx")).length - 4 /* guides/warmbly-cloud, billing, ai-credits, partnership */;
const prose = (h) => h.replace(/<(pre|code|script|footer)\b[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ");

test("every upstream docs page and every agent document is built, plus the landing page", () => assert.equal(pages.length, srcCount + 1));
test("the upstream product name never appears in page prose (attribution lives in the footer and About page)", () => {
  for (const f of pages) assert.ok(!/\bWarmbly\b/.test(prose(fs.readFileSync(f, "utf8"))), f);
});
test("page prose never shows the upstream website, hosted app, docs host or social handle (installer URLs and the demo login are real identifiers and stay)", () => {
  const stay = /warmbly\.com\/(install|cli)\.sh|dev@warmbly\.com/gi;
  for (const f of pages) {
    const t = prose(fs.readFileSync(f, "utf8")).replace(stay, "");
    assert.ok(!/warmbly\.com|WarmblyHQ/i.test(t), `${f}: ${(t.match(/.{0,40}(warmbly\.com|WarmblyHQ).{0,40}/i) || [""])[0]}`);
  }
});
test("no page says the product is open source, names its licence, or carries an attribution line (third-party tools such as Apache Kafka are fine)", () => {
  for (const f of pages) {
    const t = prose(fs.readFileSync(f, "utf8"));
    assert.ok(!/open[- ]source|apache licen[sc]e|apache-2|based on the|about this documentation|reference copy|contributing guide/i.test(t), `${f}: ${(t.match(/.{0,40}(open[- ]source|apache licen[sc]e|apache-2|based on the|about this documentation|reference copy|contributing guide).{0,40}/i) || [""])[0]}`);
  }
});
test("pages about the source repository and its CI are not built, and nothing links to them", () => {
  for (const n of OMITTED) assert.ok(!fs.existsSync(path.join(OUT, n, "index.html")), n);
  for (const f of pages) { const h = fs.readFileSync(f, "utf8"); for (const n of OMITTED) assert.ok(!h.includes(`/${n}/`), `${f} links to ${n}`); }
});
test("page prose does not send readers to the project's GitHub repository, issues or Discord community", () => {
  for (const f of pages) {
    const h = fs.readFileSync(f, "utf8").replace(/<(pre|code|script|footer)\b[\s\S]*?<\/\1>/g, "");
    assert.ok(!/href="https?:\/\/(github\.com\/warmbly|dc\.warmbly)/i.test(h), f);
    assert.ok(!/community (helps|on Discord)|Community on Discord|GitHub issue/i.test(h.replace(/<[^>]+>/g, " ")), f);
  }
});
test("the new brand name is used", () => assert.ok(fs.readFileSync(path.join(OUT, "guides/mailboxes/index.html"), "utf8").includes(brand.name)));
test("code blocks keep technical names untouched", () => {
  const all = pages.map((f) => fs.readFileSync(f, "utf8")).join("\n");
  assert.ok(/<code[^>]*>[^<]*warmbly/i.test(all), "commands and settings in code must keep their original names");
  assert.ok(!all.includes(brand.name.toLowerCase() + "ctl"));
});
test("no unconverted MDX components leak into the output", () => {
  for (const f of pages) assert.ok(!/&lt;(Fold|Callout|Steps?|Cards?|Tabs?|ShortVersion)\b/.test(fs.readFileSync(f, "utf8")), f);
});
test("every internal link resolves to a built page or asset", () => {
  for (const f of pages) for (const m of fs.readFileSync(f, "utf8").matchAll(/href="(\/smartwarmupai-help\/[^"#]*)/g)) {
    const p = path.join(OUT, m[1].slice(brand.paths.help.length));
    assert.ok(fs.existsSync(p) || fs.existsSync(path.join(p, "index.html")), `${f} -> ${m[1]}`);
  }
});
test("links to the original site, hosted app and community are removed", () => {
  for (const f of pages) assert.ok(!/href="https?:\/\/([a-z0-9-]+\.)*warmbly\.com/.test(fs.readFileSync(f, "utf8")), f);
});
test("search index covers every page and carries no upstream name in titles", () => {
  const idx = JSON.parse(fs.readFileSync(path.join(OUT, "assets/search-index.json"), "utf8"));
  assert.equal(idx.length, srcCount);
  assert.ok(idx.every((p) => !/\bWarmbly\b/.test(p.t + p.d)));
});
test("images referenced by the guides are shipped", () => {
  for (const f of pages) for (const m of fs.readFileSync(f, "utf8").matchAll(/src="(\/smartwarmupai-help\/[^"]+)"/g)) assert.ok(fs.existsSync(path.join(OUT, m[1].slice(brand.paths.help.length))), m[1]);
});

test("agent documents are rebranded: skills are renamed and cross-references follow", () => {
  const skill = fs.readFileSync(path.join(here, "agent/skills/smartwarmupai-cli/SKILL.md"), "utf8");
  assert.match(skill, /^name: smartwarmupai-cli$/m);
  assert.ok(!/\bwarmbly-(cli|ops|api|install)\b/.test(skill.split("\n").filter((l) => !l.startsWith("    ") && !l.startsWith("```")).join("\n")));
  assert.ok(skill.includes("`warmbly`"), "the CLI binary name inside code must be kept");
});
test("the originals are kept verbatim next to the rebranded copies", () => {
  assert.ok(/^name: warmbly-api$/m.test(fs.readFileSync(path.join(here, "upstream/skills/warmbly-api/SKILL.md"), "utf8")));
  assert.ok(/^name: smartwarmupai-api$/m.test(fs.readFileSync(path.join(here, "agent/skills/smartwarmupai-api/SKILL.md"), "utf8")));
});

test("no upstream plan, pack or per-unit prices are published (amounts you set yourself, such as a top-up or a spend cap, are fine)", () => {
  const settable = /CAD \$10M|\$[0-9,.]+ to \$[0-9,]+|\*\*\$[0-9]+\*\*|\(default \$[0-9]+\)|\(\$[0-9.]+ by default|`\$0`|at least \$5|threshold \(\$[0-9.]+ by default|^\| \*\*(Add|Monthly limit|When the balance)|^\| (Tops up when|Each top-up|Monthly limit) /;
  for (const f of walk(path.join(here, "content/docs/guides")).concat(walk(path.join(here, "content/docs/learn")))) {
    for (const line of fs.readFileSync(f, "utf8").split("\n")) if (/\$[0-9]/.test(line)) assert.ok(settable.test(line), `${path.basename(f)}: ${line.slice(0, 140)}`);
  }
});

test("nothing is about self-hosting", () => {
  for (const f of pages) {
    const t = prose(fs.readFileSync(f, "utf8"));
    assert.ok(!/self[- ]?host|bare[- ]metal|coolify|fargate|docker[- ]compose|pool[-_]link|cloud[-_]link/i.test(t), `${f}: ${(t.match(/.{0,40}(self[- ]?host|bare[- ]metal|coolify|fargate|docker[- ]compose|pool[-_]link|cloud[-_]link).{0,40}/i) || [""])[0]}`);
  }
  for (const f of walk(path.join(here, "agent")).filter((f) => f.endsWith(".md"))) assert.ok(!/self[- ]?host|warmblyctl/i.test(fs.readFileSync(f, "utf8")), f);
});
test("nothing is about billing, plans, prices or an allowance", () => {
  const re = /billing|invoice|stripe|top-?ups?\b|\b(ai|workspace|usage) balance\b|\bsubscriptions? (plan|fee)|paid plan|free trial|\bpartnership plan\b|price list|ai credits/i;
  for (const f of pages) { const t = prose(fs.readFileSync(f, "utf8")); assert.ok(!re.test(t), `${f}: ${(t.match(new RegExp(`.{0,40}(${re.source}).{0,40}`, "i")) || [""])[0]}`); }
});

test("card and search descriptions are never cut off mid-word", () => {
  const home = fs.readFileSync(path.join(OUT, "index.html"), "utf8");
  for (const m of home.matchAll(/<a class="card"[^>]*>.*?<\/a>/gs)) {
    const t = m[0].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    assert.match(t, /[.!?…]$/, `card text ends mid-sentence: ${t.slice(-40)}`);
  }
});
