// Builds the SmartVidDownloader Help site (static HTML) from brand/help/*.md.
// Usage: node apps/vidbee/brand/build-help.mjs [outDir]   (default: public/smartviddownloader-help at the repo root)
// The pages replace the vidbee.org docs/tools links of the vendored app: rebrand.mjs points those links at `brand.help.path`.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { marked } from 'marked'

const here = path.dirname(fileURLToPath(import.meta.url))
const brand = JSON.parse(fs.readFileSync(path.join(here, 'brand.json'), 'utf8'))
const BASE = brand.help.path.replace(/\/?$/, '/') // absolute base of the site, trailing slash
const SRC = path.join(here, 'help')
const OUT = path.resolve(process.argv[2] || path.join(here, '../../../public', BASE.replaceAll('/', '')))

const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** `---\nkey: value\n---` front matter (flat keys only). */
export const parsePage = (text) => {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/)
  if (!m) throw new Error('page is missing its front matter')
  const meta = Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]))
  return { meta, body: text.slice(m[0].length) }
}

const pages = fs
  .readdirSync(SRC)
  .filter((f) => f.endsWith('.md'))
  .map((f) => {
    const { meta, body } = parsePage(fs.readFileSync(path.join(SRC, f), 'utf8'))
    for (const k of ['title', 'description', 'order']) if (!meta[k]) throw new Error(`${f}: front matter needs "${k}"`)
    return { slug: f.replace(/\.md$/, ''), title: meta.title, description: meta.description, order: Number(meta.order), body }
  })
  .sort((a, b) => a.order - b.order)

const urlOf = (slug) => (slug === 'index' ? BASE : `${BASE}${slug}/`)
const MARK = `<svg class="mark" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="22" fill="#d4ec4f"/><path d="M30 25 L73 50 L30 75 Z" fill="#050505"/><rect x="78" y="14" width="8" height="8" fill="#050505"/></svg>`

const CSS = `
:root{--bg:#fff;--fg:#14160c;--muted:#5b6048;--line:#dfe3cf;--card:#f6f8ec;--accent:#5d6e00;--lime:#d4ec4f;--ink:#050505}
@media(prefers-color-scheme:dark){:root{--bg:#0b0c08;--fg:#eef1df;--muted:#a3a98f;--line:#262a1b;--card:#12140d;--accent:#d4ec4f}}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--accent)}a:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:4px}
header{border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--bg);z-index:2}
.bar{max-width:68rem;margin:0 auto;padding:.75rem 1.25rem;display:flex;align-items:center;gap:.75rem;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:.6rem;font-weight:700;color:var(--fg);text-decoration:none}.mark{width:28px;height:28px}
.brand span{color:var(--muted);font-weight:500}.bar .spacer{flex:1}
.open{background:var(--lime);color:var(--ink);padding:.4rem .9rem;border-radius:.5rem;text-decoration:none;font-weight:600;font-size:.9rem}
.layout{max-width:68rem;margin:0 auto;padding:1.5rem 1.25rem 4rem;display:grid;grid-template-columns:14rem minmax(0,1fr);gap:2.5rem}
nav ul{list-style:none;margin:0;padding:0;position:sticky;top:4.5rem}nav a{display:block;padding:.35rem .6rem;border-radius:.4rem;color:var(--muted);text-decoration:none}
nav a:hover{background:var(--card);color:var(--fg)}nav a[aria-current=page]{background:var(--card);color:var(--fg);font-weight:600;box-shadow:inset 3px 0 0 var(--accent)}
main{min-width:0;max-width:46rem}h1{font-size:2rem;line-height:1.2;margin:.2rem 0 1rem}h2{margin:2.2rem 0 .6rem;font-size:1.35rem}
p,li{max-width:70ch}code{background:var(--card);border:1px solid var(--line);border-radius:.3rem;padding:.05rem .3rem;font-size:.9em}
table{border-collapse:collapse;width:100%;display:block;overflow-x:auto;margin:1rem 0}th,td{border:1px solid var(--line);padding:.5rem .7rem;text-align:left;vertical-align:top}th{background:var(--card)}
footer{border-top:1px solid var(--line);color:var(--muted);font-size:.875rem}footer .bar{padding:1rem 1.25rem}
@media(max-width:46rem){.layout{grid-template-columns:1fr;gap:1rem}nav ul{position:static;display:flex;flex-wrap:wrap;gap:.25rem}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
`

const render = (page) => {
  const nav = pages
    .map((p) => `<li><a href="${urlOf(p.slug)}"${p.slug === page.slug ? ' aria-current="page"' : ''}>${escape(p.slug === 'index' ? 'Overview' : p.title)}</a></li>`)
    .join('')
  const body = marked.parse(page.body, { gfm: true })
  const title = page.slug === 'index' ? page.title : `${page.title} · ${brand.name} Help`
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title><meta name="description" content="${escape(page.description)}">
<link rel="icon" href="${BASE}icon.svg" type="image/svg+xml"><style>${CSS}</style></head>
<body><header><div class="bar"><a class="brand" href="${BASE}">${MARK}${escape(brand.name)} <span>Help</span></a><span class="spacer"></span><a class="open" href="/smartviddownloader">Open ${escape(brand.name)}</a></div></header>
<div class="layout"><nav aria-label="Help pages"><ul>${nav}</ul></nav><main>${body}</main></div>
<footer><div class="bar">${escape(brand.name)} is part of ${escape(brand.host)}. Based on the open-source ${escape(brand.upstream.name)} project (${escape(brand.upstream.license)} License). Support: <a href="mailto:${brand.supportEmail}">${brand.supportEmail}</a></div></footer>
</body></html>
`
}

/** Build the site into `out` and return the list of pages written. */
export const buildHelp = (out = OUT) => {
  fs.rmSync(out, { recursive: true, force: true })
  for (const page of pages) {
    const dir = page.slug === 'index' ? out : path.join(out, page.slug)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'index.html'), render(page))
  }
  fs.copyFileSync(path.join(here, 'icons/icon.svg'), path.join(out, 'icon.svg'))
  return pages.map((p) => urlOf(p.slug))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const written = buildHelp()
  console.log(`${brand.name} Help: ${written.length} pages -> ${path.relative(process.cwd(), OUT)}`)
}
