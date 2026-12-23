// Builds the SmartAgentSDR Help site from the vendored upstream docs (../agentsdr/docs, Mintlify .mdx, never edited), rebranded at build time.
// Usage: node build.mjs [outDir]   (default: dist)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkMdx from "remark-mdx";
import remarkGfm from "remark-gfm";
import remarkFrontmatter from "remark-frontmatter";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { visit, SKIP } from "unist-util-visit";
import { toString } from "mdast-util-to-string";
import YAML from "yaml";

const here = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.join(here, "help.json"), "utf8"));
const appBrand = JSON.parse(fs.readFileSync(path.join(here, "../agentsdr/brand/brand.json"), "utf8")); // { from, name }
const HELP = (() => { // absolute base of the site, with a leading and a trailing slash
  const v = process.env.HELP_BASE || cfg.paths.help;
  if (!/^\/([A-Za-z0-9._~-]+\/)*$/.test(v)) throw new Error(`HELP_BASE must be an absolute path that starts and ends with "/", with plain characters only (got ${JSON.stringify(v)})`);
  return v;
})();
const OUT = path.resolve(process.argv[2] || path.join(here, "dist"));
{ // the output folder is deleted and rebuilt: refuse anything that is, or contains, a place we must never wipe
  const repo = path.resolve(here, "../..");
  const never = [path.parse(OUT).root, os.homedir(), repo, path.join(repo, "public"), path.join(repo, "apps"), path.join(repo, "src")];
  if (never.includes(OUT) || OUT === here || here.startsWith(OUT + path.sep)) throw new Error(`Refusing to build into ${OUT}: it would be deleted first. Pass an output folder of its own.`);
}
const DOCS = path.join(here, "../agentsdr/docs");
// Replacement images, same relative path as upstream's (overrides/assets/screenshots/app/x.png). Upstream's screenshots show the old
// product name inside the picture, so these are retaken from the running, rebranded app; the vendored files stay untouched.
const OVERRIDES = path.join(here, "overrides");
const inside = (root, f) => path.resolve(f).startsWith(path.resolve(root) + path.sep);
const assetSource = (key) => [OVERRIDES, DOCS].map((root) => path.join(root, key)).find((f, i) => inside([OVERRIDES, DOCS][i], f) && fs.existsSync(f));
const UP = appBrand.from;
const NAME = appBrand.name;
const docsJson = JSON.parse(fs.readFileSync(path.join(DOCS, "docs.json"), "utf8"));
const TAGLINE = "AI sales development: find leads, reach them on email, LinkedIn and WhatsApp, and work every reply from one workspace";

// ---------- brand rules (prose only; code, commands, settings, hostnames and API paths are never touched) ----------
export const rebrand = (s) => String(s ?? "").replace(new RegExp(`(?<![\\w/.@-])${UP}(?![\\w-])`, "g"), NAME);
// Links to the original product's own website and docs are unwrapped (the text stays); GitHub links stay as credit to the upstream project.
const upstreamSite = /^https?:\/\/((www|docs)\.)?agentsdr\.ai(?=[/:?#]|$)/i;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ASSET_EXT = /\.(png|jpe?g|webp|svg|gif|mp4|webm|json|ya?ml)$/i;

// ---------- navigation from docs.json (Mintlify tabs -> sections) ----------
const ignored = fs.readFileSync(path.join(DOCS, ".mintignore"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
const isIgnored = (rel) => ignored.some((p) => (p.endsWith("/") ? rel.startsWith(p) : rel === p));
const titleCase = (s) => s.replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase());
const slugOf = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function frontmatterOf(file) {
  const raw = fs.readFileSync(file, "utf8");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?/);
  // Upstream writes the placeholder "<Name>" in prose (crm/action-required.mdx), which MDX reads as an unclosed component.
  return { fm: m ? YAML.parse(m[1]) ?? {} : {}, body: (m ? raw.slice(m[0].length) : raw).replace(/"<Name> /g, '"&lt;Name> ') };
}
const pages = new Map(); // url ("quickstart/") -> page
const missing = [];
function addPage(id) {
  const rel = ["mdx", "md"].map((e) => `${id}.${e}`).find((f) => fs.existsSync(path.join(DOCS, f)));
  if (!rel || isIgnored(rel)) { missing.push(id); return null; }
  const file = path.join(DOCS, rel);
  const { fm } = frontmatterOf(file);
  const url = id === "index" ? "introduction/" : `${id}/`; // the site root is the landing page
  const page = { url, id, file, md: rel.endsWith(".md"), title: fm.title ?? titleCase(path.basename(id)), description: fm.description ?? "", section: null };
  pages.set(url, page);
  return page;
}
const SECTIONS = []; // { key, label, groups: [{ title, pages: [page] }] }
for (const tab of docsJson.navigation.tabs) {
  const sec = { key: slugOf(tab.tab), label: tab.tab, groups: [] };
  for (const g of tab.groups) {
    const ps = g.pages.map((p) => addPage(p)).filter(Boolean);
    ps.forEach((p) => { p.section = sec.key; });
    sec.groups.push({ title: g.group, pages: ps });
  }
  SECTIONS.push(sec);
}
const sectionPages = (s) => s.groups.flatMap((g) => g.pages);
for (const s of SECTIONS) if (!sectionPages(s).length) throw new Error(`docs.json tab "${s.label}" has no page that exists and is not ignored (.mintignore)`);
const order = SECTIONS.flatMap(sectionPages);
const secOf = (key) => SECTIONS.find((s) => s.key === key);
const sectionHome = (s) => sectionPages(s)[0];

// ---------- link rewriting ----------
const broken = []; const usedAssets = new Set(); const missingAssets = new Set();
function resolveHref(href, fromUrl) {
  if (!href) return { href };
  if (upstreamSite.test(href)) {
    const m = href.match(/^https?:\/\/docs\.agentsdr\.ai(\/[^?#]*)?([?#].*)?$/i);
    if (!m) return { drop: true };
    href = m[1] ?? "/"; if (m[2]) href += m[2];
  }
  if (/^(https?:|mailto:|tel:|#)/i.test(href)) return { href };
  let target = href, hash = "";
  const hi = target.indexOf("#"); if (hi >= 0) { hash = target.slice(hi); target = target.slice(0, hi); }
  target = target.split("?")[0];
  let abs = target;
  if (!target.startsWith("/")) abs = path.posix.normalize(path.posix.join(path.posix.dirname(`/${fromUrl}`), target));
  if (ASSET_EXT.test(abs)) {
    const key = path.posix.normalize(`/${abs}`).replace(/^\/+/, ""); // normalised, so "../" cannot leave the docs folder
    if (key.startsWith("..") || key.includes("\0")) { broken.push(`${fromUrl} -> ${href} (outside the docs folder)`); return { missing: true }; }
    if (!assetSource(key)) { missingAssets.add(key); return { missing: true }; } // upstream refers to files it does not ship
    usedAssets.add(key); return { href: `${HELP}${key}` };
  }
  abs = abs.replace(/\.mdx?$/, "").replace(/\/index$/, "");
  let key = abs.replace(/^\/+|\/+$/g, "");
  if (key === "index") key = "introduction";
  const url = key ? `${key}/` : "";
  if (url === "" || pages.has(url)) return { href: `${HELP}${url}${hash}` };
  broken.push(`${fromUrl || "index"} -> ${href}`);
  return { href: `${HELP}${url}${hash}` };
}

// ---------- mdast plugin: rebrand + links + headings ----------
function remarkBrand(ctx) {
  return (tree) => {
    const toc = []; const seen = new Map();
    visit(tree, (node, index, parent) => {
      if (node.type === "text") node.value = rebrand(node.value);
      if (node.type === "image") {
        node.alt = rebrand(node.alt); const r = resolveHref(node.url, ctx.url);
        if (r.missing && parent && typeof index === "number") { parent.children.splice(index, 1); return index; }
        if (r.href) node.url = r.href;
      }
      if (node.type === "link") {
        const r = resolveHref(node.url, ctx.url);
        if (r.drop && parent && typeof index === "number") { parent.children.splice(index, 1, ...node.children); return index; }
        if (r.href) node.url = r.href; if (node.title) node.title = rebrand(node.title);
      }
      if (node.type === "heading") {
        const text = toString(node); let id = text.toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, "-").replace(/^-+|-+$/g, "") || "section";
        const n = seen.get(id) ?? 0; seen.set(id, n + 1); if (n) id += `-${n}`;
        node.data = { ...(node.data ?? {}), hProperties: { id } };
        if (node.depth === 2 || node.depth === 3) toc.push({ depth: node.depth, id, text: rebrand(text) });
      }
      if (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") {
        let gone = false;
        for (const a of node.attributes ?? []) if (a.type === "mdxJsxAttribute" && typeof a.value === "string") {
          if (a.name === "href" || a.name === "src" || a.name === "poster") { const r = resolveHref(a.value, ctx.url); if (r.missing) gone = true; else if (r.drop) a.value = ""; else if (r.href) a.value = r.href; }
          else a.value = rebrand(a.value);
        }
        if (gone && parent && typeof index === "number") { parent.children.splice(index, 1); return index; }
      }
      if (node.type === "mdxjsEsm" || node.type === "mdxFlowExpression" || node.type === "mdxTextExpression") { if (parent && typeof index === "number") { parent.children.splice(index, 1); return index; } }
    });
    ctx.toc = toc;
  };
}

// ---------- hast handlers for Mintlify components ----------
const attr = (node, name) => { const a = (node.attributes ?? []).find((x) => x.type === "mdxJsxAttribute" && x.name === name); return a && typeof a.value === "string" ? a.value : undefined; };
const el = (tagName, properties, children) => ({ type: "element", tagName, properties: properties ?? {}, children: children ?? [] });
const txt = (value) => ({ type: "text", value });
const elementsOnly = (kids) => kids.filter((k) => k.type !== "text" || k.value.trim());
// Attributes copied from lowercase tags in the docs (video, img, ...). Anything else (on* handlers, style, formaction, ...) is dropped.
const SAFE_ATTRS = new Set(["src", "href", "alt", "title", "controls", "loop", "muted", "poster", "width", "height", "class", "id", "target", "rel", "colspan", "rowspan", "align", "type", "preload", "playsinline", "autoplay", "loading"]);
// Upstream marks link targets with <a id="..."></a> in plain .md files; the parser hands over the open and close tag as separate raw nodes.
// Keep the open tag as an empty anchor (so #fragment links land); drop the close tag and any other raw HTML.
const anchorHandler = (_state, node) => {
  const m = /^<a\s+id="([A-Za-z0-9_-]+)"\s*>$/.exec(String(node.value).trim());
  return m ? { type: "element", tagName: "a", properties: { id: m[1] }, children: [] } : undefined;
};
const CALLOUTS = { Info: "info", Note: "info", Tip: "tip", Warning: "warning", Check: "success" };
function jsxHandler(state, node) {
  const name = node.name; const kids = state.all(node);
  if (CALLOUTS[name]) return el("aside", { className: ["callout", `callout-${CALLOUTS[name]}`] }, kids);
  switch (name) {
    case "Steps": return el("ol", { className: ["steps"] }, elementsOnly(kids));
    case "Step": { const title = attr(node, "title"); return el("li", { className: ["step"] }, [...(title ? [el("strong", {}, [txt(title)])] : []), ...kids]); }
    case "AccordionGroup": return el("div", {}, elementsOnly(kids));
    case "Accordion": return el("details", { className: ["fold"] }, [el("summary", {}, [txt(attr(node, "title") ?? "Details")]), ...kids]);
    case "CardGroup": return el("div", { className: ["cards"] }, elementsOnly(kids));
    case "Card": { const href = attr(node, "href"); const body = [el("strong", {}, [txt(attr(node, "title") ?? "")]), ...kids];
      return href ? el("a", { className: ["card"], href }, body) : el("div", { className: ["card"] }, body); }
    case "Frame": { const cap = attr(node, "caption"); return el("figure", { className: ["frame"] }, [...elementsOnly(kids), ...(cap ? [el("figcaption", {}, [txt(cap)])] : [])]); }
    case "Tabs": return el("div", { className: ["tabs"] }, elementsOnly(kids));
    case "Tab": return el("section", { className: ["tab"] }, [el("h4", { className: ["tab-title"] }, [txt(attr(node, "title") ?? "")]), ...kids]);
    default:
      if (/^[a-z]/.test(name ?? "")) {
        const props = {};
        for (const a of node.attributes ?? []) if (a.type === "mdxJsxAttribute" && SAFE_ATTRS.has(a.name)) props[a.name === "class" ? "className" : a.name] = typeof a.value === "string" ? a.value : "";
        return el(name, props, kids);
      }
      if (!name) return el("span", {}, kids); // fragment
      return el("div", { className: ["diagram-placeholder"] }, [txt(`Interactive illustration (${name}) is available in the product.`)]);
  }
}

const parser = (md) => (md ? unified().use(remarkParse).use(remarkFrontmatter, ["yaml"]).use(remarkGfm) : unified().use(remarkParse).use(remarkFrontmatter, ["yaml"]).use(remarkGfm).use(remarkMdx));
function render(page) {
  const { fm, ...source } = frontmatterOf(page.file);
  // Upstream's Tasks page still describes a CRM → Tasks screen that its own code replaced with Action required (src/app/crm/tasks/page.tsx).
  // Menu directions upstream's docs have not caught up with: the sidebar says Funnel, and sending rules are under each channel in Settings.
  const current = source.body.replaceAll("CRM → Pipeline", "CRM → Funnel")
    .replace("**Workspace → Sending rules** (`/workspace/sending-rules`)", "**Settings → Email, LinkedIn or WhatsApp → Sending rules**");
  const body = page.id === "crm/tasks" ? `> **Note:** there is no separate CRM Tasks page. Tasks that are due appear in **CRM → Action required**, where you mark them done. The to-dos you add from the email inbox are under **Email → Inbox → Tasks**.\n\n${current}` : current;
  const ctx = { url: page.id, toc: [] }; // page.id: relative links resolve from the source file's folder
  const processor = parser(page.md).use(remarkBrand, ctx)
    .use(remarkRehype, { handlers: { mdxJsxFlowElement: jsxHandler, mdxJsxTextElement: jsxHandler, html: anchorHandler }, passThrough: [] }).use(rehypeStringify, { allowDangerousHtml: false });
  const html = processor.stringify(processor.runSync(processor.parse(body)));
  const textOnly = []; visit(parser(page.md).parse(body), (n) => { if (n.type === "code" || n.type === "inlineCode") return SKIP; if (n.type === "text") textOnly.push(n.value); });
  return { html, toc: ctx.toc, text: rebrand(textOnly.join(" ").replace(/\s+/g, " ")), fm };
}

// ---------- templates ----------
const navHtml = (sec, currentUrl) => `<ul>${sec.groups.map((g) => `<li class="grp"><span>${esc(rebrand(g.title))}</span><ul>${g.pages.map((p) => `<li><a href="${HELP}${p.url}"${p.url === currentUrl ? ' aria-current="page"' : ""}>${esc(rebrand(p.title))}</a></li>`).join("")}</ul></li>`).join("")}</ul>`;

function shell({ title, description, section, url, body, toc = [], prev, next }) {
  const tabs = SECTIONS.map((s) => `<a href="${HELP}${sectionHome(s).url}"${s.key === section ? ' aria-current="true"' : ""}>${esc(s.label)}</a>`).join("");
  const sec = section ? secOf(section) : null;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(rebrand(title))} · ${NAME} Help</title><meta name="description" content="${esc(rebrand(description))}">
<link rel="stylesheet" href="${HELP}assets/help.css"><script defer src="${HELP}assets/help.js" data-base="${HELP}"></script></head>
<body><header class="top"><a class="brand" href="${HELP}">${NAME} <span>Help</span></a><nav class="sections">${tabs}</nav>
<div class="search"><input id="q" type="search" placeholder="Search the documentation…" aria-label="Search the documentation" autocomplete="off"><ul id="results" hidden></ul></div></header>
<div class="layout"><aside class="side"><button class="navtoggle" aria-expanded="false">Menu</button><nav class="sections-m" aria-label="Sections">${tabs}</nav>${sec ? navHtml(sec, url) : ""}</aside>
<main><article>${url !== null ? `<h1>${esc(rebrand(title))}</h1>${description ? `<p class="lede">${esc(rebrand(description))}</p>` : ""}` : ""}${body}
<nav class="pager">${prev ? `<a rel="prev" href="${HELP}${prev.url}">← ${esc(rebrand(prev.title))}</a>` : "<span></span>"}${next ? `<a rel="next" href="${HELP}${next.url}">${esc(rebrand(next.title))} →</a>` : "<span></span>"}</nav></article>
<footer>${NAME} Help is based on the open-source ${UP} project (${cfg.upstream.license}). <a href="${HELP}about/">About this documentation</a></footer></main>
<aside class="toc">${toc.length ? `<strong>On this page</strong><ul>${toc.map((t) => `<li class="d${t.depth}"><a href="#${t.id}">${esc(t.text)}</a></li>`).join("")}</ul>` : ""}</aside></div></body></html>`;
}

// ---------- build ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "assets"), { recursive: true });
const index = [];
order.forEach((page, i) => {
  const { html, toc, text, fm } = render(page);
  const out = path.join(OUT, page.url, "index.html"); fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, shell({ title: fm.title ?? page.title, description: fm.description ?? page.description, section: page.section, url: page.url, body: html, toc, prev: order[i - 1], next: order[i + 1] }));
  index.push({ u: page.url, t: rebrand(page.title), d: rebrand(page.description), h: toc.map((x) => x.text).join(" | "), x: text });
});

const landing = `<section class="hero"><h2>${NAME} documentation</h2><p>${esc(TAGLINE)}. Guides, self-hosting notes, the API and developer reference.</p></section>
<div class="cards">${SECTIONS.map((s) => { const first = sectionHome(s); return `<a class="card" href="${HELP}${first.url}"><strong>${esc(s.label)}</strong><span>${esc(rebrand(first.description))}</span></a>`; }).join("")}</div>`;
fs.writeFileSync(path.join(OUT, "index.html"), shell({ title: "Documentation", description: "", section: null, url: null, body: landing }));

const aboutBody = `<p>These pages are adapted from the documentation of the open-source <a href="${cfg.upstream.repo}">${UP}</a> project (${cfg.upstream.license} licence, source commit <code>${cfg.upstream.commit}</code>). The product name has been changed to <strong>${NAME}</strong> in prose.</p>
<h2>What was changed, and what was not</h2><ul><li>The product name is replaced in text, headings and link labels.</li><li>Commands, settings, environment variables, host names, API paths, request headers and everything inside code blocks keep their original names, because those are what the software actually uses.</li><li>Links to the original product's website and documentation site now point to these pages. Links to its GitHub project stay, as credit.</li></ul>
<h2>Original licence</h2><p>Released under the MIT License. The original copyright and licence notice is kept in the project repository.</p>`;
fs.mkdirSync(path.join(OUT, "about"), { recursive: true });
fs.writeFileSync(path.join(OUT, "about/index.html"), shell({ title: "About this documentation", description: "Where these pages come from and what was adapted.", section: null, url: "about/", body: aboutBody }));

fs.writeFileSync(path.join(OUT, "assets/search-index.json"), JSON.stringify(index));
fs.copyFileSync(path.join(here, "static/help.css"), path.join(OUT, "assets/help.css"));
fs.copyFileSync(path.join(here, "static/help.js"), path.join(OUT, "assets/help.js"));
for (const rel of usedAssets) { // only the images and videos the pages use
  const src = assetSource(rel);
  if (!src) { broken.push(`asset ${rel}`); continue; }
  fs.mkdirSync(path.dirname(path.join(OUT, rel)), { recursive: true }); fs.copyFileSync(src, path.join(OUT, rel));
}
console.log(`built ${order.length} pages (+ landing and about) -> ${OUT}`);
fs.writeFileSync(path.join(OUT, "assets/missing-assets.json"), JSON.stringify([...missingAssets].sort(), null, 1));
if (missingAssets.size) console.log(`${missingAssets.size} images the upstream docs mention but do not ship were left out`);
if (missing.length) console.log(`not found or ignored: ${missing.join(", ")}`);
const strictFail = process.env.HELP_STRICT && (broken.length || missing.length); // the tests build in strict mode; production only warns so a docs slip never blocks a deploy
if (broken.length) { console.log(`${broken.length} unresolved links`); fs.writeFileSync(path.join(here, "broken-links.txt"), broken.join("\n")); }
else if (fs.existsSync(path.join(here, "broken-links.txt"))) fs.rmSync(path.join(here, "broken-links.txt"));
export { order, SECTIONS, NAME, UP, HELP };
if (strictFail) { console.error(`HELP_STRICT: ${broken.length} unresolved link(s)/asset(s), ${missing.length} missing menu page(s)`); process.exit(1); }
