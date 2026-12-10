// Shared source scanner for the Timeline Editor help audit (scripts/audit-timeline-help.mjs) and its test (help-coverage.test.ts).
// Finds buttons, inputs, selects, text areas and summaries in JSX and reports the static label each one carries.
import fs from 'node:fs';
import path from 'node:path';

export function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith('.tsx') ? [path.join(dir, d.name)] : []));
}

/** Index of the `>` that closes the JSX opening tag starting at `i` (skips {...} expressions and quoted strings). */
export function tagEnd(src, i) {
  let depth = 0;
  let q = '';
  for (let k = i; k < src.length; k++) {
    const c = src[k];
    if (q) { if (c === q && src[k - 1] !== '\\') q = ''; continue; }
    if (depth === 0 && (c === '"' || c === "'")) { q = c; continue; }
    if (c === '{') { depth++; continue; }
    if (c === '}') { depth--; continue; }
    if (depth === 0 && c === '>' && src[k - 1] !== '=') return k;
  }
  return -1;
}

export const TAG = /<(button|input|select|textarea|summary)\b/g;
const ATTR = (name) => new RegExp(`\\b${name}=(?:"([^"]*)"|\\{\\s*['"\`]([^'"\`{}$]*)['"\`]\\s*\\}|(\\{))`);

export function controls(file, src, root = process.cwd()) {
  const out = [];
  for (const m of src.matchAll(TAG)) {
    const end = tagEnd(src, m.index + m[0].length);
    if (end < 0) continue;
    const open = src.slice(m.index, end + 1);
    if (/\btype=["']hidden["']/.test(open) || /\shidden(\s|=|\/|>)/.test(open)) continue;
    const lineStart = src.lastIndexOf('\n', m.index) + 1;
    if (/^\s*(\/\/|\*|\/\*)/.test(src.slice(lineStart, m.index + 1))) continue; // inside a comment
    const line = src.slice(0, m.index).split('\n').length;
    let label = '';
    let dynamic = false;
    for (const a of ['data-help', 'title', 'aria-label']) {
      const r = open.match(ATTR(a));
      if (!r) continue;
      if (r[1] != null || r[2] != null) { label = r[1] ?? r[2]; break; }
      dynamic = true; // title={something} : built at run time
    }
    if (!label && m[1] === 'input') { const p = open.match(ATTR('placeholder')); if (p && (p[1] ?? p[2])) label = p[1] ?? p[2]; }
    if (!label && !dynamic && /^(button|summary)$/.test(m[1]) && !open.endsWith('/>')) {
      const close = src.indexOf(`</${m[1]}>`, end);
      const inner = close > 0 ? src.slice(end + 1, close) : '';
      const text = inner.replace(/<[^>]*>/g, ' ').replace(/\{[^{}]*\}/g, ' ').replace(/\s+/g, ' ').trim();
      if (text && text.length <= 40) label = text;
      else if (/\{/.test(inner)) dynamic = true;
    }
    out.push({ file: path.relative(root, file), line, tag: m[1], label, dynamic });
  }
  return out;
}

