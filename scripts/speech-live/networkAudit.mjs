/** Summarises every saved browser network capture under docs/evidence/smart-speech: hosts contacted and any paid host. */
import fs from 'node:fs'; import path from 'node:path';
const root = 'docs/evidence/smart-speech';
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/network-hosts\.json$|network.*\.json$/.test(e.name)) files.push(p); } })(root);
const hosts = new Map(); let withPaid = 0, captures = 0; const paidSeen = new Set();
for (const f of files) {
  let j; try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; }
  if (!Array.isArray(j.hosts)) continue;
  captures++;
  for (const h of j.hosts) if (h) hosts.set(h.replace(/^model:/, ''), (hosts.get(h.replace(/^model:/, '')) || 0) + 1);
  if (Array.isArray(j.paid) && j.paid.length) { withPaid++; j.paid.forEach((x) => paidSeen.add(String(x))); }
}
const kind = (h) => /^(127\.0\.0\.1|localhost)/.test(h) ? 'this app (local dev server)' : /huggingface\.co|hf\.co$/.test(h) ? 'free model download (Hugging Face)' : /jsdelivr/.test(h) ? 'free runtime file (jsDelivr CDN)' : /fonts\.g/.test(h) ? 'fonts' : /muapi|remotion/.test(h) ? 'existing app media or licence host; not a speech endpoint' : 'review';
const lines = ['# Smart Speech network audit', '', `Captures scanned: ${captures}. Captures that recorded a paid-inference request: ${withPaid}.`, paidSeen.size ? `Paid hosts seen: ${[...paidSeen].join(', ')}` : 'Paid hosts seen: none.', '', '| Host | Captures | What it is |', '|---|---|---|', ...[...hosts].sort().map(([h, n]) => `| ${h} | ${n} | ${kind(h)} |`), ''];
fs.writeFileSync(path.join(root, 'NETWORK_AUDIT.md'), lines.join('\n'));
console.log(lines.join('\n'));
